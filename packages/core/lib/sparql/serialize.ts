/**
 * Serialize quad streams to the formats that Trifid supports.
 */

import formats from '@rdfjs-elements/formats-pretty';

import type { EventEmitter } from 'node:events';
import type { Readable } from 'node:stream';

import type { Quad, Stream } from '@rdfjs/types';

/**
 * Supported types for the serialization.
 */
export const supportedTypes = [
  'application/ld+json',
  'application/n-triples',
  'application/rdf+xml',
  'text/turtle',
  'application/trig',
  'text/csv',
];

/**
 * Convert a JSON-LD object to a CSV string.
 * Works for simple JSON-LD objects got from a DESCRIBE query.
 *
 * @param jsonLD JSON-LD object to convert to CSV
 * @returns CSV string
 */
const jsonLDToCSV = (jsonLD: Record<string, unknown>): string => {
  const rows = ['"key","value"'];

  /**
   * Get the text of a value: the IRI of a node, the value of a typed or
   * language-tagged literal, or the value itself.
   *
   * @param value The value.
   * @returns Its text, empty for a missing value.
   */
  const textOf = (value: unknown): string => {
    if (value && typeof value === 'object') {
      const object = value as Record<string, unknown>;
      return String(object['@id'] ?? object['@value'] ?? '');
    }
    return String(value ?? '');
  };

  /**
   * Add a row for each value of a key.
   *
   * @param key The key.
   * @param value Its value, or array of values.
   */
  const processValue = (key: string, value: unknown) => {
    const escapedKey = key.replace(/"/g, '""');
    for (const item of Array.isArray(value) ? value : [value]) {
      rows.push(`"${escapedKey}","${textOf(item).replace(/"/g, '""')}"`);
    }
  };

  // Process each entry of the JSON-LD object
  for (const key in jsonLD) {
    if (Object.prototype.hasOwnProperty.call(jsonLD, key)) {
      processValue(key, jsonLD[key]);
    }
  }

  // Add an empty row to make sure the CSV is ending with a blank line
  rows.push('');

  return rows.join('\n');
};

/**
 * Serialize a formatted stream to a string.
 *
 * @param quadStream The formatted stream to serialize.
 * @returns The serialized string.
 */
export const serializeFormattedStream = async (
  quadStream: Stream<Quad> | EventEmitter | null,
): Promise<string> => {
  if (quadStream === null) {
    throw new Error('No quad stream available');
  }

  let serialized = '';
  // @ts-ignore -- the underlying stream is async-iterable at runtime
  for await (const chunk of quadStream) {
    serialized += chunk;
  }
  return serialized;
};

/**
 * Serialize a quad stream to a string.
 *
 * @param quadStream The quad stream to serialize.
 * @param mimeType The mime type to serialize to.
 * @param _options Options (reserved for further use).
 * @returns The serialized string.
 */
export const serializeQuadStream = async (
  quadStream: Stream<Quad> | null,
  mimeType: string,
  _options: Record<string, unknown> = {},
): Promise<string> => {
  if (quadStream === null) {
    throw new Error('No quad stream available');
  }

  // Some serializers do not listen for the errors of the quads they read: an
  // error of the quad stream, such as malformed data or an aborted response,
  // would be left without a listener and crash the process. It rejects the
  // serialization instead, and stops the serializer.
  let formatted: ReturnType<typeof formats.serializers.import> = null;
  const failure = new Promise<never>((_resolve, reject) => {
    (quadStream as unknown as EventEmitter).on('error', (error: Error) => {
      (formatted as Partial<Readable> | null)?.destroy?.();
      reject(error);
    });
  });
  // An error that comes once the serialization is done is not waited for: it
  // must not be reported as an unhandled rejection
  failure.catch(() => {});

  const isCsv = mimeType === 'text/csv';
  const serializerMimeType = isCsv ? 'application/ld+json' : mimeType;
  formatted = formats.serializers.import(serializerMimeType, quadStream);
  let serialized = await Promise.race([serializeFormattedStream(formatted), failure]);
  // Pretty print JSON-LD
  if (serializerMimeType === 'application/ld+json') {
    serialized = JSON.stringify(JSON.parse(serialized), null, 2);
  }
  if (isCsv) {
    serialized = jsonLDToCSV(JSON.parse(serialized));
  }
  return serialized;
};
