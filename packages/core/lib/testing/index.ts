/**
 * Helpers to test Trifid and its plugins, exported as `trifid-core/test`.
 *
 * They are meant for test files only: nothing in Trifid's runtime imports them.
 */

export { assertRejection } from './assert.ts';
export { fetchText } from './http.ts';
export type { TestRequestInit, TestResponse } from './http.ts';
export { startTestInstance } from './instance.ts';
export type { TestInstance, TestInstanceOptions, TestPluginEntry } from './instance.ts';
export { getListenerURL } from './listener.ts';
export { createFakeLogger, createPluginArgument } from './plugin.ts';
export type { FakeLogger, FakeLogLevel, PluginArgumentOverrides } from './plugin.ts';
export { startFakeSparqlEndpoint } from './sparql.ts';
export type {
  FakeSparqlEndpoint,
  FakeSparqlHandler,
  FakeSparqlRequest,
  FakeSparqlResponse,
} from './sparql.ts';
