import { StringDecoder } from 'node:string_decoder';
import { Transform } from 'node:stream';
import type { TransformCallback, TransformOptions } from 'node:stream';

/**
 * Replace all the occurrences of a string in a text stream.
 *
 * - The input is decoded as UTF-8 across chunks, so that a character split
 *   between two chunks is not corrupted.
 * - The searched string is matched exactly (it is not a regular expression).
 * - Only the last characters of a chunk, which could be the start of an
 *   occurrence, are held back: the rest is sent right away.
 */
class ReplaceStream extends Transform {
  readonly searchStr: string;
  readonly replaceStr: string;
  private readonly decoder = new StringDecoder('utf8');
  /** Text that was received but not sent yet, because it could start an occurrence. */
  private pending = '';

  constructor(searchStr: string, replaceStr: string, options: TransformOptions = {}) {
    super(options);
    this.searchStr = searchStr;
    this.replaceStr = replaceStr;
  }

  _transform(chunk: Buffer | string, _encoding: BufferEncoding, callback: TransformCallback) {
    const text = typeof chunk === 'string' ? chunk : this.decoder.write(chunk);
    this.process(text, false);
    callback();
  }

  _flush(callback: TransformCallback) {
    this.process(this.decoder.end(), true);
    callback();
  }

  /**
   * Replace the occurrences in the pending text, and send what is safe to send.
   *
   * @param text The new text.
   * @param isLast Whether this is the end of the input.
   */
  private process(text: string, isLast: boolean) {
    const data = this.pending + text;
    if (!this.searchStr) {
      this.pending = '';
      this.pushText(data);
      return;
    }

    // Replace all the complete occurrences
    let output = '';
    let position = 0;
    let index = data.indexOf(this.searchStr, position);
    while (index !== -1) {
      output += data.slice(position, index) + this.replaceStr;
      position = index + this.searchStr.length;
      index = data.indexOf(this.searchStr, position);
    }

    // Keep the end of the text, which could be the start of an occurrence
    const rest = data.slice(position);
    const kept = isLast ? 0 : Math.min(rest.length, this.searchStr.length - 1);
    this.pending = rest.slice(rest.length - kept);
    this.pushText(output + rest.slice(0, rest.length - kept));
  }

  private pushText(text: string) {
    if (text) {
      this.push(text);
    }
  }
}

export default ReplaceStream;
