import { deepStrictEqual, ok, strictEqual, throws } from 'node:assert';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';

import rdf from '@zazuko/env';
import {
  DEFAULT_FEATURES,
  DEFAULT_HTML_DATATYPES,
  DEFAULT_MARKDOWN_DATATYPES,
  DEFAULT_XML_DATATYPES,
} from '@zazuko/rdf-entity-webcomponent';

import {
  createEntityRenderer,
  getRendererConfig,
  parseWebComponentOptions,
} from '../renderer/entity.ts';

/**
 * Create a request with the given query parameters and session language.
 *
 * @param query Query parameters.
 * @param currentLanguage Language stored in the session.
 * @param languageSource Where the language of the session comes from.
 * @returns The request.
 */
const createRequest = (
  query: Record<string, string | string[]> = {},
  currentLanguage = 'en',
  languageSource = 'default',
) => ({
  query,
  session: {
    get: (key: string) =>
      ({ currentLanguage, languageSource })[key as 'currentLanguage' | 'languageSource'],
  },
});

describe('renderer options', () => {
  describe('languages', () => {
    it('should put the `lang` query parameter before the configured languages', () => {
      const config = getRendererConfig(createRequest({ lang: 'it' }), {
        preferredLanguages: ['de', 'it', 'rm'],
      });

      deepStrictEqual(config.preferredLanguages, ['it', 'de', 'rm']);
    });

    it('should keep the configured languages without the `lang` query parameter', () => {
      const config = getRendererConfig(createRequest(), { preferredLanguages: ['de', 'rm'] });

      deepStrictEqual(config.preferredLanguages, ['de', 'rm']);
    });

    it('should highlight the language of the session by default', () => {
      const config = getRendererConfig(createRequest({}, 'fr'));

      strictEqual(config.highlightLanguage, 'fr');
    });

    it('should prefer the configured `highlightLanguage` to the default language', () => {
      const config = getRendererConfig(createRequest({}, 'fr'), { highlightLanguage: 'de' });

      strictEqual(config.highlightLanguage, 'de');
    });

    for (const source of ['query', 'cookie', 'header']) {
      it(`should prefer the language of the user (${source}) to the configured one`, () => {
        const config = getRendererConfig(createRequest({}, 'fr', source), {
          highlightLanguage: 'de',
        });

        strictEqual(config.highlightLanguage, 'fr');
      });
    }

    it('should prefer the `highlightLanguage` query parameter to the configured one', () => {
      const config = getRendererConfig(createRequest({ highlightLanguage: 'it' }, 'fr'), {
        highlightLanguage: 'de',
      });

      strictEqual(config.highlightLanguage, 'it');
    });
  });

  describe('query parameters', () => {
    it('should use the first value of a repeated parameter', () => {
      const config = getRendererConfig(
        createRequest({
          lang: ['it', 'fr'],
          highlightLanguage: ['rm', 'fr'],
          technicalCues: ['false', 'true'],
          maxLevel: ['2', '5'],
        }),
        { preferredLanguages: ['de', 'it'] },
      );

      deepStrictEqual(config.preferredLanguages, ['it', 'de']);
      strictEqual(config.highlightLanguage, 'rm');
      strictEqual(config.technicalCues, false);
      strictEqual(config.maxLevel, 2);
    });

    it('should ignore an invalid `maxLevel`', () => {
      for (const maxLevel of ['abc', '', '0', '-1', '1.5', '1000', '2abc']) {
        strictEqual(getRendererConfig(createRequest({ maxLevel })).maxLevel, 3, maxLevel);
        strictEqual(
          getRendererConfig(createRequest({ maxLevel }), { maxLevel: 5 }).maxLevel,
          5,
          maxLevel,
        );
      }
    });
  });

  describe('labelProperties', () => {
    it('should read the configured label properties as IRIs', () => {
      const config = getRendererConfig(createRequest(), {
        labelProperties: ['http://example.org/title'],
      });

      ok(config.labelProperties[0].equals(rdf.namedNode('http://example.org/title')));
    });

    it('should hide the configured label properties in simplified mode', () => {
      const config = getRendererConfig(createRequest({ simplifiedMode: 'true' }), {
        labelProperties: ['http://example.org/title'],
      });

      ok(config.ignoreProperties.has(rdf.namedNode('http://example.org/title')));
      ok(!config.ignoreProperties.has(rdf.ns.rdfs.label));
    });

    it('should reject invalid label properties at startup', () => {
      throws(() => createEntityRenderer({ options: { labelProperties: [42] } }));
      throws(() => createEntityRenderer({ options: { labelProperties: [] } }));
    });

    it('should use the configured label properties for the label of the entity', async () => {
      const iri = 'http://example.org/entity';
      const dataset = rdf.dataset([
        rdf.quad(rdf.namedNode(iri), rdf.ns.rdfs.label, rdf.literal('Default label')),
        rdf.quad(
          rdf.namedNode(iri),
          rdf.namedNode('http://example.org/title'),
          rdf.literal('Configured label'),
        ),
      ]);
      const render = createEntityRenderer({
        options: { labelProperties: ['http://example.org/title'] },
      });

      const { entityLabel } = await render(createRequest(), { dataset, entityRoot: iri });

      strictEqual(entityLabel, 'Configured label');
    });
  });

  describe('language of the labels', () => {
    const iri = 'http://example.org/thing';
    const dataset = rdf.dataset(
      (
        [
          ['Thing', 'en'],
          ['Chose', 'fr'],
          ['Cosa', 'it'],
        ] as const
      ).map(([label, language]) =>
        rdf.quad(rdf.namedNode(iri), rdf.ns.rdfs.label, rdf.literal(label, language)),
      ),
    );

    /**
     * Render the entity for a user, and get its label.
     *
     * @param language The language of the user.
     * @param preferredLanguages The configured preferred languages.
     * @returns The label of the entity.
     */
    const labelFor = async (language: string, preferredLanguages: string[]) => {
      const render = createEntityRenderer({ options: { preferredLanguages } });
      const { entityLabel } = await render(createRequest({}, language, 'header'), {
        dataset,
        entityRoot: iri,
      });
      return entityLabel;
    };

    it('should show the label in the language of the user', async () => {
      strictEqual(await labelFor('it', ['en', 'fr', 'de', 'it']), 'Cosa');
    });

    it('should fall back to the preferred languages, in their order', async () => {
      strictEqual(await labelFor('de', ['de', 'fr', 'it', 'en']), 'Chose');
      strictEqual(await labelFor('de', ['de', 'it', 'fr', 'en']), 'Cosa');
    });
  });

  describe('propertyOrder', () => {
    const iri = 'http://example.org/entity';
    const properties = {
      alpha: 'http://example.org/alpha',
      description: 'http://schema.org/description',
      name: 'http://schema.org/name',
    };
    const dataset = rdf.dataset(
      Object.entries(properties).map(([value, property]) =>
        rdf.quad(rdf.namedNode(iri), rdf.namedNode(property), rdf.literal(value)),
      ),
    );

    /**
     * Render the entity, and get the order of its properties.
     *
     * @param options The configured options.
     * @returns The names of the properties, in the order they are displayed.
     */
    const renderedOrder = async (options: Record<string, unknown> = {}) => {
      const render = createEntityRenderer({ options });
      const { entityHtml } = await render(createRequest(), { dataset, entityRoot: iri });
      return Object.entries(properties)
        .map(([name, property]) => ({ name, index: entityHtml.indexOf(`href="${property}"`) }))
        .sort((a, b) => a.index - b.index)
        .map(({ name }) => name);
    };

    it('should sort the properties by IRI by default', async () => {
      deepStrictEqual(await renderedOrder(), ['alpha', 'description', 'name']);
    });

    it('should display the configured properties first, as prefixed names or IRIs', async () => {
      deepStrictEqual(
        await renderedOrder({ propertyOrder: ['schema:name', 'http://schema.org/description'] }),
        ['name', 'description', 'alpha'],
      );
    });

    it('should accept a single property', async () => {
      deepStrictEqual(await renderedOrder({ propertyOrder: 'schema:name' }), [
        'name',
        'alpha',
        'description',
      ]);
    });

    it('should read the configured properties as terms', () => {
      const { propertyOrder } = parseWebComponentOptions({
        propertyOrder: ['schema:name', 'http://example.org/alpha'],
      });

      deepStrictEqual(
        propertyOrder.map((term) => term.value),
        ['http://schema.org/name', 'http://example.org/alpha'],
      );
    });

    it('should reject an invalid property order at startup', () => {
      throws(
        () => createEntityRenderer({ options: { propertyOrder: [42] } }),
        /`propertyOrder` configuration must be a list of strings/,
      );
    });
  });

  describe('rich literals (Markdown, HTML and XML)', () => {
    const iri = 'http://example.org/entity';
    const description = rdf.namedNode('http://schema.org/description');

    /**
     * Render an entity that has a single `schema:description`.
     *
     * @param value The description.
     * @param options The configured options.
     * @returns The HTML of the entity, without the Lit markers.
     */
    const renderDescription = async (
      value: ReturnType<typeof rdf.literal>,
      options: Record<string, unknown> = {},
    ) => {
      const dataset = rdf.dataset([rdf.quad(rdf.namedNode(iri), description, value)]);
      const render = createEntityRenderer({ options });
      const { entityHtml } = await render(createRequest(), { dataset, entityRoot: iri });
      // Remove the markers (HTML comments) that Lit adds to the rendered HTML, until there is
      // none left, since removing one could join the text around it into a new one
      let html = entityHtml;
      let previous;
      do {
        previous = html;
        html = html.replace(/<!--.*?-->/gs, '');
      } while (html !== previous);
      return html;
    };

    const markdown = rdf.namedNode('https://www.iana.org/assignments/media-types/text/markdown');

    it('should disable every format by default, with the defaults of the web component', () => {
      const config = getRendererConfig(createRequest());

      for (const [format, datatypes] of [
        ['markdown', DEFAULT_MARKDOWN_DATATYPES],
        ['html', DEFAULT_HTML_DATATYPES],
        ['xml', DEFAULT_XML_DATATYPES],
      ] as const) {
        strictEqual(config[format].enabled, false, format);
        strictEqual(config[format].anyDatatype, false, format);
        deepStrictEqual(
          config[format].datatypes.map((term: { value: string }) => term.value),
          datatypes.map((term: { value: string }) => term.value),
          format,
        );
        deepStrictEqual(config[format].properties, [], format);
        deepStrictEqual(config[format].features, DEFAULT_FEATURES, format);
      }
    });

    it('should read the configured options', () => {
      const {
        markdown: markdownOptions,
        html,
        xml,
      } = parseWebComponentOptions({
        renderMarkdown: true,
        markdownDatatypes: ['*'],
        markdownProperties: ['schema:description', 'http://example.org/abstract'],
        markdownFeatures: ['strong', 'list', 'not-a-feature'],
        renderHtml: true,
        htmlDatatypes: 'http://example.org/html',
        renderXml: false,
      });

      strictEqual(markdownOptions.enabled, true);
      strictEqual(markdownOptions.anyDatatype, true);
      deepStrictEqual(markdownOptions.datatypes, []);
      deepStrictEqual(
        markdownOptions.properties.map((term) => term.value),
        ['http://schema.org/description', 'http://example.org/abstract'],
      );
      // Unknown features are ignored
      deepStrictEqual(markdownOptions.features, ['strong', 'list']);
      strictEqual(html.enabled, true);
      deepStrictEqual(
        html.datatypes.map((term) => term.value),
        ['http://example.org/html'],
      );
      strictEqual(xml.enabled, false);
    });

    it('should reject invalid options at startup', () => {
      throws(
        () => createEntityRenderer({ options: { renderMarkdown: 'yes' } }),
        /`renderMarkdown` configuration must be a boolean/,
      );
      throws(
        () => createEntityRenderer({ options: { htmlProperties: [42] } }),
        /`htmlProperties` configuration must be a list of strings/,
      );
      throws(
        () => createEntityRenderer({ options: { xmlFeatures: { strong: true } } }),
        /`xmlFeatures` configuration must be a list of strings/,
      );
    });

    it('should render Markdown literals as text by default', async () => {
      const html = await renderDescription(rdf.literal('some **bold** text', markdown));

      ok(html.includes('some **bold** text'), html);
      ok(!html.includes('<strong>'), html);
    });

    it('should render Markdown literals when enabled', async () => {
      const html = await renderDescription(rdf.literal('some **bold** text', markdown), {
        renderMarkdown: true,
      });

      ok(html.includes('<strong>bold</strong>'), html);
    });

    it('should render the literals of the configured properties as Markdown', async () => {
      const value = rdf.literal('some **bold** text');

      ok(!(await renderDescription(value, { renderMarkdown: true })).includes('<strong>'));
      ok(
        (
          await renderDescription(value, {
            renderMarkdown: true,
            markdownProperties: ['schema:description'],
          })
        ).includes('<strong>bold</strong>'),
      );
    });

    it('should only render the configured Markdown features', async () => {
      const html = await renderDescription(
        rdf.literal('some **bold** and _emphasized_ text', markdown),
        {
          renderMarkdown: true,
          markdownFeatures: ['emphasis'],
        },
      );

      ok(html.includes('<em>emphasized</em>'), html);
      ok(!html.includes('<strong>'), html);
    });

    it('should render HTML literals when enabled, without scripts', async () => {
      const value = rdf.literal(
        '<p>a <em>nice</em> text</p><script>alert(1)</script>',
        rdf.ns.rdf.HTML,
      );

      ok(!(await renderDescription(value)).includes('<em>nice</em>'));
      const html = await renderDescription(value, { renderHtml: true });
      ok(html.includes('<em>nice</em>'), html);
      ok(!html.includes('<script>alert'), html);
    });

    it('should render XML literals when enabled', async () => {
      const value = rdf.literal(
        '<p xmlns="http://www.w3.org/1999/xhtml">an <strong>XML</strong> text</p>',
        rdf.ns.rdf.XMLLiteral,
      );

      ok(!(await renderDescription(value)).includes('<strong>XML</strong>'));
      const html = await renderDescription(value, { renderXml: true });
      ok(html.includes('<strong>XML</strong>'), html);
    });
  });
});

describe('renderer query parameters', () => {
  it('should let the request override the boolean options', () => {
    const options = {
      technicalCues: true,
      embedNamedNodes: false,
      embedBlankNodes: true,
      embedLists: true,
      compactMode: true,
      simplifiedMode: true,
    };

    const config = getRendererConfig(
      createRequest({
        technicalCues: 'false',
        embedNamedNodes: 'true',
        embedBlankNodes: 'false',
        embedLists: 'false',
        compactMode: 'false',
        simplifiedMode: 'false',
      }),
      options,
    );

    strictEqual(config.technicalCues, false);
    strictEqual(config.embedNamedNodes, true);
    strictEqual(config.embedBlankNodes, false);
    strictEqual(config.embedLists, false);
    strictEqual(config.compactMode, false);
    strictEqual(config.simplifiedMode, false);
    strictEqual(config.ignoreProperties, undefined);
  });

  it('should group the values in compact mode only', () => {
    const compact = getRendererConfig(createRequest());
    strictEqual(compact.groupValuesByProperty, true);
    strictEqual(compact.groupPropertiesByValue, true);

    const expanded = getRendererConfig(createRequest({ compactMode: 'false' }));
    strictEqual(expanded.groupValuesByProperty, false);
    strictEqual(expanded.groupPropertiesByValue, false);
  });

  it('should ignore the boolean values that are not `true` or `false`', () => {
    const config = getRendererConfig(createRequest({ technicalCues: 'yes', compactMode: '1' }));

    strictEqual(config.technicalCues, undefined);
    strictEqual(config.compactMode, undefined);
    // Without a compact mode, the values are not grouped
    strictEqual(config.groupValuesByProperty, undefined);
  });

  it('should read the `maxLevel` query parameter as a number', () => {
    strictEqual(getRendererConfig(createRequest()).maxLevel, 3);
    strictEqual(getRendererConfig(createRequest({ maxLevel: '5' })).maxLevel, 5);
    // An invalid value is ignored, and does not remove the limit
    strictEqual(getRendererConfig(createRequest({ maxLevel: 'deep' })).maxLevel, 3);
  });

  it('should accept label properties given as a single IRI or as terms', () => {
    const single = getRendererConfig(createRequest(), {
      labelProperties: 'http://example.org/title',
    });
    deepStrictEqual(
      single.labelProperties.map((term: { value: string }) => term.value),
      ['http://example.org/title'],
    );

    const term = rdf.namedNode('http://example.org/name');
    const terms = getRendererConfig(createRequest(), { labelProperties: [term] });
    strictEqual(terms.labelProperties[0], term);

    throws(
      () => getRendererConfig(createRequest(), { labelProperties: [rdf.literal('x')] }),
      /must be a non-empty list of IRIs/,
    );
  });
});

describe('createEntityRenderer', () => {
  const iri = 'http://example.org/amy';
  const dataset = rdf.dataset([
    rdf.quad(rdf.namedNode(iri), rdf.ns.schema.name, rdf.literal('Amy')),
    rdf.quad(rdf.namedNode(iri), rdf.ns.schema.knows, rdf.namedNode('http://example.org/bob')),
  ]);

  it('should not give a label nor a URL when the entity is not in the dataset', async () => {
    const render = createEntityRenderer({});

    const result = await render(createRequest(), {
      dataset,
      entityRoot: 'http://example.org/someone-else',
    });

    strictEqual(result.entityLabel, '');
    strictEqual(result.entityUrl, undefined);
  });

  it('should give the label and the URL of the entity', async () => {
    const render = createEntityRenderer({});

    const result = await render(createRequest(), { dataset, entityRoot: iri });

    strictEqual(result.entityLabel, 'Amy');
    strictEqual(result.entityUrl, iri);
  });

  it('should show the labels fetched by the configured label loader', async () => {
    const calls: Array<{ query: string; options: any }> = [];
    const query = async (sparql: string, options: any) => {
      calls.push({ query: sparql, options });
      return {
        contentType: 'application/n-triples; charset=utf-8',
        response: Readable.from([
          '<http://example.org/bob> <http://schema.org/name> "Bob, from the label loader" .\n',
        ]),
      };
    };
    const signal = new AbortController().signal;
    const render = createEntityRenderer({
      options: { labelLoader: { labelNamespace: 'http://example.org/' } },
      query,
    });

    const { entityHtml } = await render(createRequest(), {
      dataset,
      entityRoot: iri,
      replaceIri: (value: string) => value,
      headers: { cookie: 'i18n=en' },
      signal,
    });

    ok(entityHtml.includes('Bob, from the label loader'), entityHtml);
    // Only Bob, in the namespace of the loader, has no label
    strictEqual(calls.length, 1);
    ok(calls[0]?.query.includes('VALUES ?uri { <http://example.org/bob> }'), calls[0]?.query);
    deepStrictEqual(calls[0]?.options.headers, { cookie: 'i18n=en' });
  });
});
