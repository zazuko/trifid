import { join } from 'node:path';
import trifid from 'trifid-core';
import entityRendererTrifidPlugin from '../index.ts';

import type { LogLevel } from 'trifid-core';

/**
 * Create the example instance, with the entity renderer.
 *
 * @param configFilePath The configuration file to extend, relative to the current directory.
 * @param logLevel The log level.
 * @returns The Trifid instance.
 */
export const createTrifidInstance = async (
  configFilePath: string,
  logLevel: LogLevel = 'debug',
) => {
  const configFile = join(process.cwd(), configFilePath);
  return await trifid(
    {
      extends: [configFile],
      server: {
        logLevel,
        listener: {
          port: 3000,
          host: '0.0.0.0',
        },
      },
    },
    {
      entityRenderer: {
        module: entityRendererTrifidPlugin,
        config: {
          followRedirects: true,
        },
      },
    },
  );
};
