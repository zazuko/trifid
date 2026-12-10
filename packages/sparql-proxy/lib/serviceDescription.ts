import { Readable } from 'node:stream';
import { Worker } from 'node:worker_threads';

import rdf from '@zazuko/env-node';

import type { EventEmitter } from 'node:events';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPluginArgument } from 'trifid-core';

export type Dataset = ReturnType<typeof rdf.dataset>;

/**
 * Options to fetch the service description of an endpoint.
 */
export interface ServiceDescriptionOptions {
  /** The URL of the worker that fetches the service description. */
  workerUrl: URL;
  /** The URL of the endpoint. */
  endpointUrl: string;
  /** The headers to send to the endpoint. */
  headers: Record<string, string>;
  /** Maximum time to wait for the service description, in milliseconds. */
  timeout: number;
  /** The accept header to use, instead of the content negotiation. */
  format: string | undefined;
  logger: TrifidPluginArgument['logger'];
  /** The Trifid events, to terminate the worker when the instance closes. */
  trifidEvents: EventEmitter;
}

/**
 * Create a minimal service description, used when the endpoint does not give one.
 *
 * @returns The service description.
 */
const minimalServiceDescription = (): Dataset =>
  rdf.clownface().blankNode().addOut(rdf.ns.rdf.type, rdf.ns.sd.Service).dataset;

/**
 * Fetch the service description of an endpoint in a worker, so that it does
 * not block the startup.
 *
 * It falls back to a minimal service description when the endpoint does not
 * answer in time, fails, or when the worker crashes.
 *
 * @param options The options.
 * @returns The service description, once fetched.
 */
export const fetchServiceDescription = (options: ServiceDescriptionOptions): Promise<Dataset> => {
  const { logger } = options;

  const worker = new Worker(options.workerUrl);
  // Do not let the worker keep the process alive on its own: it is explicitly
  // terminated on the Trifid `close` event, but an un-terminated worker would
  // otherwise hang the process forever.
  worker.unref();
  worker.postMessage({
    type: 'config',
    data: {
      endpointUrl: options.endpointUrl,
      serviceDescriptionTimeout: options.timeout,
      serviceDescriptionFormat: options.format,
      headers: options.headers,
    },
  });

  options.trifidEvents.on('close', async () => {
    logger.debug('Got "close" event from Trifid ; closing worker…');
    await worker.terminate().catch(logger.error.bind(logger));
    logger.debug('Worker terminated');
  });

  return new Promise((resolve) => {
    worker.once('message', async (message) => {
      const { type, data } = message;
      switch (type) {
        case 'serviceDescription':
          resolve(
            await rdf
              .dataset()
              .import(
                rdf.formats.parsers.import('application/n-triples', Readable.from(data)) as never,
              ),
          );
          break;
        case 'serviceDescriptionTimeOut':
          logger.warn(
            'The proxied SPARQL endpoint did not return a Service Description in a timely fashion. Will return a minimal document',
          );
          logger.info(
            "You can increase the timeout using the 'serviceDescriptionTimeout' configuration",
          );
          resolve(minimalServiceDescription());
          break;
        case 'serviceDescriptionError':
          logger.warn(
            'Could not fetch the service description endpoint. A minimal one will be generated.',
          );
          resolve(minimalServiceDescription());
          break;
      }
    });

    // A crashing worker must never take the whole process down, and must not
    // leave the service description pending forever.
    worker.on('error', (error) => {
      logger.error(
        `Service description worker error: ${error instanceof Error ? error.message : String(error)}`,
      );
      resolve(minimalServiceDescription());
    });
  });
};

/**
 * Send the service description, with the URL of the proxy as `sd:endpoint`,
 * in the format negotiated with the `accept` header.
 *
 * @param request The request.
 * @param reply The reply.
 * @param serviceDescription The service description of the endpoint.
 * @param endpointUrl The URL of the proxy.
 * @returns The reply.
 */
export const sendServiceDescription = async (
  request: FastifyRequest,
  reply: FastifyReply,
  serviceDescription: Dataset,
  endpointUrl: string,
): Promise<FastifyReply> => {
  const dataset = rdf.dataset(serviceDescription);
  rdf
    .clownface({ dataset })
    .has(rdf.ns.rdf.type, rdf.ns.sd.Service)
    .addOut(rdf.ns.sd.endpoint, rdf.namedNode(endpointUrl));

  const negotiatedTypes = request.accepts().type([...rdf.formats.serializers.keys()]);
  const negotiatedType = Array.isArray(negotiatedTypes) ? negotiatedTypes[0] : negotiatedTypes;
  if (!negotiatedType) {
    reply.code(406).send();
    return reply;
  }

  reply
    .header('content-type', negotiatedType)
    // @ts-ignore (cause: broken type definitions)
    .send(await dataset.serialize({ format: negotiatedType }));
  return reply;
};
