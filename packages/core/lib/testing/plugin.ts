import { EventEmitter } from 'node:events';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';

import type {
  AnyQueryResult,
  TrifidPluginArgument,
  TrifidQuery,
  TrifidQueryOptions,
} from '../../types/index.ts';

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;

/**
 * A log level of a fake logger.
 */
export type FakeLogLevel = (typeof logLevels)[number];

/**
 * A logger that records the messages instead of printing them.
 */
export interface FakeLogger {
  /** The logger, to give to the code under test. */
  logger: Logger;
  /** The recorded messages, by level. */
  messages: Record<FakeLogLevel, string[]>;
}

/**
 * Turn the arguments of a log call into a message.
 *
 * @param args The arguments of the log call.
 * @returns The message.
 */
const formatMessage = (args: unknown[]): string =>
  args
    .map((arg) => {
      if (typeof arg === 'string') {
        return arg;
      }
      if (arg instanceof Error) {
        return arg.message;
      }
      return JSON.stringify(arg);
    })
    .join(' ');

/**
 * Create a logger that records the messages, by level, instead of printing
 * them. Its child loggers record into the same messages.
 *
 * @returns The logger and its recorded messages.
 */
export const createFakeLogger = (): FakeLogger => {
  const messages = Object.fromEntries(logLevels.map((level) => [level, []])) as unknown as Record<
    FakeLogLevel,
    string[]
  >;

  const logger: Record<string, unknown> = { level: 'trace' };
  for (const level of logLevels) {
    logger[level] = (...args: unknown[]) => {
      messages[level].push(formatMessage(args));
    };
  }
  logger.child = () => logger;

  return { logger: logger as unknown as Logger, messages };
};

/**
 * A server that fails with a clear message when a plugin uses it: plugins that
 * need a real server must be tested with `startTestInstance`.
 */
const unavailableServer = new Proxy(
  {},
  {
    get: (_target, property) => {
      throw new Error(
        `The plugin used 'server.${String(property)}', which is not available when calling it directly: use startTestInstance instead`,
      );
    },
  },
) as FastifyInstance;

/**
 * The fields of a plugin argument that a test can override.
 *
 * `query` can be any function that resolves to a query result: it does not
 * need to match the result type to the `ask` and `select` options.
 */
export type PluginArgumentOverrides = Partial<Omit<TrifidPluginArgument, 'query'>> & {
  query?: (query: string, options?: TrifidQueryOptions) => Promise<AnyQueryResult>;
};

/**
 * Create the argument given to a plugin, to call the plugin function directly
 * in a test. Every field has a default value, and can be overridden.
 *
 * - `logger` records its messages (see `createFakeLogger`);
 * - `query` fails, since there is no endpoint;
 * - `render` returns an empty string;
 * - `notFound` answers with a `404`;
 * - `getInstanceUrl` gives `http://localhost/`, under the subpath;
 * - `server` is not available.
 *
 * @param overrides The fields to override.
 * @returns The plugin argument.
 */
export const createPluginArgument = ({
  query,
  ...overrides
}: PluginArgumentOverrides = {}): TrifidPluginArgument => ({
  paths: [],
  methods: [],
  hosts: [],
  config: {},
  subpath: '/',
  getInstanceUrl: () => `http://localhost${overrides.subpath ?? '/'}`,
  logger: createFakeLogger().logger,
  server: unavailableServer,
  render: async () => '',
  query: (query ??
    (async () => {
      throw new Error('No SPARQL endpoint is available when calling a plugin directly');
    })) as TrifidQuery,
  notFound: async (_request: FastifyRequest, reply: FastifyReply) => {
    reply.code(404).send('Not Found');
  },
  registerTemplateHelper: () => {},
  trifidEvents: new EventEmitter(),
  ...overrides,
});
