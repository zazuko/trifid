import { STATUS_CODES } from 'node:http';

import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';

/**
 * Create the error handler.
 *
 * A client error, such as a request body that is too large or that cannot be
 * parsed, keeps its status, with the standard message for it, and is logged at
 * the `debug` level. Any other error is logged at the `error` level, and
 * answered with a generic 500 response, so that no internal details leak to
 * the client.
 *
 * The errors are logged with the logger of the instance: the one of Fastify is
 * disabled.
 *
 * @param options Options.
 * @param options.logger The logger of the instance.
 * @returns The error handler.
 */
const factory = ({ logger }: { logger: Logger }) => {
  /**
   * Error handler.
   *
   * @param error Error.
   * @param request Request.
   * @param reply Reply.
   */
  const handler = async (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    const status = error.statusCode;
    const context = { err: error, method: request.method, url: request.url };
    if (typeof status === 'number' && status >= 400 && status < 500) {
      logger.debug(context, `${request.method} ${request.url}: ${error.message}`);
      return reply.status(status).send(STATUS_CODES[status] ?? 'Bad Request');
    }

    logger.error(context, `${request.method} ${request.url}: ${error.message}`);
    return reply.status(500).send('Internal Server Error');
  };
  return handler;
};

export default factory;
