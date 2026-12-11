import { strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { safeLink } from '../lib/safeUrl.ts';

describe('safeLink', () => {
  it('should keep the IRIs with an http, https or mailto scheme, as they are', () => {
    for (const iri of [
      'http://example.org/amy',
      'https://example.org/amy?a=1#b',
      'HTTPS://example.org/amy',
      'mailto:amy@example.org',
      'http://example.org',
    ]) {
      strictEqual(safeLink(iri), iri, iri);
    }
  });

  it('should not give a link for the other schemes, whatever their case', () => {
    for (const iri of [
      'javascript:alert(document.domain)',
      'JavaScript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'javascript:http://example.org/',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'urn:isbn:0451450523',
      'ftp://example.org/',
    ]) {
      strictEqual(safeLink(iri), undefined, iri);
    }
  });

  it('should read the scheme as a browser does, around spaces and control characters', () => {
    // A browser ignores them around the URL, and removes tabs and new lines inside it
    for (const iri of [
      ' javascript:alert(1)',
      '\tjavascript:alert(1)',
      '\u0000javascript:alert(1)',
      '\u001Fjavascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'java\rscript:alert(1)',
    ]) {
      strictEqual(safeLink(iri), undefined, JSON.stringify(iri));
    }
  });

  it('should not give a link for values that are not absolute URLs', () => {
    for (const iri of [undefined, '', 'amy', '/amy', '//example.org/amy', 'http://[::1']) {
      strictEqual(safeLink(iri), undefined, JSON.stringify(iri));
    }
  });
});
