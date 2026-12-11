import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { describe, it } from 'node:test';
import { match, ok, strictEqual } from 'node:assert';

import fastify from 'fastify';

import errorsHandler from '../lib/handlers/errors.ts';
import { createFakeLogger } from '../lib/testing/index.ts';

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * Create a server with the error handler, and a route that fails with the
 * given error.
 *
 * @param error The error the route fails with.
 * @returns The server and the messages logged by the handler.
 */
const createServer = (error: Error) => {
  const { logger, messages } = createFakeLogger();
  const server = fastify({ logger: false });
  server.setErrorHandler(errorsHandler({ logger }));
  server.get('/fail', async () => {
    throw error;
  });
  return { server, messages };
};

describe('errors handler', () => {
  it('should log a server error with the logger of the instance', async () => {
    const { server, messages } = createServer(new Error('database is down'));

    const response = await server.inject({ url: '/fail?a=1' });

    strictEqual(response.statusCode, 500);
    strictEqual(response.body, 'Internal Server Error');
    strictEqual(messages.error.length, 1);
    match(messages.error[0] as string, /GET \/fail\?a=1: database is down/);
  });

  it('should log a client error at the debug level', async () => {
    const error = Object.assign(new Error('too large'), { statusCode: 413 });
    const { server, messages } = createServer(error);

    const response = await server.inject({ url: '/fail' });

    strictEqual(response.statusCode, 413);
    strictEqual(response.body, 'Payload Too Large');
    strictEqual(messages.error.length, 0);
    strictEqual(messages.debug.length, 1);
    match(messages.debug[0] as string, /GET \/fail: too large/);
  });

  it(
    'should write the server errors to the log of the instance',
    // The test starts a Node process, which loads Trifid and the OpenTelemetry SDK
    { timeout: 60000 },
    async () => {
      const script = `
        import trifid from ${JSON.stringify(pathToFileURL(join(currentDir, '..', 'index.ts')).href)};
        import throwPlugin from ${JSON.stringify(pathToFileURL(join(currentDir, '..', 'plugins', 'throw.ts')).href)};
        const instance = await trifid(
          { server: { logFormat: 'json', logLevel: 'info', listener: { port: 0 } } },
          { boom: { module: throwPlugin, paths: ['/boom'], config: { message: 'the failure' } } },
        );
        const response = await instance.server.inject({ url: '/boom' });
        await instance.server.close();
        console.log(JSON.stringify({ status: response.statusCode }));
      `;
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ['--conditions=source', '--input-type=module', '--eval', script],
        { cwd: currentDir },
      );

      const lines = stdout
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      ok(lines.some((line) => line.status === 500));
      const logged = lines.find((line) => line.level === 50);
      ok(logged, stdout);
      strictEqual(logged.msg, 'GET /boom: the failure');
      strictEqual((logged.err as { message: string }).message, 'the failure');
    },
  );
});
