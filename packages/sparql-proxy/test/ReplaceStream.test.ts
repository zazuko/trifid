import { PassThrough, Readable } from 'node:stream';
import { describe, it } from 'node:test';
import { equal } from 'node:assert';

import ReplaceStream from '../lib/ReplaceStream.ts';

/**
 * Send chunks through a replace stream, and collect the output.
 *
 * @param chunks The input chunks.
 * @param search The string to find.
 * @param replace The string to replace it with.
 * @returns The output, decoded as UTF-8.
 */
const run = async (chunks: Array<string | Buffer>, search: string, replace: string) => {
  const output: Buffer[] = [];
  for await (const chunk of Readable.from(chunks).pipe(new ReplaceStream(search, replace))) {
    output.push(Buffer.from(chunk));
  }
  return Buffer.concat(output).toString('utf8');
};

describe('ReplaceStream', () => {
  it('should replace a single occurrence of a string', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();
    const receivedData: string[] = [];

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      receivedData.push(data);
    });

    await new Promise<void>((resolve) => {
      output.on('end', () => {
        equal(receivedData.join(''), 'new string');
        resolve();
      });
      input.write('old string');
      input.end();
    });
  });

  it('should replace multiple occurrences of a string', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();
    const receivedData: string[] = [];

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      receivedData.push(data);
    });

    await new Promise<void>((resolve) => {
      output.on('end', () => {
        equal(receivedData.join(''), 'new string with new value');
        resolve();
      });
      input.write('old string with old value');
      input.end();
    });
  });

  it('should replace strings that span across chunks', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();
    const receivedData: string[] = [];

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      receivedData.push(data);
    });

    await new Promise<void>((resolve) => {
      output.on('end', () => {
        equal(receivedData.join(''), 'new and new');
        resolve();
      });
      input.write('ol');
      input.write('d and ol');
      input.write('d');
      input.end();
    });
  });

  it('should handle no occurrences of the string', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();

    const receivedData: string[] = [];

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      receivedData.push(data);
    });

    await new Promise<void>((resolve) => {
      output.on('end', () => {
        equal(receivedData.join(''), 'no match here');
        resolve();
      });
      input.write('no match here');
      input.end();
    });
  });

  it('should handle empty input', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      equal(data, '');
    });

    await new Promise<void>((resolve) => {
      output.on('end', resolve);
      input.end();
    });
  });

  it('should handle large input with multiple replacements', async () => {
    const replaceStream = new ReplaceStream('old', 'new');
    const input = new PassThrough();
    const output = new PassThrough();
    let result = '';

    const largeInput = 'old '.repeat(1000);
    const expectedOutput = 'new '.repeat(1000);

    input.pipe(replaceStream).pipe(output);
    output.setEncoding('utf8');
    output.on('data', (data) => {
      result += data;
    });

    await new Promise<void>((resolve) => {
      output.on('end', () => {
        equal(result, expectedOutput);
        resolve();
      });
      input.write(largeInput);
      input.end();
    });
  });

  it('should keep a multi-byte character that is split across chunks', async () => {
    const input = Buffer.from('http://a.example/x "Zürich" http://a.example/y');
    const cut = input.indexOf(Buffer.from('ü')) + 1;

    const result = await run(
      [input.subarray(0, cut), input.subarray(cut)],
      'http://a.example/',
      'https://b.example/',
    );

    equal(result, 'https://b.example/x "Zürich" https://b.example/y');
  });

  it('should only replace the exact string, even with regular expression characters', async () => {
    equal(await run(['a.b ', 'aXb'], 'a.b', 'Z'), 'Z aXb');
    equal(await run(['(x+)? ', 'xx'], '(x+)?', 'y'), 'y xx');
  });

  it('should replace a string that is split at the end of the input', async () => {
    equal(await run(['abc http://a.exam', 'ple/'], 'http://a.example/', 'B/'), 'abc B/');
  });

  it('should stream the data before the end of the input', { timeout: 2000 }, async () => {
    const search = 'http://a.example/';
    const text = 'a long text without the searched string';
    const input = new PassThrough();
    const replaceStream = new ReplaceStream(search, 'B/');
    input.pipe(replaceStream);

    const firstChunk = new Promise<string>((resolve) => {
      replaceStream.once('data', (chunk) => resolve(chunk.toString()));
    });
    input.write(text);

    // Everything except the last characters, which could start a match, is sent right away
    equal(await firstChunk, text.slice(0, text.length - (search.length - 1)));
    input.end();
  });
  it('should pass the text through when the searched string is empty', async () => {
    equal(await run(['some ', 'text', ''], '', 'X'), 'some text');
  });

  it('should replace the occurrences in string chunks, when they are not decoded', async () => {
    const output: string[] = [];
    const replaceStream = new ReplaceStream('http://a.example/', 'B/', { decodeStrings: false });
    for await (const chunk of Readable.from(['x http://a.exa', 'mple/ y']).pipe(replaceStream)) {
      output.push(chunk.toString());
    }
    equal(output.join(''), 'x B/ y');
  });
});
