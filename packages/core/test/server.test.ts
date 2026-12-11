import { spawn } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { match, notStrictEqual, ok, strictEqual } from 'node:assert';

const currentDir = dirname(fileURLToPath(import.meta.url));
const serverPath = join(currentDir, '..', 'server.ts');
const configPath = join(currentDir, 'support', 'cli', 'config.yaml');
// Listens on the port 8, unless the command line gives another one
const fixedPortConfigPath = join(currentDir, 'support', 'cli', 'fixed-port.yaml');

/**
 * Start the CLI with the given arguments, and wait until the server listens.
 *
 * @param signal The signal of the test: the process is killed when it ends.
 * @param args Arguments of the CLI.
 * @returns The output of the CLI, until the server listens or the process exits.
 */
const runServer = (signal: AbortSignal, args: string[]): Promise<string> =>
  runCli(signal, args).then(({ output }) => output);

/**
 * Start the CLI with the given arguments, and wait until the server listens,
 * or the process exits.
 *
 * @param signal The signal of the test: the process is killed when it ends.
 * @param args Arguments of the CLI.
 * @returns The output of the CLI, and its exit code.
 */
const runCli = (
  signal: AbortSignal,
  args: string[],
): Promise<{ output: string; code: number | null }> => {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [serverPath, ...args], {
      cwd: currentDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
    });
    // Killed by the signal, once the test is over: nothing to report
    child.on('error', () => {});
    let output = '';
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes('Server listening on')) {
        child.kill();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => resolve({ output, code }));
  });
};

/**
 * Each test starts a Node process, which loads Trifid and the OpenTelemetry
 * SDK: this can take a while when the machine is busy, as when all the tests
 * run at once.
 */
const timeout = 60000;

describe('server CLI', () => {
  it(
    'should start with a configuration file given with a relative path',
    { timeout },
    async (t) => {
      const output = await runServer(t.signal, ['-c', relative(currentDir, configPath)]);
      match(output, /Server listening on/);
    },
  );

  it(
    'should start with a configuration file given with an absolute path',
    { timeout },
    async (t) => {
      const output = await runServer(t.signal, ['-c', configPath]);
      match(output, /Server listening on/);
    },
  );

  it('should listen on a free port with `-p 0`', { timeout }, async (t) => {
    const output = await runServer(t.signal, ['-c', fixedPortConfigPath, '-p', '0']);
    const port = Number(output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
    ok(port > 0, output);
    notStrictEqual(port, 8);
  });

  it('should refuse a port that is not a number', { timeout }, async (t) => {
    const { output, code } = await runCli(t.signal, ['-c', configPath, '-p', 'abc']);
    strictEqual(code, 1);
    match(output, /option '-p, --port <port>' argument 'abc' is invalid/);
  });
});
