import type { TrifidPlugin } from '../../../types/index.ts';

/**
 * A plugin whose route answers after a while, and that reports on its standard
 * output when it receives a request and when the server closes.
 */
const factory: TrifidPlugin = async ({ trifidEvents }) => {
  trifidEvents.on('close', () => {
    process.stdout.write('trifid closed\n');
  });

  return {
    routeHandler: async () => async (_request, reply) => {
      process.stdout.write('request received\n');
      await new Promise((resolve) => setTimeout(resolve, 500));
      return reply.send('done');
    },
  };
};

export default factory;
