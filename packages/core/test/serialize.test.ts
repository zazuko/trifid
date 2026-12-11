import { Readable } from 'node:stream';
import { describe, it } from 'node:test';
import { deepStrictEqual, ok, strictEqual } from 'node:assert';

import formats from '@rdfjs-elements/formats-pretty';

import {
  serializeFormattedStream,
  serializeQuadStream,
  supportedTypes,
} from '../lib/sparql/serialize.ts';
import { assertRejection } from '../lib/testing/index.ts';

import type { Quad, Stream } from '@rdfjs/types';

/**
 * A small description of one resource, in N-Triples.
 */
const description = [
  '<http://example.org/s> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://example.org/Thing> .',
  '<http://example.org/s> <http://example.org/name> "Name" .',
  '<http://example.org/s> <http://example.org/p> "a \\"quoted\\" value" .',
  '<http://example.org/s> <http://example.org/p> <http://example.org/o> .',
  '',
].join('\n');

/**
 * Parse N-Triples into a quad stream.
 *
 * @param ntriples The N-Triples to parse.
 * @returns The quad stream.
 */
const toQuadStream = (ntriples: string): Stream<Quad> => {
  const stream = formats.parsers.import('application/n-triples', Readable.from([ntriples]));
  if (stream === null) {
    throw new Error('No N-Triples parser');
  }
  return stream as unknown as Stream<Quad>;
};

/**
 * Serialize N-Triples into the given media type.
 *
 * @param ntriples The N-Triples to serialize.
 * @param mimeType The media type to serialize to.
 * @returns The serialized string.
 */
const serialize = (ntriples: string, mimeType: string): Promise<string> =>
  serializeQuadStream(toQuadStream(ntriples), mimeType);

/**
 * Parse a serialization back, and describe its triples, to compare them.
 *
 * @param serialized The serialized triples.
 * @param mimeType Their media type.
 * @returns A sorted description of each triple.
 */
const triplesOf = async (serialized: string, mimeType: string): Promise<string[]> => {
  const quads = formats.parsers.import(mimeType, Readable.from([serialized]));
  if (quads === null) {
    throw new Error(`No parser for ${mimeType}`);
  }
  const triples: string[] = [];
  for await (const quad of quads as unknown as AsyncIterable<Quad>) {
    triples.push(
      [quad.subject, quad.predicate, quad.object]
        .map((term) => `${term.termType}:${term.value}`)
        .join(' '),
    );
  }
  return triples.sort();
};

describe('serializeFormattedStream', () => {
  it('should concatenate the chunks of the stream', async () => {
    strictEqual(
      await serializeFormattedStream(Readable.from(['first ', 'second'])),
      'first second',
    );
  });

  it('should give an empty string for an empty stream', async () => {
    strictEqual(await serializeFormattedStream(Readable.from([])), '');
  });

  it('should reject a missing stream', async () => {
    await assertRejection(serializeFormattedStream(null), 'No quad stream available');
  });
});

describe('serializeQuadStream', () => {
  it('should reject a missing stream', async () => {
    await assertRejection(serializeQuadStream(null, 'text/turtle'), 'No quad stream available');
  });

  it('should reject a media type without a serializer', async () => {
    await assertRejection(serialize(description, 'text/html'), 'No quad stream available');
  });

  it('should keep every triple in every supported RDF media type', async () => {
    const expected = await triplesOf(description, 'application/n-triples');
    strictEqual(expected.length, 4);

    // CSV cannot be read back: its output is checked below
    for (const mimeType of supportedTypes.filter((type) => type !== 'text/csv')) {
      const serialized = await serialize(description, mimeType);
      deepStrictEqual(await triplesOf(serialized, mimeType), expected, mimeType);
    }
  });

  it('should reject malformed data in every supported media type', async () => {
    for (const mimeType of supportedTypes) {
      await assertRejection(serialize('<http://example.org/s> garbage', mimeType));
    }
  });

  it('should reject a quad stream that fails midway in every supported media type', async () => {
    const [quad] = await (async () => {
      const quads: Quad[] = [];
      for await (const quad of toQuadStream(description) as unknown as AsyncIterable<Quad>) {
        quads.push(quad);
      }
      return quads;
    })();

    for (const mimeType of supportedTypes) {
      // The stream gives a quad, then fails, as a response that is aborted
      let sent = false;
      const quadStream = new Readable({
        objectMode: true,
        read() {
          if (sent) {
            this.destroy(new Error('The response was aborted'));
            return;
          }
          sent = true;
          this.push(quad);
        },
      });

      await assertRejection(
        serializeQuadStream(quadStream as unknown as Stream<Quad>, mimeType),
        'The response was aborted',
      );
    }
  });

  it('should keep every triple in N-Triples', async () => {
    const serialized = await serialize(description, 'application/n-triples');

    deepStrictEqual(
      serialized.split('\n').filter(Boolean).sort(),
      description.split('\n').filter(Boolean).sort(),
    );
  });

  it('should group the triples of a subject in Turtle', async () => {
    const serialized = await serialize(description, 'text/turtle');

    strictEqual(serialized.match(/<http:\/\/example\.org\/s>/g)?.length, 1, serialized);
    ok(serialized.includes('a <http://example.org/Thing>'), serialized);
  });

  it('should pretty-print JSON-LD', async () => {
    const serialized = await serialize(description, 'application/ld+json');

    strictEqual(serialized, JSON.stringify(JSON.parse(serialized), null, 2));
    deepStrictEqual(JSON.parse(serialized), {
      '@id': 'http://example.org/s',
      '@type': 'http://example.org/Thing',
      'http://example.org/name': 'Name',
      'http://example.org/p': ['a "quoted" value', { '@id': 'http://example.org/o' }],
    });
  });

  it('should give an empty JSON-LD object for an empty stream', async () => {
    strictEqual(await serialize('', 'application/ld+json'), '{}');
  });

  describe('CSV', () => {
    it('should give one escaped key/value row per value', async () => {
      const serialized = await serialize(description, 'text/csv');

      strictEqual(
        serialized,
        [
          '"key","value"',
          '"@id","http://example.org/s"',
          '"@type","http://example.org/Thing"',
          '"http://example.org/name","Name"',
          '"http://example.org/p","a ""quoted"" value"',
          '"http://example.org/p","http://example.org/o"',
          '',
        ].join('\n'),
      );
    });

    it('should give the IRI of an object value', async () => {
      const serialized = await serialize(
        '<http://example.org/s> <http://example.org/p> <http://example.org/o> .\n',
        'text/csv',
      );

      strictEqual(
        serialized,
        '"key","value"\n"@id","http://example.org/s"\n"http://example.org/p","http://example.org/o"\n',
      );
    });

    it('should only give the header for an empty stream', async () => {
      strictEqual(await serialize('', 'text/csv'), '"key","value"\n');
    });

    it('should give the values of each subject of a description with several subjects', async () => {
      const serialized = await serialize(
        [
          '<http://example.org/s> <http://example.org/p> "x" .',
          '<http://example.org/s> <http://example.org/q> <http://example.org/t> .',
          '<http://example.org/t> <http://example.org/p> "y" .',
          '<http://example.org/t> <http://example.org/p> "z" .',
          '',
        ].join('\n'),
        'text/csv',
      );

      strictEqual(
        serialized,
        [
          '"subject","key","value"',
          '"http://example.org/s","@id","http://example.org/s"',
          '"http://example.org/s","http://example.org/p","x"',
          '"http://example.org/s","http://example.org/q","http://example.org/t"',
          '"http://example.org/t","@id","http://example.org/t"',
          '"http://example.org/t","http://example.org/p","y"',
          '"http://example.org/t","http://example.org/p","z"',
          '',
        ].join('\n'),
      );
    });

    it('should give the value of typed and language-tagged literals', async () => {
      const serialized = await serialize(
        [
          '<http://example.org/s> <http://example.org/label> "chat"@fr .',
          '<http://example.org/s> <http://example.org/count> "3"^^<http://www.w3.org/2001/XMLSchema#integer> .',
          '',
        ].join('\n'),
        'text/csv',
      );

      strictEqual(
        serialized,
        '"key","value"\n"@id","http://example.org/s"\n"http://example.org/count","3"\n"http://example.org/label","chat"\n',
      );
    });
  });
});
