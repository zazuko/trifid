/**
 * Serialize quad streams to the formats that Trifid supports.
 */

import formats from '@rdfjs-elements/formats-pretty';

import type { EventEmitter } from 'node:events';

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
   * Process a value and add it to the rows array.
   *
   * @param key Key of the value.
   * @param value Value to process.
   */
  const processValue = (key: string, value: unknown) => {
    const escapedKey = key.replace(/"/g, '""');
    if (Array.isArray(value)) {
      // For each array item, check if it's an object with '@id', else use the item directly
      value.forEach((item) => {
        const itemValue =
          item && typeof item === 'object' && (item as Record<string, unknown>)['@id']
            ? (item as Record<string, unknown>)['@id']
            : item;
        rows.push(`"${escapedKey}","${String(itemValue).replace(/"/g, '""')}"`);
      });
    } else if (value && typeof value === 'object' && (value as Record<string, unknown>)['@id']) {
      // Handle object with '@id'
      rows.push(
        `"${escapedKey}","${String((value as Record<string, unknown>)['@id']).replace(/"/g, '""')}"`,
      );
    } else {
      // Handle other values (null/undefined will become empty strings)
      rows.push(`"${escapedKey}","${(value ? String(value) : '').replace(/"/g, '""')}"`);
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

  const isCsv = mimeType === 'text/csv';
  const serializerMimeType = isCsv ? 'application/ld+json' : mimeType;
  const formatted = formats.serializers.import(serializerMimeType, quadStream);
  let serialized = await serializeFormattedStream(formatted);
  // Pretty print JSON-LD
  if (serializerMimeType === 'application/ld+json') {
    serialized = JSON.stringify(JSON.parse(serialized), null, 2);
  }
  if (isCsv) {
    serialized = jsonLDToCSV(JSON.parse(serialized));
  }
  return serialized;
};
