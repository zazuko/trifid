import { deepStrictEqual, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { render } from '@lit-labs/ssr';
import rdf from '@zazuko/env';

import { createEntityRenderer } from '../renderer/entity.ts';
import { Debug } from '../renderer/web-component/Debug.ts';
import { renderTerm } from '../renderer/web-component/N3Term.ts';

/**
 * Remove the markers that Lit adds to the rendered HTML: its comments, and the
 * `<?>` that follows some parts.
 *
 * This is not a sanitizer: the HTML is the output of the tested templates, and
 * the markers are removed only to compare it with the expected HTML.
 *
 * @param html The rendered HTML.
 * @returns The HTML, without the markers.
 */
const stripMarkers = (html: string): string =>
  html
    .split(/<!--.*?-->/s)
    .join('')
    .replaceAll('<?>', '');

/**
 * Render a Lit template to HTML, without the markers that Lit adds.
 *
 * @param template The template.
 * @returns The HTML.
 */
const toHtml = (template: unknown): string => stripMarkers(Array.from(render(template)).join(''));

/**
 * Get the cells of the rows of the debug table.
 *
 * @param html The HTML.
 * @returns The text of the cells of each row, or `undefined` without a table.
 */
const debugRows = (html: string): string[][] | undefined => {
  const table = html.match(/<table class="debug">([\s\S]*?)<\/table>/)?.[1];
  if (table === undefined) {
    return undefined;
  }
  return [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...(row[1] as string).matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) =>
      (cell[1] as string).trim(),
    ),
  );
};

const amy = rdf.namedNode('http://example.org/amy');
const dataset = rdf.dataset([
  rdf.quad(amy, rdf.ns.schema.name, rdf.literal('Amy', 'en')),
  rdf.quad(amy, rdf.ns.schema.knows, rdf.blankNode('friend')),
]);

describe('renderTerm', () => {
  it('should link a named node, shortened with the known prefixes', () => {
    strictEqual(
      toHtml(renderTerm(rdf.ns.schema.name)),
      '<a href="http://schema.org/name">schema:name</a>',
    );
    strictEqual(
      toHtml(renderTerm(amy)),
      '<a href="http://example.org/amy">http://example.org/amy</a>',
    );
  });

  it('should only link the named nodes with a safe scheme', () => {
    strictEqual(
      toHtml(renderTerm(rdf.namedNode('mailto:amy@example.org'))),
      '<a href="mailto:amy@example.org">mailto:amy@example.org</a>',
    );
    strictEqual(
      toHtml(renderTerm(rdf.namedNode('javascript:alert(document.domain)'))),
      'javascript:alert(document.domain)',
    );
    strictEqual(toHtml(renderTerm(rdf.namedNode('JavaScript:alert(1)'))), 'JavaScript:alert(1)');
    strictEqual(
      toHtml(renderTerm(rdf.namedNode('data:text/html,<script>alert(1)</script>'))),
      'data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;',
    );
  });

  it('should write the other terms as N-Triples, escaped', () => {
    strictEqual(toHtml(renderTerm(rdf.literal('Amy', 'en'))), '&quot;Amy&quot;@en');
    strictEqual(toHtml(renderTerm(rdf.literal('<b>'))), '&quot;&lt;b&gt;&quot;');
    strictEqual(toHtml(renderTerm(rdf.blankNode('friend'))), '_:friend');
  });

  it('should name the default graph', () => {
    strictEqual(toHtml(renderTerm(rdf.defaultGraph())), 'Default graph');
  });

  it('should write the value of the objects that are not terms', () => {
    strictEqual(toHtml(renderTerm({ value: 'a value' })), 'a value');
    strictEqual(toHtml(renderTerm('a string')), 'a string');
  });
});

describe('Debug', () => {
  it('should show a row for each triple', () => {
    deepStrictEqual(debugRows(toHtml(Debug(dataset))), [
      [
        '<a href="http://example.org/amy">http://example.org/amy</a>',
        '<a href="http://schema.org/name">schema:name</a>',
        '&quot;Amy&quot;@en',
      ],
      [
        '<a href="http://example.org/amy">http://example.org/amy</a>',
        '<a href="http://schema.org/knows">schema:knows</a>',
        '_:friend',
      ],
    ]);
  });

  it('should show an empty table for an empty dataset', () => {
    deepStrictEqual(debugRows(toHtml(Debug(rdf.dataset()))), []);
  });
});

describe('debug rendering option', () => {
  /**
   * Render the entity.
   *
   * @param query The query parameters of the request.
   * @param options The configured options.
   * @returns The HTML of the entity.
   */
  const renderEntity = async (
    query: Record<string, string> = {},
    options: Record<string, unknown> = {},
  ) => {
    const renderer = createEntityRenderer({ options });
    const request = { query, session: { get: () => undefined } };
    const { entityHtml } = await renderer(request, { dataset, entityRoot: amy.value });
    return stripMarkers(entityHtml);
  };

  it('should not show the table by default', async () => {
    strictEqual(debugRows(await renderEntity()), undefined);
  });

  it('should show the table with `?debug=true`', async () => {
    strictEqual(debugRows(await renderEntity({ debug: 'true' }))?.length, 2);
  });

  it('should show the table when configured, unless the request disables it', async () => {
    strictEqual(debugRows(await renderEntity({}, { debug: true }))?.length, 2);
    strictEqual(debugRows(await renderEntity({ debug: 'false' }, { debug: true })), undefined);
  });
});
