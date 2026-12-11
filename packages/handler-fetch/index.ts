import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';

import { metrics } from '@opentelemetry/api';
import { v4 as uuidv4 } from 'uuid';
import { getRequestSignal } from 'trifid-core';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

const meter = metrics.getMeter('handler-fetch');
const sparqlQueryCounter = meter.createCounter('sparql_queries_total', {
  description: 'Number of SPARQL queries received',
});

/**
 * The time the worker has to load the dataset, in milliseconds.
 */
const loadTimeout = 30000;

/**
 * The default time a query has to complete, in milliseconds.
 */
const defaultQueryTimeout = 30000;

/**
 * How long a query must have run before it is stopped when its client goes
 * away, in milliseconds: stopping it restarts the worker, which loads the
 * dataset again, so a shorter query is left to finish instead.
 */
const abandonedQueryGracePeriod = 1000;

/**
 * Error raised when the store cannot execute a query (syntax error, unsupported feature…).
 */
class QueryError extends Error {
  override name = 'QueryError';
}

/**
 * Error raised when the dataset is being loaded again, so that no query can be
 * executed for now.
 */
class WorkerUnavailableError extends Error {
  override name = 'WorkerUnavailableError';

  /**
   * The number of seconds after which the client can try again.
   */
  readonly retryAfter: number;

  /**
   * @param message The error message.
   * @param retryAfter The number of seconds after which the client can try again.
   */
  constructor(message: string, retryAfter: number) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

/**
 * A message exchanged with the worker thread.
 */
interface WorkerMessage {
  type: string;
  data: any;
}

/**
 * The result of a query.
 */
interface QueryResult {
  response: string;
  contentType: string;
}

/**
 * A query that waits for its turn, or that the worker is running.
 */
interface PendingQuery {
  id: string;
  query: string;
  resolve: (result: QueryResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  signal: AbortSignal;
  onAbort: () => void;
  /**
   * When the worker started to run the query, from `performance.now()`.
   */
  startedAt?: number;
}

/**
 * Read the `queryTimeout` option.
 *
 * @param value The value of the option.
 * @returns The timeout, in milliseconds.
 */
const parseQueryTimeout = (value: unknown): number => {
  if (value === undefined || value === null || value === '') {
    return defaultQueryTimeout;
  }
  const timeout = Number(value);
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new Error(`Invalid queryTimeout: ${String(value)} (expected a number of milliseconds)`);
  }
  return timeout;
};

export const factory: TrifidPlugin = async (trifid) => {
  const { config, logger, trifidEvents } = trifid;
  const { contentType, url, baseIri, graphName, unionDefaultGraph } = config;

  const queryLogLevel = typeof config.queryLogLevel === 'string' ? config.queryLogLevel : 'debug';
  const loggerByLevel = logger as unknown as Record<string, ((msg: string) => void) | undefined>;
  const logFn = loggerByLevel[queryLogLevel];
  if (!logFn) {
    throw Error(`Invalid queryLogLevel: ${queryLogLevel}`);
  }
  /**
   * Log a query, depending on the `queryLogLevel`.
   *
   * @param msg Message to log
   */
  const queryLogger = (msg: string) => logFn.call(logger, msg);

  const queryTimeout = parseQueryTimeout(config.queryTimeout);
  const gracePeriod = Math.min(abandonedQueryGracePeriod, queryTimeout);

  // Reference the worker with the extension matching how this module runs:
  // `.ts` when executed from source (type-stripping), `.js` from the build.
  const workerExtension = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
  const workerUrl = new URL(`./lib/worker${workerExtension}`, import.meta.url);

  // Oxigraph runs the queries synchronously, so the worker runs one query at a
  // time; the others wait here, in the order they came. A query that runs for
  // too long, or whose client went away, can only be stopped by terminating
  // the worker, which is then replaced by a new one that loads the data again.

  /**
   * The current worker, if any.
   */
  let worker: Worker | undefined;
  /**
   * `loading` while the current worker loads the data, `ready` once it can run
   * queries, `failed` if it could not load the data or stopped while loading
   * it, and `closed` once Trifid is closed.
   */
  let status: 'loading' | 'ready' | 'failed' | 'closed' = 'loading';
  /**
   * The queries, in the order they came: the first one is the one the worker
   * runs, if `running` is set.
   */
  const pending = new Map<string, PendingQuery>();
  let running: PendingQuery | undefined;
  /**
   * How long the data took to load, in milliseconds: used to tell clients
   * when to try again while it loads again.
   */
  let loadDuration = 0;

  /**
   * Remove a query from the pending queries, and settle its promise.
   *
   * @param entry The query.
   * @param settlePromise Resolve or reject its promise.
   */
  const settle = (entry: PendingQuery, settlePromise: () => void) => {
    clearTimeout(entry.timer);
    entry.signal.removeEventListener('abort', entry.onAbort);
    pending.delete(entry.id);
    if (running === entry) {
      running = undefined;
    }
    settlePromise();
  };

  /**
   * Reject all the pending queries.
   *
   * @param error The error to reject them with.
   */
  const rejectAll = (error: Error) => {
    for (const entry of pending.values()) {
      settle(entry, () => entry.reject(error));
    }
  };

  /**
   * Send the next query to the worker, if it is not running one already.
   */
  const sendNext = () => {
    if (status !== 'ready' || !worker || running) {
      return;
    }
    const next = pending.values().next().value;
    if (!next) {
      return;
    }
    running = next;
    next.startedAt = performance.now();
    worker.postMessage({
      type: 'query',
      data: {
        queryId: next.id,
        query: next.query,
      },
    });
  };

  /**
   * Handle the result of a query, sent by the worker.
   *
   * @param data The result.
   */
  const handleResult = (data: { queryId: string } & QueryResult & { success: boolean }) => {
    const entry = pending.get(data.queryId);
    if (!entry) {
      return;
    }
    settle(entry, () => {
      if (!data.success) {
        // The query could not be executed: the error comes from the query itself
        entry.reject(new QueryError(data.response));
        return;
      }
      entry.resolve({ response: data.response, contentType: data.contentType });
    });
    sendNext();
  };

  /**
   * Start a worker that loads the data.
   *
   * @returns Whether the worker loaded the data.
   */
  const startWorker = (): Promise<boolean> => {
    status = 'loading';
    const start = performance.now();
    const current = new Worker(workerUrl);
    // Do not let the worker keep the process alive on its own: it is explicitly
    // terminated on the Trifid `close` event, but if startup fails before that
    // (e.g. the listener cannot bind), an un-terminated worker would otherwise
    // hang the process forever.
    current.unref();
    worker = current;
    let loaded = false;

    return new Promise((resolveLoaded) => {
      /**
       * Tell whether the data could be loaded.
       *
       * @param success Whether the data could be loaded.
       */
      const done = (success: boolean) => {
        clearTimeout(loadTimer);
        if (!success && worker === current) {
          status = 'failed';
          worker = undefined;
          current.terminate().catch(() => {});
        }
        resolveLoaded(success);
      };

      const loadTimer = setTimeout(() => {
        if (worker === current && !loaded) {
          logger.error(`Worker did not become ready within ${loadTimeout / 1000} seconds`);
          done(false);
        }
      }, loadTimeout);

      current.on('message', (message: WorkerMessage) => {
        if (worker !== current) {
          // The worker was replaced: its messages do not matter anymore
          return;
        }
        const { type, data } = message;
        switch (type) {
          case 'log':
            logger.debug(data);
            break;
          case 'error':
            logger.error(data);
            break;
          case 'ready':
            if (!data) {
              logger.error('There was an error in the worker during initialization.');
              done(false);
              break;
            }
            loaded = true;
            status = 'ready';
            loadDuration = performance.now() - start;
            done(true);
            sendNext();
            break;
          case 'query':
            handleResult(data);
            break;
        }
      });

      current.on('error', (error) => {
        if (error instanceof Error) {
          logger.error(`Error from worker: ${error.message}`);
        } else {
          logger.error(`Error from worker: ${String(error)}`);
        }
      });

      current.on('exit', (code) => {
        clearTimeout(loadTimer);
        logger.info(`Worker exited with code ${code}`);
        if (worker !== current) {
          // The worker was terminated on purpose
          return;
        }
        if (!loaded) {
          // Do not start the worker again if it cannot even load the data
          done(false);
          return;
        }
        logger.error('The worker stopped unexpectedly; starting a new one');
        if (running) {
          const entry = running;
          settle(entry, () =>
            entry.reject(new Error('The worker stopped while running the query')),
          );
        }
        restartWorker();
      });

      current.postMessage({
        type: 'config',
        data: {
          contentType,
          url,
          baseIri,
          graphName,
          unionDefaultGraph,
        },
      });
    });
  };

  /**
   * Replace the current worker by a new one, which loads the data again.
   * The pending queries are rejected.
   */
  const restartWorker = () => {
    if (status === 'closed') {
      return;
    }
    const previous = worker;
    // Ignore the messages and the exit of the previous worker from now on
    worker = undefined;
    previous?.terminate().catch(() => {});
    rejectAll(
      new WorkerUnavailableError(
        'The query was cancelled: the dataset is being loaded again',
        retryAfter(),
      ),
    );
    startWorker().then((success) => {
      if (success) {
        logger.info('The dataset was loaded again');
      } else if (status !== 'closed') {
        logger.error('The dataset could not be loaded again: restart Trifid to load it');
      }
    });
  };

  /**
   * The number of seconds after which a client can try again while the data
   * loads again.
   *
   * @returns The number of seconds.
   */
  const retryAfter = () => Math.max(1, Math.ceil(loadDuration / 1000));

  /**
   * Stop a query: a query that waits for its turn is dropped, while the worker
   * that runs a query is replaced, since that is the only way to stop it.
   *
   * @param entry The query.
   * @param error The error to reject the query with.
   * @param reason Why the query is stopped, for the logs.
   */
  const stopQuery = (entry: PendingQuery, error: Error, reason: string) => {
    const wasRunning = running === entry;
    settle(entry, () => entry.reject(error));
    if (wasRunning) {
      logger.warn(`Restarting the worker, to stop a query: ${reason}`);
      restartWorker();
    }
  };

  /**
   * Handle a query whose client went away: a query that waits for its turn is
   * dropped, and a running query is stopped once it has run for the grace
   * period. Until then, it is left to finish, and its result is dropped.
   *
   * @param entry The query.
   */
  const abandonQuery = (entry: PendingQuery) => {
    const error = entry.signal.reason;
    if (running !== entry) {
      stopQuery(entry, error, 'its client went away');
      return;
    }
    const elapsed = performance.now() - (entry.startedAt ?? 0);
    if (elapsed >= gracePeriod) {
      stopQuery(entry, error, 'its client went away');
      return;
    }
    // Nobody waits for the result anymore
    entry.reject(error);
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => {
      if (running === entry) {
        stopQuery(entry, error, 'its client went away');
      }
    }, gracePeriod - elapsed);
  };

  /**
   * Send the query to the worker and wait for the response.
   *
   * @param query The SPARQL query
   * @param signal A signal that stops the query when it aborts
   * @returns The response and its content type
   */
  const handleQuery = async (query: string, signal: AbortSignal): Promise<QueryResult> => {
    return new Promise((resolve, reject) => {
      if (status === 'loading') {
        reject(new WorkerUnavailableError('The dataset is being loaded again', retryAfter()));
        return;
      }
      if (status !== 'ready') {
        reject(new Error('Worker is not ready'));
        return;
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }

      const entry: PendingQuery = {
        id: uuidv4(),
        query,
        resolve,
        reject,
        signal,
        timer: setTimeout(() => {
          stopQuery(
            entry,
            new Error(`Query timed out after ${queryTimeout / 1000} seconds`),
            'it timed out',
          );
        }, queryTimeout),
        onAbort: () => abandonQuery(entry),
      };
      signal.addEventListener('abort', entry.onAbort, { once: true });
      pending.set(entry.id, entry);
      sendNext();
    });
  };

  trifidEvents.on('close', async () => {
    logger.debug('Got "close" event from Trifid ; closing worker…');
    status = 'closed';
    const current = worker;
    worker = undefined;
    rejectAll(new Error('The server is closing'));
    if (current) {
      await current.terminate();
    }
    logger.debug('Worker terminated');
  });

  // Wait for the worker to load the data, so we can be sure it can handle queries
  if (!(await startWorker())) {
    throw new Error('Worker initialization error');
  }

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET', 'POST'],
        paths: ['/query'],
      };
    },
    routeHandler: async () => {
      /**
       * Route handler.
       *
       * @param request Request.
       * @param reply Reply.
       */
      const handler = async (
        request: FastifyRequest & {
          opentelemetry?: () => {
            span: {
              setAttribute: (key: string, value: unknown) => void;
              addEvent: (name: string, attributes?: Record<string, unknown>) => void;
            };
          };
        },
        reply: FastifyReply,
      ) => {
        let query: string | undefined;
        const method = request.method;
        if (method === 'GET') {
          query = (request.query as { query?: string }).query;
        } else if (method === 'POST') {
          const body = request.body as { query?: string } | string | undefined;
          query = (body as { query?: string })?.query;
          if (!query && body) {
            query = typeof body === 'string' ? body : JSON.stringify(body);
          }
        }

        if (!query) {
          reply.status(400).send('Missing query parameter');
          return reply;
        }

        queryLogger(`Received query via ${method}:\n${query}`);

        if (request.opentelemetry) {
          const { span } = request.opentelemetry();
          span.setAttribute('db.system', 'sparql');
          span.addEvent('sparql.query', { statement: query });

          sparqlQueryCounter.add(1, { method });
        }

        // Stop the query when the client goes away
        const signal = getRequestSignal(request);
        try {
          const start = performance.now();
          const { response, contentType } = await handleQuery(query, signal);
          const end = performance.now();
          const duration = end - start;
          reply.type(contentType);
          reply.header(
            'Server-Timing',
            `handler-fetch;dur=${duration};desc="Query execution time"`,
          );
          logger.debug(`Sending the following ${contentType} response:\n${response}`);
          reply.status(200).send(response);
        } catch (error) {
          if (signal.aborted) {
            // The client went away, so there is no one to answer
            logger.debug('The client went away before the query was complete');
            return reply;
          }
          if (error instanceof QueryError) {
            logger.debug(`Invalid query: ${error.message}`);
            reply.status(400).type('text/plain').send(error.message);
            return reply;
          }
          if (error instanceof WorkerUnavailableError) {
            logger.debug(error.message);
            reply
              .status(503)
              .header('Retry-After', String(error.retryAfter))
              .type('text/plain')
              .send(error.message);
            return reply;
          }
          logger.error(error);
          reply.status(500).send(error instanceof Error ? error.message : String(error));
          return reply;
        }

        return reply;
      };
      return handler;
    },
  };
};

export default factory;
