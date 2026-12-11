#!/usr/bin/env node

import { resolve } from 'node:path';
import { Command } from 'commander';

import trifid, { closeOnSignals } from './index.ts';

import type { TrifidConfigWithExtends } from './types/index.ts';

const program = new Command();

program
  .option('-c, --config <path>', 'configuration file', 'config.yaml')
  .option('-p, --port <port>', 'listener port', parseInt)
  .parse(process.argv);

const opts = program.opts();
// Relative paths are resolved from the current working directory; absolute paths are kept as they are
const configFile = resolve(process.cwd(), opts.config);

// Create a minimal configuration that extends the specified one
// (adding the optional listener port when provided on the command line)
const config: TrifidConfigWithExtends = {
  extends: [configFile],
  server: {
    listener: opts.port ? { port: opts.port } : {},
  },
};

// Load the configuration and start the server
const instance = await trifid(config);
const server = await instance.start();

// Close the server gracefully on SIGTERM and SIGINT
closeOnSignals(server);
