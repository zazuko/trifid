import merge from 'lodash/merge.js';

import type { FastifyInstance } from 'fastify';

import trifid from '../../index.ts';
import type { LogLevel, TrifidConfigWithExtends } from '../../types/index.ts';
import type { LoadedPlugin } from '../plugins/standardize.ts';
import { fetchText } from './http.ts';
import type { TestRequestInit, TestResponse } from './http.ts';
import { getListenerURL } from './listener.ts';

/**
 * A plugin given directly to a test instance: its `module` is the plugin
 * function itself, not a module path.
 */
export type TestPluginEntry = LoadedPlugin;

/**
 * Options of a test instance.
 */
export interface TestInstanceOptions {
  /** The log level, `warn` by default. */
  logLevel?: LogLevel;
  /** The subpath the instance is served under. */
  subpath?: string;
  /** The port to listen on, `0` (a random free port) by default. */
  port?: number;
  /** The address to listen on, `127.0.0.1` by default. */
  host?: string;
  /**
   * Additional configuration (`extends`, `globals`, `template`, `plugins`, …),
   * merged with the options above.
   */
  config?: TrifidConfigWithExtends;
}

/**
 * A started Trifid instance.
 *
 * Close it with `close()`, or declare it with `await using` to close it
 * automatically at the end of the block.
 */
export interface TestInstance extends AsyncDisposable {
  /** The Fastify server. */
  server: FastifyInstance;
  /** The origin the instance listens on, without the subpath (`http://127.0.0.1:41234`). */
  url: string;
  /**
   * Send a request to the instance, and read the whole response body.
   *
   * @param path The path, starting with `/` and including the subpath if any.
   * @param init The request options, as for `fetch`, and the `Host` header to send.
   */
  fetch: (path: string, init?: TestRequestInit) => Promise<TestResponse>;
  /** Close the instance; calling it again does nothing. */
  close: () => Promise<void>;
}

/**
 * Create and start a Trifid instance for a test, on a random port of the
 * loopback interface.
 *
 * @param plugins The plugins of the instance, by name.
 * @param options The options of the instance.
 * @returns The started instance.
 */
export const startTestInstance = async (
  plugins: Record<string, TestPluginEntry> = {},
  options: TestInstanceOptions = {},
): Promise<TestInstance> => {
  const { logLevel = 'warn', subpath, port = 0, host = '127.0.0.1', config = {} } = options;

  const instance = await trifid(
    merge(
      {
        server: {
          listener: { port, host },
          logLevel,
          ...(subpath ? { subpath } : {}),
        },
      },
      config,
    ),
    plugins,
  );
  const server = await instance.start();
  const url = getListenerURL(server);

  let closed: Promise<void> | undefined;
  const close = () => {
    closed ??= server.close().then(() => undefined);
    return closed;
  };

  return {
    server,
    url,
    fetch: (path, init) => fetchText(`${url}${path}`, init),
    close,
    [Symbol.asyncDispose]: close,
  };
};
