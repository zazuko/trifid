#!/usr/bin/env node

import { resolve } from 'node:path';
import { Command, InvalidArgumentError } from 'commander';

import trifid, { closeOnSignals } from './index.ts';

import type { TrifidConfigWithExtends } from './types/index.ts';

const program = new Command();

/**
 * Parse the value of the `--port` option: a number from 0 to 65535, where `0`
 * picks a free port.
 *
 * @param value The value of the option.
 * @returns The port.
 */
const parsePort = (value: string): number => {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) {
    throw new InvalidArgumentError('It must be a number from 0 to 65535.');
  }
  return port;
};

program
  .option('-c, --config <path>', 'configuration file', 'config.yaml')
  .option('-p, --port <port>', 'listener port', parsePort)
  .parse(process.argv);

const opts = program.opts();
// Relative paths are resolved from the current working directory; absolute paths are kept as they are
const configFile = resolve(process.cwd(), opts.config);

// Create a minimal configuration that extends the specified one
// (adding the optional listener port when provided on the command line)
const config: TrifidConfigWithExtends = {
  extends: [configFile],
  server: {
    listener: opts.port !== undefined ? { port: opts.port } : {},
  },
};

// Load the configuration and start the server
const instance = await trifid(config);
const server = await instance.start();

// Close the server gracefully on SIGTERM and SIGINT
closeOnSignals(server);
