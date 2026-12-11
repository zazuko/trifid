/**
 * Stream the triples of a description as N-Triples, without loading them in
 * memory first: the response is sent while the endpoint still returns quads.
 */

import { Readable } from 'node:stream';

import toNT from '@rdfjs/to-ntriples';

import type { Quad } from '@rdfjs/types';

/**
 * The largest number of characters to gather before sending them, so that
 * large descriptions are not sent one triple at a time.
 */
const CHUNK_SIZE = 16 * 1024;

/**
 * Serialize quads as N-Triples, as a stream.
 *
 * N-Triples has no graphs: the triples of all the graphs are written without
 * their graph names, so that a description read as N-Quads stays valid.
 *
 * The lines are gathered while the quads are already parsed, and sent as soon
 * as the parser has to wait for the endpoint: a slow endpoint does not hold
 * back the triples that already arrived.
 *
 * The stream is given once the first chunk is ready, or the quads are done:
 * until then, nothing is sent, and a failure of the endpoint, such as a
 * response that cannot be read, rejects the returned promise, so that it can
 * still be answered with an error status. A later failure can only cut the
 * response short.
 *
 * Destroying the returned stream, for example when the client goes away,
 * destroys the quads and the source they are parsed from.
 *
 * @param quads The quads to serialize.
 * @param source The stream the quads are parsed from, destroyed with the output.
 * @returns The N-Triples, as a stream of strings.
 */
export const streamNTriples = async (
  quads: AsyncIterable<Quad> & { readableLength?: number },
  source?: NodeJS.ReadableStream,
): Promise<Readable> => {
  // Stop reading from the endpoint once the output is done or destroyed
  const dispose = () => {
    (quads as Partial<Readable>).destroy?.();
    (source as Partial<Readable> | undefined)?.destroy?.();
  };

  /**
   * Read the quads, and gather their lines in chunks.
   *
   * @yields The chunks of N-Triples.
   */
  async function* serialize() {
    let chunk = '';
    for await (const quad of quads) {
      chunk += `${toNT(quad.subject)} ${toNT(quad.predicate)} ${toNT(quad.object)} .\n`;
      // Without a buffer length to read, every line is sent
      if (chunk.length >= CHUNK_SIZE || !quads.readableLength) {
        yield chunk;
        chunk = '';
      }
    }
    if (chunk) {
      yield chunk;
    }
  }

  // `Readable.from` would wait for the generator to yield again before it
  // finishes destroying the output: while it waits for the next quad, the
  // quads have to be destroyed first to stop it
  const chunks = serialize();
  let first: IteratorResult<string> | undefined;
  try {
    first = await chunks.next();
  } catch (error) {
    dispose();
    throw error;
  }

  const output = new Readable({
    read() {
      if (first) {
        const { done, value } = first;
        first = undefined;
        this.push(done ? null : value);
        return;
      }
      chunks.next().then(
        ({ done, value }) => this.push(done ? null : value),
        (error: Error) => this.destroy(error),
      );
    },
    destroy(error, callback) {
      dispose();
      callback(error);
    },
  });
  return output;
};
