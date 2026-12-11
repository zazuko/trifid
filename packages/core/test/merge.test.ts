import { describe, it } from 'node:test';
import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert';

import { mergeConfig } from '../lib/config/merge.ts';

describe('mergeConfig', () => {
  it('should merge the objects deeply, a later value overriding an earlier one', () => {
    deepStrictEqual(
      mergeConfig<Record<string, unknown>>(
        { endpoints: { default: { url: '/query', user: 'a' } }, title: 'first' },
        { endpoints: { default: { url: '/other' }, second: { url: '/second' } } },
      ),
      {
        endpoints: { default: { url: '/other', user: 'a' }, second: { url: '/second' } },
        title: 'first',
      },
    );
  });

  it('should replace an array as a whole', () => {
    deepStrictEqual(
      mergeConfig<Record<string, unknown>>(
        { languages: { default: 'en', supported: ['en', 'fr', 'de', 'it'] } },
        { languages: { supported: ['de', 'en'] } },
      ),
      { languages: { default: 'en', supported: ['de', 'en'] } },
    );
  });

  it('should keep an array that a later object does not set', () => {
    deepStrictEqual(
      mergeConfig<Record<string, unknown>>({ supported: ['en', 'fr'] }, { other: true }),
      { supported: ['en', 'fr'], other: true },
    );
  });

  it('should share nothing with the sources', () => {
    const source = { list: [{ name: 'a' }], object: { value: 1 } };
    const merged = mergeConfig<Partial<typeof source>>({ list: [] }, source) as typeof source;

    deepStrictEqual(merged, source);
    notStrictEqual(merged.list, source.list);
    notStrictEqual(merged.list[0], source.list[0]);
    notStrictEqual(merged.object, source.object);
  });

  it('should ignore the missing sources', () => {
    deepStrictEqual(mergeConfig(undefined, { value: 1 }, undefined), { value: 1 });
    strictEqual(Object.keys(mergeConfig()).length, 0);
  });
});
