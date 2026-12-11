import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import { deepStrictEqual, match, strictEqual } from 'node:assert';

import { fetchText, startTestInstance } from '../lib/testing/index.ts';

const currentDir = dirname(fileURLToPath(import.meta.url));
const coreDir = join(currentDir, '..');
const serverPath = join(coreDir, 'server.ts');
const configPath = join(currentDir, 'support', 'shutdown', 'config.yaml');
const indexUrl = pathToFileURL(join(coreDir, 'index.ts')).href;

/**
 * Each test starts a Node process, which loads Trifid and the OpenTelemetry
 * SDK: this can take a while when the machine is busy, as when all the tests
 * run at once.
 */
const timeout = 60000;

/**
 * The environment of the processes, without the OpenTelemetry variables.
 */
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('OTEL_')),
);

describe('shutdown', () => {
  it('should not install signal handlers when trifid-core is imported', { timeout }, async (t) => {
    const script = `
const { default: trifid } = await import(${JSON.stringify(indexUrl)});
const instance = await trifid({ server: { listener: { port: 0 }, logLevel: 'silent' } });
process.stdout.write(JSON.stringify([process.listenerCount('SIGTERM'), process.listenerCount('SIGINT')]));
`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      cwd: coreDir,
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
      signal: t.signal,
    });
    child.on('error', () => {});
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    await new Promise((resolve) => child.on('exit', resolve));

    deepStrictEqual(JSON.parse(output), [0, 0]);
  });

  it(
    'should let the CLI finish the requests in progress and close the server on SIGTERM',
    { timeout },
    async (t) => {
      const child = spawn(process.execPath, [serverPath, '-c', configPath], {
        cwd: currentDir,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        signal: t.signal,
        killSignal: 'SIGKILL',
      });
      child.on('error', () => {});
      const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
        (resolve) => child.on('exit', (code, signal) => resolve({ code, signal })),
      );

      let output = '';
      const waitFor = (pattern: RegExp): Promise<RegExpMatchArray> =>
        new Promise((resolve, reject) => {
          const check = () => {
            const found = output.match(pattern);
            if (found) {
              child.stdout.off('data', check);
              resolve(found);
            }
          };
          child.stdout.on('data', check);
          void exited.then(() => reject(new Error(`exited before ${pattern}: ${output}`)));
          check();
        });
      child.stdout.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });

      const [, url] = await waitFor(/Server listening on (http:\/\/[^\s",]+)/);
      const response = fetchText(`${url}/slow`);
      await waitFor(/request received/);
      child.kill('SIGTERM');

      const { status, body } = await response;
      strictEqual(status, 200);
      strictEqual(body, 'done');
      deepStrictEqual(await exited, { code: 0, signal: null });
      match(output, /trifid closed/);
    },
  );
});

describe('closing the connections when the server closes', () => {
  it('should send a response once when an async handler does not return the reply', async () => {
    const errors: Error[] = [];
    await using instance = await startTestInstance({
      plugin: {
        module: async ({ server }) => {
          server.addHook('onError', (_request, _reply, error, done) => {
            errors.push(error);
            done();
          });
          return {
            defaultConfiguration: async () => ({ paths: ['/send'], methods: ['GET'] }),
            routeHandler: async () => async (_request, reply) => {
              // `reply` is not returned: the response must not be sent a second time
              reply.send('ok');
            },
          };
        },
      },
    });

    const res = await instance.fetch('/send');
    strictEqual(res.status, 200);
    strictEqual(res.body, 'ok');
    // Let a second send fail, if there is one
    await new Promise((resolve) => setTimeout(resolve, 50));
    deepStrictEqual(errors, []);
  });
});
