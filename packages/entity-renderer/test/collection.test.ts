import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startTestInstance } from 'trifid-core/test';
import fetchHandler from 'trifid-handler-fetch';

import entityRendererTrifidPlugin from '../index.ts';
import { parseCollectionPaging } from '../lib/collection.ts';

import type { ConfigRecord } from 'trifid-core';

const dataPath = fileURLToPath(new URL('./support/collection.ttl', import.meta.url));

/**
 * Start an instance that serves the test collection, with a SPARQL endpoint.
 *
 * @param config Additional configuration of the entity renderer.
 * @returns The started instance.
 */
const startInstance = (config: ConfigRecord = {}) =>
  startTestInstance(
    {
      endpoint: {
        module: fetchHandler,
        paths: ['/query'],
        methods: ['GET', 'POST'],
        config: { url: dataPath, contentType: 'text/turtle', baseIri: 'http://example.org/' },
      },
      entityRenderer: {
        module: entityRendererTrifidPlugin,
        config: {
          collectionPaging: {
            type: 'http://example.org/Collection',
            membershipPredicate: 'http://example.org/member',
            pageSize: 10,
          },
          ...config,
        },
      },
    },
    { config: { globals: { endpoints: { default: { url: '/query' } } } } },
  );

/**
 * Get the members shown in a page: the items whose IRI appears as is.
 *
 * @param body The HTML of the page.
 * @returns The names of the items, in order.
 */
const shownMembers = (body: string): string[] =>
  [...new Set([...body.matchAll(/\/(item-\d+)\b/g)].map((match) => match[1] as string))].sort();

/**
 * Get a link of the page navigation.
 *
 * @param body The HTML of the page.
 * @param rel The relation of the link (`next` or `prev`).
 * @returns The link, or `undefined` if there is none.
 */
const pageLink = (body: string, rel: string): string | undefined =>
  body.match(new RegExp(`<a href="([^"]*)" rel="${rel}">`))?.[1]?.replaceAll('&amp;', '&');

const items = (from: number, to: number) =>
  Array.from(
    { length: to - from + 1 },
    (_, index) => `item-${String(from + index).padStart(2, '0')}`,
  );

const html = { accept: 'text/html' };

describe('collection paging', () => {
  it('should show the first page of the members, with the other properties', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    deepStrictEqual(shownMembers(res.body), items(1, 10));
    strictEqual(res.body.includes('The collection'), true);
    // The blank node is described too
    strictEqual(res.body.includes('The creator'), true);
    strictEqual(pageLink(res.body, 'prev'), undefined);
    strictEqual(
      pageLink(res.body, 'next'),
      `?${new URLSearchParams({ membersAfter: 'http://example.org/item-10' })}`,
    );
  });

  it('should go through the pages, forward and backward', async () => {
    await using instance = await startInstance();
    const get = (link: string) =>
      instance.fetch(`/collection${link}`, { host: 'example.org', headers: html });

    const second = await get(
      `?${new URLSearchParams({ membersAfter: 'http://example.org/item-10' })}`,
    );
    deepStrictEqual(shownMembers(second.body), items(11, 20));

    const last = await get(pageLink(second.body, 'next') as string);
    deepStrictEqual(shownMembers(last.body), items(21, 25));
    strictEqual(pageLink(last.body, 'next'), undefined);

    const backToSecond = await get(pageLink(last.body, 'prev') as string);
    deepStrictEqual(shownMembers(backToSecond.body), items(11, 20));

    const backToFirst = await get(pageLink(backToSecond.body, 'prev') as string);
    deepStrictEqual(shownMembers(backToFirst.body), items(1, 10));
    strictEqual(pageLink(backToFirst.body, 'prev'), undefined);
    strictEqual(typeof pageLink(backToFirst.body, 'next'), 'string');
  });

  it('should keep the other query parameters in the links', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/collection?compactMode=true', {
      host: 'example.org',
      headers: html,
    });

    const next = new URLSearchParams(pageLink(res.body, 'next'));
    strictEqual(next.get('compactMode'), 'true');
    strictEqual(next.get('membersAfter'), 'http://example.org/item-10');
  });

  it('should give all the members in the RDF formats', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/collection?format=nt', { host: 'example.org' });

    strictEqual(res.status, 200);
    deepStrictEqual(shownMembers(res.body), items(1, 25));
  });

  it('should show all the members of a resource that does not have the configured type', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/list', { host: 'example.org', headers: html });

    deepStrictEqual(shownMembers(res.body), items(1, 25));
    strictEqual(res.body.includes('<nav class="entity-pagination"'), false);
  });

  it('should show all the members without the option', async () => {
    await using instance = await startInstance({ collectionPaging: false });
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    deepStrictEqual(shownMembers(res.body), items(1, 25));
  });

  it('should page the members with their rewritten IRIs, and keep the IRIs of the data in the links', async () => {
    await using instance = await startInstance({ datasetBaseUrl: 'http://example.org/' });
    const res = await instance.fetch('/collection', { headers: html });

    strictEqual(res.status, 200);
    // The members are shown with the URL of the instance
    deepStrictEqual(
      [...new Set([...res.body.matchAll(/href="([^"]*)\/item-\d+"/g)].map((match) => match[1]))],
      [instance.url],
    );
    strictEqual(
      new URLSearchParams(pageLink(res.body, 'next')).get('membersAfter'),
      'http://example.org/item-10',
    );
  });

  it('should reject invalid page parameters', async () => {
    await using instance = await startInstance();
    const get = (params: Record<string, string>) =>
      instance.fetch(`/collection?${new URLSearchParams(params)}`, {
        host: 'example.org',
        headers: html,
      });

    strictEqual((await get({ membersAfter: 'http://example.org/a" } #' })).status, 400);
    strictEqual(
      (await get({ membersAfter: 'http://example.org/a', membersBefore: 'http://example.org/b' }))
        .status,
      400,
    );
  });
});

describe('parseCollectionPaging', () => {
  const valid = {
    type: 'http://example.org/Collection',
    membershipPredicate: 'http://example.org/member',
  };

  it('should be disabled without a value', () => {
    strictEqual(parseCollectionPaging(undefined), undefined);
    strictEqual(parseCollectionPaging(false), undefined);
  });

  it('should use 100 members per page by default', () => {
    deepStrictEqual(parseCollectionPaging(valid), { ...valid, pageSize: 100 });
  });

  it('should reject invalid values', () => {
    throws(() => parseCollectionPaging('yes'), /must be an object/);
    throws(() => parseCollectionPaging({ ...valid, type: 'Collection' }), /type/);
    throws(
      () => parseCollectionPaging({ ...valid, membershipPredicate: 'http://a/b>' }),
      /membershipPredicate/,
    );
    throws(() => parseCollectionPaging({ ...valid, pageSize: 0 }), /pageSize/);
    throws(() => parseCollectionPaging({ ...valid, pageSize: 1.5 }), /pageSize/);
    throws(() => parseCollectionPaging({ ...valid, pageSize: '10' }), /pageSize/);
  });
});
