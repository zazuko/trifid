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
 * Get the text of a JSON-LD value: the IRI of a node, the value of a typed or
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
 * Quote a CSV cell.
 *
 * @param text The text of the cell.
 * @returns The quoted cell, with its quotes escaped.
 */
const cell = (text: string): string => `"${text.replace(/"/g, '""')}"`;

/**
 * Get a row for each value of each key of a JSON-LD node.
 *
 * @param node The node.
 * @returns The cells of the rows: the key, and the text of the value.
 */
const nodeRows = (node: Record<string, unknown>): Array<[string, string]> => {
  const rows: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(node)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      rows.push([key, textOf(item)]);
    }
  }
  return rows;
};

/**
 * Convert a JSON-LD object to a CSV string.
 * Works for simple JSON-LD objects got from a DESCRIBE query.
 *
 * The description of a single subject has a `key` and a `value` column, with
 * a row for each value, including its `@id`. The description of several
 * subjects, whose JSON-LD has a top-level `@graph`, has a `subject` column
 * first, with the IRI (or the blank node) of the subject of each row.
 *
 * @param jsonLD JSON-LD object to convert to CSV
 * @returns CSV string
 */
const jsonLDToCSV = (jsonLD: Record<string, unknown>): string => {
  const graph = jsonLD['@graph'];
  const nodes = (Array.isArray(graph) ? graph : [jsonLD]).filter(
    (node): node is Record<string, unknown> => Boolean(node) && typeof node === 'object',
  );

  let rows: string[];
  const [firstNode] = nodes;
  if (nodes.length > 1) {
    rows = ['"subject","key","value"'];
    for (const node of nodes) {
      const subject = cell(textOf(node));
      for (const [key, value] of nodeRows(node)) {
        rows.push(`${subject},${cell(key)},${cell(value)}`);
      }
    }
  } else {
    rows = ['"key","value"'];
    for (const [key, value] of firstNode ? nodeRows(firstNode) : []) {
      rows.push(`${cell(key)},${cell(value)}`);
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
