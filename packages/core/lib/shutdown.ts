import type { FastifyInstance } from 'fastify';

import { shutdownTelemetry } from '../otel.ts';

/**
 * Options of `closeOnSignals`.
 */
export interface CloseOnSignalsOptions {
  /** The signals that stop the server, `SIGTERM` and `SIGINT` by default. */
  signals?: NodeJS.Signals[];
  /**
   * How long to wait for the requests in progress, in milliseconds, before
   * exiting anyway (`10000` by default).
   */
  timeout?: number;
}

const defaultSignals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
const defaultTimeout = 10000;

/**
 * Close the keep-alive connections once their current response is sent, when
 * the server is closing. Fastify only closes the idle connections, and refuses
 * the new requests: without this, a connection whose response was in progress
 * stays open until the client closes it or the keep-alive timeout ends, and
 * the server does not close until then.
 *
 * The hooks must be added before the server is ready.
 *
 * @param server The server.
 */
export const closeConnectionsWhenClosing = (server: FastifyInstance): void => {
  let closing = false;

  server.addHook('preClose', (done) => {
    closing = true;
    done();
  });

  // Tell the client that the connection closes after the response. The hook
  // calls `done` at once, rather than being `async`: an asynchronous `onSend`
  // hook would make every response wait, and an `async` handler that calls
  // `reply.send` without returning `reply` would then be sent twice.
  server.addHook('onSend', (request, reply, payload, done) => {
    if (closing && request.raw.httpVersionMajor < 2 && !reply.raw.headersSent) {
      reply.header('connection', 'close');
    }
    done(null, payload);
  });

  // The headers of a response were sent before the server started closing
  server.addHook('onResponse', async (request) => {
    if (closing && request.raw.httpVersionMajor < 2) {
      request.raw.socket.end();
    }
  });
};

/**
 * Stop the process gracefully when it receives one of the signals: close the
 * server, which waits for the requests in progress and runs the `onClose`
 * hooks, export the pending telemetry, and exit.
 *
 * The process exits with the code `0` once the server is closed: the shutdown
 * was requested, and it went well, so process managers should not see it as a
 * failure. It exits with the code `1` if the server cannot be closed within
 * the timeout, or fails to close, or if a second signal arrives meanwhile.
 *
 * The Trifid command-line tools call it; importing `trifid-core` does not, so
 * that an application that embeds Trifid keeps control over its shutdown.
 *
 * @param server The started server.
 * @param options The signals to listen to, and the timeout.
 * @returns A function that removes the signal handlers.
 */
export const closeOnSignals = (
  server: FastifyInstance,
  options: CloseOnSignalsOptions = {},
): (() => void) => {
  const { signals = defaultSignals, timeout = defaultTimeout } = options;
  let closing = false;

  const close = async (signal: NodeJS.Signals): Promise<number> => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const closed = await Promise.race([
        server.close().then(() => true),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), timeout);
        }),
      ]);
      if (!closed) {
        process.stderr.write(
          `Received ${signal}, but the server did not close within ${timeout} ms: exiting anyway\n`,
        );
        return 1;
      }
      return 0;
    } catch (error) {
      process.stderr.write(`Received ${signal}, but the server failed to close: ${error}\n`);
      return 1;
    } finally {
      clearTimeout(timer);
    }
  };

  const onSignal = (signal: NodeJS.Signals) => {
    if (closing) {
      process.stderr.write(`Received ${signal} again: exiting now\n`);
      process.exit(1);
    }
    closing = true;
    void close(signal).then(async (code) => {
      await shutdownTelemetry();
      process.exit(code);
    });
  };

  for (const signal of signals) {
    process.on(signal, onSignal);
  }

  return () => {
    for (const signal of signals) {
      process.off(signal, onSignal);
    }
  };
};
