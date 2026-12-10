import type { FastifyInstance } from 'fastify';

/**
 * Get the URL a started Fastify instance listens on (origin only, without the
 * subpath), for example `http://0.0.0.0:41234`.
 *
 * @param server The started server.
 * @returns The URL of the first address the server listens on.
 */
export const getListenerURL = (server: FastifyInstance): string => {
  const addresses = server.addresses().map((address) => {
    if (typeof address === 'string') {
      return address;
    }
    return `http://${address.address}:${address.port}`;
  });

  const [firstAddress] = addresses;
  if (firstAddress === undefined) {
    throw new Error('The listener is not listening');
  }

  return firstAddress;
};
