import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createFakeLogger, startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import fetchHandler from 'trifid-handler-fetch';

import entityRendererTrifidPlugin from '../index.ts';
import { formatCount, parseCollectionPaging, renderPageNavigation } from '../lib/collection.ts';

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
  body
    .match(new RegExp(`<a class="entity-pagination-button" href="([^"]*)" rel="${rel}"`))?.[1]
    ?.replaceAll('&amp;', '&');

/**
 * Get the position of the page shown in the navigation.
 *
 * @param body The HTML of the page.
 * @returns The position (`11–20 / 25`), or `undefined` if there is none.
 */
const shownPosition = (body: string): string | undefined =>
  body.match(/<span class="entity-pagination-count"[^>]*>([^<]*)<\/span>/)?.[1];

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
    strictEqual(shownPosition(res.body), '1\u201310 / 25');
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
    strictEqual(shownPosition(second.body), '11\u201320 / 25');

    const last = await get(pageLink(second.body, 'next') as string);
    deepStrictEqual(shownMembers(last.body), items(21, 25));
    strictEqual(shownPosition(last.body), '21\u201325 / 25');
    strictEqual(pageLink(last.body, 'next'), undefined);

    const backToSecond = await get(pageLink(last.body, 'prev') as string);
    deepStrictEqual(shownMembers(backToSecond.body), items(11, 20));
    strictEqual(shownPosition(backToSecond.body), '11\u201320 / 25');

    const backToFirst = await get(pageLink(backToSecond.body, 'prev') as string);
    deepStrictEqual(shownMembers(backToFirst.body), items(1, 10));
    strictEqual(pageLink(backToFirst.body, 'prev'), undefined);
    strictEqual(typeof pageLink(backToFirst.body, 'next'), 'string');
  });

  it('should go through the pages in descending order', async () => {
    await using instance = await startInstance({
      collectionPaging: {
        type: 'http://example.org/Collection',
        membershipPredicate: 'http://example.org/member',
        pageSize: 10,
        order: 'desc',
      },
    });
    const get = (link: string) =>
      instance.fetch(`/collection${link}`, { host: 'example.org', headers: html });

    const first = await get('');
    deepStrictEqual(shownMembers(first.body), items(16, 25));
    // The position counts in the order of the page
    strictEqual(shownPosition(first.body), '1\u201310 / 25');
    strictEqual(
      first.body.includes(
        'aria-label="Ordered by IRI, descending: sort ascending"><svg class="entity-pagination-icon"',
      ),
      true,
    );

    const second = await get(pageLink(first.body, 'next') as string);
    deepStrictEqual(shownMembers(second.body), items(6, 15));
    strictEqual(shownPosition(second.body), '11\u201320 / 25');

    const last = await get(pageLink(second.body, 'next') as string);
    deepStrictEqual(shownMembers(last.body), items(1, 5));
    strictEqual(pageLink(last.body, 'next'), undefined);

    const backToSecond = await get(pageLink(last.body, 'prev') as string);
    deepStrictEqual(shownMembers(backToSecond.body), items(6, 15));
  });

  it('should let the request change the order, and keep it in the links', async () => {
    await using instance = await startInstance();
    const get = (link: string) =>
      instance.fetch(`/collection${link}`, { host: 'example.org', headers: html });

    const ascending = await get('');
    const reversed = ascending.body
      .match(/href="([^"]*)" aria-label="Ordered by IRI, ascending: sort descending"/)?.[1]
      ?.replaceAll('&amp;', '&');
    strictEqual(reversed, '?membersOrder=desc');

    const descending = await get(reversed);
    deepStrictEqual(shownMembers(descending.body), items(16, 25));
    const next = pageLink(descending.body, 'next') as string;
    strictEqual(new URLSearchParams(next).get('membersOrder'), 'desc');
    deepStrictEqual(shownMembers((await get(next)).body), items(6, 15));

    // Changing the order goes back to the first page
    const reversedAgain = (await get(next)).body
      .match(/href="([^"]*)" aria-label="Ordered by IRI, descending: sort ascending"/)?.[1]
      ?.replaceAll('&amp;', '&');
    strictEqual(reversedAgain, '?membersOrder=asc');
  });

  it('should keep the other query parameters in the links, repeated ones included', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/collection?compactMode=true&tag=a&tag=b', {
      host: 'example.org',
      headers: html,
    });

    const next = new URLSearchParams(pageLink(res.body, 'next'));
    strictEqual(next.get('compactMode'), 'true');
    deepStrictEqual(next.getAll('tag'), ['a', 'b']);
    strictEqual(next.get('membersAfter'), 'http://example.org/item-10');

    const download = res.body
      .match(/href="([^"]*)" aria-label="All members, as N-Triples"/)?.[1]
      ?.replaceAll('&amp;', '&');
    deepStrictEqual(
      [...new URLSearchParams(download)],
      [
        ['compactMode', 'true'],
        ['tag', 'a'],
        ['tag', 'b'],
        ['format', 'nt'],
      ],
    );
  });

  it('should show the navigation before and after the members, with disabled buttons', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    strictEqual(res.body.split('<nav class="entity-pagination"').length - 1, 2);
    // On the first page, there is no first or previous page to go to
    for (const label of ['First page', 'Previous page']) {
      strictEqual(
        res.body.includes(
          `<span class="entity-pagination-button" aria-disabled="true" aria-label="${label}">`,
        ),
        true,
        label,
      );
    }
  });

  it('should not count the members when `showCount` is false', async () => {
    await using instance = await startInstance({
      collectionPaging: {
        type: 'http://example.org/Collection',
        membershipPredicate: 'http://example.org/member',
        pageSize: 10,
        showCount: false,
      },
    });
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    deepStrictEqual(shownMembers(res.body), items(1, 10));
    strictEqual(res.body.includes('<nav class="entity-pagination"'), true);
    strictEqual(shownPosition(res.body), undefined);
  });

  it('should link to the whole description in the configured format', async () => {
    await using instance = await startInstance({
      collectionPaging: {
        type: 'http://example.org/Collection',
        membershipPredicate: 'http://example.org/member',
        pageSize: 10,
        downloadFormat: 'ttl',
      },
    });
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    const download = res.body.match(/href="([^"]*)" aria-label="All members, as Turtle"/)?.[1];
    strictEqual(download, '?format=ttl');
    const turtle = await instance.fetch(`/collection${download}`, { host: 'example.org' });
    strictEqual(turtle.headers.get('content-type')?.startsWith('text/turtle'), true);
    deepStrictEqual(shownMembers(turtle.body), items(1, 25));
  });

  it('should not show the navigation when all the members are on one page', async () => {
    await using instance = await startInstance({
      collectionPaging: {
        type: 'http://example.org/Collection',
        membershipPredicate: 'http://example.org/member',
        pageSize: 25,
      },
    });
    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    deepStrictEqual(shownMembers(res.body), items(1, 25));
    strictEqual(res.body.includes('<nav class="entity-pagination"'), false);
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

  it('should answer with a 502 when the description of the collection cannot be read', async () => {
    await using endpoint = await startFakeSparqlEndpoint((request) => {
      if (request.query.startsWith('ASK')) {
        return {
          contentType: 'application/sparql-results+json',
          body: JSON.stringify({ head: {}, boolean: true }),
        };
      }
      if (request.query.startsWith('SELECT')) {
        return {
          contentType: 'application/sparql-results+json',
          body: JSON.stringify({ head: { vars: ['member'] }, results: { bindings: [] } }),
        };
      }
      return { contentType: 'application/n-triples', body: '<http://example.org/c> broken' };
    });
    const { logger, messages } = createFakeLogger();
    await using instance = await startTestInstance(
      {
        entityRenderer: {
          module: async (trifid) => entityRendererTrifidPlugin({ ...trifid, logger }),
          config: {
            collectionPaging: {
              type: 'http://example.org/Collection',
              membershipPredicate: 'http://example.org/member',
            },
          },
        },
      },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const res = await instance.fetch('/collection', { host: 'example.org', headers: html });

    strictEqual(res.status, 502);
    strictEqual(res.body, 'Bad Gateway');
    strictEqual(messages.error.length, 1);
  });

  it('should reject invalid page parameters', async () => {
    await using instance = await startInstance();
    const get = (params: Record<string, string> | string[][]) =>
      instance.fetch(`/collection?${new URLSearchParams(params)}`, {
        host: 'example.org',
        headers: html,
      });

    strictEqual((await get({ membersOrder: 'random' })).status, 400);
    strictEqual(
      (
        await get([
          ['membersAfter', 'http://example.org/a'],
          ['membersAfter', 'http://example.org/b'],
        ])
      ).status,
      400,
    );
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
    deepStrictEqual(parseCollectionPaging(valid), {
      ...valid,
      pageSize: 100,
      order: 'asc',
      showCount: true,
      downloadFormat: 'nt',
    });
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
    throws(() => parseCollectionPaging({ ...valid, order: 'random' }), /order/);
    throws(() => parseCollectionPaging({ ...valid, showCount: 'no' }), /showCount/);
    throws(() => parseCollectionPaging({ ...valid, downloadFormat: 'html' }), /downloadFormat/);
    throws(() => parseCollectionPaging({ ...valid, downloadFormat: 'toString' }), /downloadFormat/);
  });
});

describe('renderPageNavigation', () => {
  const links = {
    first: '?',
    next: '?membersAfter=x',
    all: '?format=nt',
    reversed: '?membersOrder=desc',
  };

  it('should group the digits without depending on a language', () => {
    strictEqual(formatCount(7), '7');
    strictEqual(formatCount(1234), '1\u202f234');
    strictEqual(formatCount(1234567), '1\u202f234\u202f567');
  });

  it('should show the position of the page, with large numbers', () => {
    const navigation = renderPageNavigation('asc', links, {
      start: 1001,
      end: 1100,
      total: 1234567,
    });
    strictEqual(
      navigation.includes(
        '<span class="entity-pagination-count" aria-label="Members 1001 to 1100 of 1234567">1\u202f001\u20131\u202f100 / 1\u202f234\u202f567</span>',
      ),
      true,
    );
  });

  it('should only use icons, without visible text', () => {
    const navigation = renderPageNavigation('asc', links);
    strictEqual(navigation.includes('entity-pagination-count'), false);
    // The text between the tags is only made of line breaks
    const text = [...navigation.matchAll(/>([^<]*)</g)].map((match) => match[1]).join('');
    strictEqual(text.trim(), '');
  });
});
