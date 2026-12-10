import { join } from 'path';
import trifid from 'trifid-core';
import entityRendererTrifidPlugin from '../index.ts';

import type { ConfigRecord, LogLevel } from 'trifid-core';

export const createTrifidInstance = async (
  configFilePath: string,
  logLevel: LogLevel = 'debug',
  additionalConfig: ConfigRecord = {},
  {
    subpath,
    port = 3000,
  }: {
    /** The subpath the instance is served under. */
    subpath?: string;
    /** The port to listen on; `0` picks a random free port. */
    port?: number;
  } = {},
) => {
  const configFile = join(process.cwd(), configFilePath);
  return await trifid(
    {
      extends: [configFile],
      server: {
        logLevel,
        listener: {
          port,
          host: '0.0.0.0',
        },
        ...(subpath ? { subpath } : {}),
      },
    },
    {
      entityRenderer: {
        module: entityRendererTrifidPlugin,
        config: {
          followRedirects: true,
          ...additionalConfig,
        },
      },
    },
  );
};
