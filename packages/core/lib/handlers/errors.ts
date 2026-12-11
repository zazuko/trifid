import { STATUS_CODES } from 'node:http';

import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

/**
 * Error handler.
 *
 * A client error, such as a request body that is too large or that cannot be
 * parsed, keeps its status, with the standard message for it. Any other error
 * is answered with a generic 500 response, so that no internal details leak
 * to the client.
 *
 * @param error Error.
 * @param request Request.
 * @param reply Reply.
 */
const handler = async (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
  const status = error.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    request.log.info(error);
    return reply.status(status).send(STATUS_CODES[status] ?? 'Bad Request');
  }

  request.log.error(error);
  return reply.status(500).send('Internal Server Error');
};

export default handler;
