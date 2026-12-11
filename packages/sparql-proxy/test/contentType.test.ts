import { describe, it } from 'node:test';
import { equal } from 'node:assert';

import { getProxyContentType } from '../lib/contentType.ts';

describe('getProxyContentType', () => {
  it('should keep the types of SPARQL results, RDF and plain text', () => {
    for (const type of [
      'application/sparql-results+json',
      'application/sparql-results+xml',
      'application/json',
      'text/csv',
      'text/tab-separated-values',
      'application/ld+json',
      'application/n-quads',
      'application/n-triples',
      'application/rdf+xml',
      'application/trig',
      'text/n3',
      'text/turtle',
      'text/plain',
    ]) {
      equal(getProxyContentType(type), type);
    }
  });

  it('should keep the charset, and drop the other parameters', () => {
    equal(getProxyContentType('Text/Turtle ; charset=UTF-8'), 'text/turtle; charset=UTF-8');
    equal(
      getProxyContentType('text/csv; header=present; charset="utf-8"'),
      'text/csv; charset="utf-8"',
    );
    equal(getProxyContentType('application/ld+json; profile="x"'), 'application/ld+json');
  });

  it('should turn any other type into plain text', () => {
    equal(getProxyContentType('text/html; charset=utf-8'), 'text/plain; charset=utf-8');
    equal(getProxyContentType('application/xhtml+xml'), 'text/plain');
    equal(getProxyContentType('image/svg+xml'), 'text/plain');
    equal(getProxyContentType('application/javascript'), 'text/plain');
    equal(getProxyContentType('text/html; charset=<script>'), 'text/plain');
    equal(getProxyContentType(''), 'text/plain');
    equal(getProxyContentType(null), 'text/plain');
    equal(getProxyContentType(undefined), 'text/plain');
  });
});
