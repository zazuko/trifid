import type { FastifyInstance } from 'fastify';

/**
 * Get the URL of an address a server listens on, with an IPv6 address in
 * brackets (`http://[::1]:8080`); a socket path is given as it is.
 *
 * @param address The address, as `server.addresses()` gives it.
 * @returns The URL of the address.
 */
export const getAddressURL = (address: string | { address: string; port: number }): string => {
  if (typeof address === 'string') {
    return address;
  }
  const host = address.address.includes(':') ? `[${address.address}]` : address.address;
  return `http://${host}:${address.port}`;
};

/**
 * Get the URL a started Fastify instance listens on (origin only, without the
 * subpath), for example `http://127.0.0.1:41234`.
 *
 * @param server The started server.
 * @returns The URL of the first address the server listens on.
 */
export const getListenerURL = (server: FastifyInstance): string => {
  const addresses = server.addresses().map(getAddressURL);

  const [firstAddress] = addresses;
  if (firstAddress === undefined) {
    throw new Error('The listener is not listening');
  }

  return firstAddress;
};
