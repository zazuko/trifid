import { ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { isSafeIri } from '../index.ts';

describe('isSafeIri', () => {
  it('should accept usual absolute IRIs', () => {
    ok(isSafeIri('http://example.org/'));
    ok(isSafeIri("http://example.org/person/o'brien?a=1&b=(2)#section"));
    ok(isSafeIri('http://example.org/caf%C3%A9'));
    ok(isSafeIri('http://example.org/café'));
    ok(isSafeIri('urn:example:org'));
    ok(isSafeIri('mailto:someone@example.org'));
  });

  it('should reject the characters that could change a query', () => {
    for (const character of [
      '<',
      '>',
      '"',
      '{',
      '}',
      '|',
      '^',
      '`',
      '\\',
      ' ',
      '\n',
      '\t',
      '\0',
      '\u001f',
    ]) {
      strictEqual(isSafeIri(`http://example.org/a${character}b`), false, JSON.stringify(character));
    }
  });

  it('should reject a value that would end the IRI and add to the query', () => {
    strictEqual(isSafeIri('http://x> . } UNION { ?dataset ?p ?o . #'), false);
  });

  it('should reject relative IRIs and empty values', () => {
    strictEqual(isSafeIri(''), false);
    strictEqual(isSafeIri('my-org'), false);
    strictEqual(isSafeIri('/my-org'), false);
    strictEqual(isSafeIri('//example.org/my-org'), false);
  });
});
