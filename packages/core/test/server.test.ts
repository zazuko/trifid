import { spawn } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { match } from 'node:assert';

const currentDir = dirname(fileURLToPath(import.meta.url));
const serverPath = join(currentDir, '..', 'server.ts');
const configPath = join(currentDir, 'support', 'cli', 'config.yaml');

/**
 * Start the CLI with the given arguments, and wait until the server listens.
 *
 * @param args Arguments of the CLI.
 * @returns The output of the CLI, until the server listens or the process exits.
 */
const runServer = (args: string[]): Promise<string> => {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [serverPath, ...args], {
      cwd: currentDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes('Server listening on')) {
        child.kill();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', () => resolve(output));
    // Never wait forever
    setTimeout(() => child.kill(), 20000).unref();
  });
};

describe('server CLI', () => {
  it('should start with a configuration file given with a relative path', async () => {
    const output = await runServer(['-c', relative(currentDir, configPath)]);
    match(output, /Server listening on/);
  });

  it('should start with a configuration file given with an absolute path', async () => {
    const output = await runServer(['-c', configPath]);
    match(output, /Server listening on/);
  });
});
