import { deepStrictEqual, ok, strictEqual, throws } from 'node:assert';
import { describe, it } from 'node:test';

import rdf from '@zazuko/env';

import { createEntityRenderer, getRendererConfig } from '../renderer/entity.ts';

/**
 * Create a request with the given query parameters and session language.
 *
 * @param query Query parameters.
 * @param currentLanguage Language stored in the session.
 * @returns The request.
 */
const createRequest = (query: Record<string, string> = {}, currentLanguage = 'en') => ({
  query,
  session: {
    get: (key: string) => (key === 'currentLanguage' ? currentLanguage : undefined),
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

    it('should prefer the configured `highlightLanguage` to the language of the session', () => {
      const config = getRendererConfig(createRequest({}, 'fr'), { highlightLanguage: 'de' });

      strictEqual(config.highlightLanguage, 'de');
    });

    it('should prefer the `highlightLanguage` query parameter to the configured one', () => {
      const config = getRendererConfig(createRequest({ highlightLanguage: 'it' }, 'fr'), {
        highlightLanguage: 'de',
      });

      strictEqual(config.highlightLanguage, 'it');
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
});
