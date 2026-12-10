import { describe, it } from 'node:test';
import { deepStrictEqual, equal, notEqual, ok, throws } from 'node:assert';

import { createFakeLogger } from 'trifid-core/test';

import { createQueryLogger, getOptions } from '../lib/config.ts';
import {
  DEFAULT_ENDPOINT_NAME,
  createEndpoints,
  getEndpointCookieAction,
  getRequestRewriteConfiguration,
  sanitizeEndpointName,
  selectEndpointName,
} from '../lib/endpoints.ts';
import { getQuery } from '../lib/query.ts';
import { authBasicHeader } from '../lib/utils.ts';

import type { ConfigRecord } from 'trifid-core';

/**
 * Create the endpoints for a configuration.
 *
 * @param config The configuration of the plugin.
 * @returns The endpoints.
 */
const endpointsFor = (config: ConfigRecord) => createEndpoints(getOptions(config), '/');

describe('config', () => {
  it('should not share the default values between instances', () => {
    const first = getOptions({ endpointUrl: 'http://a.example/query' });
    first.headers.Authorization = 'secret';

    deepStrictEqual(getOptions({}).headers, {});
    notEqual(getOptions({}).endpoints, getOptions({}).endpoints);
  });

  it('should not add the credentials of an instance to another one', () => {
    endpointsFor({ endpointUrl: 'http://a.example/query', username: 'user', password: 'pass' });
    const other = endpointsFor({ endpointUrl: 'http://b.example/query' });

    deepStrictEqual(other.get(DEFAULT_ENDPOINT_NAME)?.headers, {});
  });

  it('should log the queries at the configured level', () => {
    const { logger, messages } = createFakeLogger();
    createQueryLogger(logger, 'info')('SELECT * {}');

    deepStrictEqual(messages.info, ['SELECT * {}']);
  });

  it('should reject an unknown log level', () => {
    throws(() => createQueryLogger(createFakeLogger().logger, 'loud'), {
      message: 'Invalid queryLogLevel: loud',
    });
  });
});

describe('createEndpoints', () => {
  it('should create the default endpoint from the top-level options', () => {
    const endpoints = endpointsFor({
      endpointUrl: 'http://a.example/query',
      username: 'user',
      password: 'pass',
      headers: { 'x-custom': 'value' },
    });

    deepStrictEqual([...endpoints.keys()], [DEFAULT_ENDPOINT_NAME]);
    const endpoint = endpoints.get(DEFAULT_ENDPOINT_NAME);
    equal(endpoint?.url, 'http://a.example/query');
    deepStrictEqual(endpoint?.headers, {
      'x-custom': 'value',
      Authorization: authBasicHeader('user', 'pass'),
    });
  });

  it('should use the connection of endpoints.default when its URL is absolute', () => {
    const endpoint = endpointsFor({
      endpointUrl: 'http://top.example/query',
      username: 'top',
      password: 'top',
      endpoints: { default: { url: 'http://default.example/query', headers: { a: 'b' } } },
    }).get(DEFAULT_ENDPOINT_NAME);

    equal(endpoint?.url, 'http://default.example/query');
    deepStrictEqual(endpoint?.headers, { a: 'b' });
  });

  it('should use the top-level connection when endpoints.default has a relative URL', () => {
    const endpoint = endpointsFor({
      endpointUrl: 'http://top.example/query',
      datasetBaseUrl: 'http://top.example/',
      endpoints: {
        default: { url: '/query', datasetBaseUrl: 'http://data.example/', rewrite: true },
      },
    }).get(DEFAULT_ENDPOINT_NAME);

    equal(endpoint?.url, 'http://top.example/query');
    equal(endpoint?.datasetBaseUrl, 'http://data.example/');
    equal(endpoint?.rewriteConfigValue, true);
  });

  it('should create the other endpoints, with the top-level rewriting by default', () => {
    const endpoints = endpointsFor({
      datasetBaseUrl: 'http://data.example/',
      rewrite: true,
      allowRewriteToggle: false,
      endpoints: {
        default: { url: 'http://default.example/query' },
        other: { url: 'http://other.example/query', username: 'u', password: 'p' },
      },
    });

    deepStrictEqual([...endpoints.keys()], [DEFAULT_ENDPOINT_NAME, 'other']);
    const other = endpoints.get('other');
    equal(other?.url, 'http://other.example/query');
    equal(other?.headers.Authorization, authBasicHeader('u', 'p'));
    equal(other?.datasetBaseUrl, 'http://data.example/');
    equal(other?.allowRewriteToggle, false);
    equal(other?.rewriteConfig.rewrite, true);
  });

  it('should report the missing endpoints and URLs', () => {
    throws(() => endpointsFor({}), { message: 'Missing endpointUrl parameter' });
    throws(() => endpointsFor({ endpoints: { other: { url: 'http://a.example/' } } }), {
      message: 'Missing default endpoint in the endpoints configuration',
    });
    throws(() => endpointsFor({ endpoints: { default: { url: '/query' } } }), {
      message: 'Missing endpoints.default.url parameter',
    });
    throws(
      () =>
        endpointsFor({
          endpoints: { default: { url: 'http://a.example/' }, other: {} },
        }),
      { message: 'Missing endpoints.other.url parameter' },
    );
  });
});

describe('endpoint selection', () => {
  const endpoints = endpointsFor({
    endpoints: {
      default: { url: 'http://default.example/query' },
      other: { url: 'http://other.example/query' },
    },
  });

  it('should sanitize the endpoint names', () => {
    equal(sanitizeEndpointName('ot/her<>'), 'other');
  });

  it('should select the requested endpoint, if it exists', () => {
    equal(selectEndpointName(endpoints, 'other', undefined), 'other');
    equal(selectEndpointName(endpoints, 'other', 'default'), 'other');
    equal(selectEndpointName(endpoints, 'missing', 'other'), undefined);
  });

  it('should fall back to the saved endpoint, then to the default one', () => {
    equal(selectEndpointName(endpoints, undefined, 'other'), 'other');
    equal(selectEndpointName(endpoints, undefined, 'missing'), DEFAULT_ENDPOINT_NAME);
    equal(selectEndpointName(endpoints, undefined, undefined), DEFAULT_ENDPOINT_NAME);
  });

  it('should save the endpoint in the cookie, unless it is the default one', () => {
    equal(getEndpointCookieAction(undefined, 'other'), 'set');
    equal(getEndpointCookieAction('default', 'other'), 'set');
    equal(getEndpointCookieAction('other', 'other'), 'keep');
    equal(getEndpointCookieAction('other', DEFAULT_ENDPOINT_NAME), 'clear');
    equal(getEndpointCookieAction(undefined, DEFAULT_ENDPOINT_NAME), 'keep');
  });
});

describe('getRequestRewriteConfiguration', () => {
  const withBaseUrl = endpointsFor({
    endpointUrl: 'http://a.example/query',
    datasetBaseUrl: 'http://data.example/',
  }).get(DEFAULT_ENDPOINT_NAME);
  const withoutBaseUrl = endpointsFor({ endpointUrl: 'http://a.example/query' }).get(
    DEFAULT_ENDPOINT_NAME,
  );
  ok(withBaseUrl && withoutBaseUrl);

  it('should use the configured rewriting by default', () => {
    equal(getRequestRewriteConfiguration(withBaseUrl, undefined, '/'), withBaseUrl.rewriteConfig);
  });

  it('should turn the rewriting on and off', () => {
    equal(getRequestRewriteConfiguration(withBaseUrl, 'true', '/')?.rewrite, true);
    equal(getRequestRewriteConfiguration(withBaseUrl, 'false', '/')?.rewrite, false);
    equal(getRequestRewriteConfiguration(withoutBaseUrl, 'false', '/')?.rewrite, false);
  });

  it('should refuse to turn the rewriting on without a datasetBaseUrl', () => {
    equal(getRequestRewriteConfiguration(withoutBaseUrl, 'true', '/'), undefined);
  });

  it('should ignore the parameter if the endpoint does not allow it', () => {
    const endpoint = endpointsFor({
      endpointUrl: 'http://a.example/query',
      datasetBaseUrl: 'http://data.example/',
      allowRewriteToggle: false,
    }).get(DEFAULT_ENDPOINT_NAME);
    ok(endpoint);

    equal(getRequestRewriteConfiguration(endpoint, 'true', '/'), endpoint.rewriteConfig);
  });
});

describe('getQuery', () => {
  it('should read the query parameter of a GET request', () => {
    equal(getQuery('GET', { query: 'ASK {}' }, undefined), 'ASK {}');
    equal(getQuery('GET', {}, undefined), '');
  });

  it('should read the body of a POST request', () => {
    equal(getQuery('POST', {}, 'ASK {}'), 'ASK {}');
    equal(getQuery('POST', {}, { query: 'ASK {}' }), 'ASK {}');
    equal(getQuery('POST', {}, { query: ['ASK {}'] }), '["ASK {}"]');
    equal(getQuery('POST', {}, {}), '');
    equal(getQuery('POST', {}, undefined), '');
  });

  it('should not support other methods', () => {
    equal(getQuery('PUT', {}, 'ASK {}'), undefined);
  });
});
