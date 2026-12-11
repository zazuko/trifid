/**
 * Smoke tests of the Docker image, run by the CI against running containers.
 *
 * `TRIFID_URLS` lists the instances to test, separated by commas; each serves
 * the data of `data.nt`, under `http://example.org/` (the `DATASET_BASE_URL`).
 */

import { match, ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

const urls = (process.env.TRIFID_URLS ?? '')
  .split(',')
  .map((url) => url.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (urls.length === 0) {
  throw new Error('Set TRIFID_URLS to the URLs of the instances to test, separated by commas');
}

/**
 * Fetch a path of an instance, and read the body of the response.
 *
 * @param base The URL of the instance.
 * @param path The path.
 * @param headers The headers of the request.
 * @returns The response and its body.
 */
const get = async (base: string, path: string, headers: Record<string, string> = {}) => {
  const response = await fetch(`${base}${path}`, { headers, redirect: 'manual' });
  return { response, body: await response.text() };
};

/**
 * Find the scripts and stylesheets of a page that the instance serves.
 *
 * @param base The URL of the instance.
 * @param pageUrl The URL of the page.
 * @param body The HTML of the page.
 * @returns The URLs of the assets.
 */
const localAssets = (base: string, pageUrl: string, body: string) => {
  const references = [
    ...body.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g),
    ...body.matchAll(/<link\b[^>]*\shref="([^"]+)"/g),
  ].map((found) => new URL(found[1]!, pageUrl).href);
  return [...new Set(references)].filter((url) => url.startsWith(`${base}/`));
};

for (const base of urls) {
  describe(`Trifid image at ${base}`, () => {
    it('should answer the health check', async () => {
      const { response, body } = await get(base, '/healthz');
      strictEqual(response.status, 200);
      strictEqual(body, 'OK\n');
    });

    it('should answer 404 for an unknown route', async () => {
      const { response } = await get(base, '/this/route/does/not/exist', { accept: 'text/html' });
      strictEqual(response.status, 404);
    });

    for (const path of ['/', '/sparql/', '/graph-explorer/', '/spex/']) {
      it(`should serve ${path} and all its scripts and stylesheets`, async () => {
        const { response, body } = await get(base, path, { accept: 'text/html' });
        strictEqual(response.status, 200);
        match(response.headers.get('content-type') ?? '', /^text\/html/);

        const assets = localAssets(base, `${base}${path}`, body);
        ok(assets.length > 0, `${path} should reference some assets`);
        for (const asset of assets) {
          const res = await fetch(asset);
          await res.arrayBuffer();
          strictEqual(res.status, 200, `${asset} should be served`);
        }
      });
    }

    it('should answer SPARQL queries through /query', async () => {
      const query = 'ASK { <http://example.org/person/amy> ?p ?o }';
      const { response, body } = await get(base, `/query?query=${encodeURIComponent(query)}`, {
        accept: 'application/sparql-results+json',
      });
      strictEqual(response.status, 200);
      strictEqual(JSON.parse(body).boolean, true);
    });

    it('should dereference an entity as HTML, with the labels of the linked ones', async () => {
      const { response, body } = await get(base, '/person/amy', { accept: 'text/html' });
      strictEqual(response.status, 200);
      match(response.headers.get('content-type') ?? '', /^text\/html/);
      ok(body.includes('Amy Farrah Fowler'), 'the name of the entity should be shown');
      ok(body.includes('Sheldon Cooper'), 'the label of a linked entity should be shown');
      ok(body.includes(`${base}/person/sheldon`), 'the IRIs should be rewritten to the instance');
    });

    it('should dereference an entity as Turtle', async () => {
      const { response, body } = await get(base, '/person/amy', { accept: 'text/turtle' });
      strictEqual(response.status, 200);
      match(response.headers.get('content-type') ?? '', /^text\/turtle/);
      ok(body.includes('Amy Farrah Fowler'), body);
      // The IRIs of the dataset (the people) are rewritten to the instance
      const people = [...body.matchAll(/<([^>]+)>/g)]
        .map((found) => new URL(found[1]!))
        .filter((iri) => iri.pathname.startsWith('/person/'));
      ok(people.length > 0, body);
      ok(
        people.every((iri) => iri.host === new URL(base).host),
        body,
      );
    });

    it('should answer 404 for an entity that does not exist', async () => {
      const { response } = await get(base, '/person/nobody', { accept: 'text/html' });
      strictEqual(response.status, 404);
    });
  });
}
