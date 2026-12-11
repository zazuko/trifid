import { describe, it } from 'node:test';
import { strictEqual, throws } from 'node:assert';

import { getRewriteConfiguration } from '../lib/sparql/rewrite.ts';

describe('getRewriteConfiguration', () => {
  describe('rewrite disabled', () => {
    for (const value of [false, 'false', 'FALSE']) {
      it(`should disable rewriting with ${JSON.stringify(value)}, even with a valid base URL`, () => {
        const configuration = getRewriteConfiguration(value, 'http://example.org/');

        strictEqual(configuration.rewrite, false);
        strictEqual(configuration.datasetBaseUrl, null);
        strictEqual(
          configuration.replaceIri('https://trifid.test/resource'),
          'https://trifid.test/resource',
        );
      });
    }
  });

  describe('rewrite enabled', () => {
    for (const value of [true, 'true', 'True']) {
      it(`should enable rewriting with ${JSON.stringify(value)}`, () => {
        const configuration = getRewriteConfiguration(value, 'http://example.org/');

        strictEqual(configuration.rewrite, true);
        strictEqual(configuration.datasetBaseUrl, 'http://example.org/');
      });
    }

    it('should fail without a base URL', () => {
      throws(
        () => getRewriteConfiguration(true),
        /^Error: Rewriting is enabled but no datasetBaseUrl is configured\.$/,
      );
      throws(() => getRewriteConfiguration('true', ''), /no datasetBaseUrl is configured/);
    });

    it('should fail with an invalid base URL, and give the cause', () => {
      throws(
        () => getRewriteConfiguration(true, 'not a url'),
        (error: Error) => {
          strictEqual(
            error.message,
            "The current value you have for 'datasetBaseUrl' is 'not a url', which is not a valid URL.",
          );
          strictEqual(error.cause instanceof TypeError, true);
          return true;
        },
      );
    });
  });

  describe('auto mode', () => {
    for (const value of ['auto', undefined, null, 'something else']) {
      it(`should enable rewriting with ${JSON.stringify(value)} and a valid base URL`, () => {
        strictEqual(getRewriteConfiguration(value, 'http://example.org/').rewrite, true);
      });
    }

    it('should disable rewriting without a base URL', () => {
      const configuration = getRewriteConfiguration('auto');

      strictEqual(configuration.rewrite, false);
      strictEqual(configuration.datasetBaseUrl, null);
    });

    it('should disable rewriting with an invalid base URL, without failing', () => {
      const configuration = getRewriteConfiguration('auto', 'not a url');

      strictEqual(configuration.rewrite, false);
      strictEqual(configuration.datasetBaseUrl, null);
    });
  });

  describe('dataset base URL', () => {
    it('should drop the query string', () => {
      strictEqual(
        getRewriteConfiguration(true, 'http://example.org/data/?a=1&b=2').datasetBaseUrl,
        'http://example.org/data/',
      );
    });

    it('should drop the fragment', () => {
      strictEqual(
        getRewriteConfiguration(true, 'http://example.org/data/#fragment').datasetBaseUrl,
        'http://example.org/data/',
      );
    });

    it('should normalize the URL', () => {
      strictEqual(
        getRewriteConfiguration(true, 'HTTP://Example.org').datasetBaseUrl,
        'http://example.org/',
      );
    });
  });

  describe('iriOrigin', () => {
    it('should keep the origin only, without credentials, path and query string', () => {
      const { iriOrigin } = getRewriteConfiguration(false);

      strictEqual(
        iriOrigin('https://user:secret@trifid.test:8080/a/b?c=d'),
        'https://trifid.test:8080/',
      );
    });

    it('should keep the subpath', () => {
      const { iriOrigin } = getRewriteConfiguration(false, undefined, '/SUBPATH/');

      strictEqual(iriOrigin('https://trifid.test/SUBPATH/a/b'), 'https://trifid.test/SUBPATH/');
    });
  });

  describe('replaceIri', () => {
    it('should replace the origin of the instance with the dataset base URL', () => {
      const { replaceIri } = getRewriteConfiguration(true, 'http://example.org/');

      strictEqual(
        replaceIri('https://trifid.test/path/resource'),
        'http://example.org/path/resource',
      );
    });

    it('should replace the subpath too', () => {
      const { replaceIri } = getRewriteConfiguration(true, 'http://example.org/', '/SUBPATH/');

      strictEqual(
        replaceIri('https://trifid.test/SUBPATH/path/resource'),
        'http://example.org/path/resource',
      );
    });

    it('should replace the origin of an IRI with a fragment', () => {
      const { replaceIri } = getRewriteConfiguration(true, 'http://example.org/');

      strictEqual(
        replaceIri('https://trifid.test/resource#this'),
        'http://example.org/resource#this',
      );
    });

    it('should keep a dataset base URL with a path', () => {
      const { replaceIri } = getRewriteConfiguration(true, 'http://example.org/data/');

      strictEqual(replaceIri('https://trifid.test/resource'), 'http://example.org/data/resource');
    });

    it('should keep the `$` of a dataset base URL as they are', () => {
      const { replaceIri } = getRewriteConfiguration(true, "http://example.org/a$&b$'c$1/");

      strictEqual(
        replaceIri('https://trifid.test/resource'),
        "http://example.org/a$&b$'c$1/resource",
      );
    });
  });
});
