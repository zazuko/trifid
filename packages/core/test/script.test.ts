import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

import { serializeForScript } from '../index.ts';

const tricky = {
  text: `</script><script>alert(1)</script> & 'quoted' "double" \\ \u2028\u2029`,
  list: ['<!--', "a'+(pwned=1)+'b"],
  number: 1,
  nothing: null,
};

describe('serializeForScript', () => {
  it('should not contain any character that could end the script or a string', () => {
    const json = serializeForScript(tricky);
    for (const character of ['<', '>', '&', "'", '\u2028', '\u2029']) {
      strictEqual(json.includes(character), false, JSON.stringify(character));
    }
  });

  it('should give back the same value, as a JavaScript literal', () => {
    strictEqual(
      runInNewContext(`JSON.stringify(${serializeForScript(tricky)})`),
      JSON.stringify(tricky),
    );
  });

  it('should give back the same value with JSON.parse', () => {
    deepStrictEqual(JSON.parse(serializeForScript(tricky)), tricky);
  });

  it("should give back the same value inside JSON.parse('…') without running anything", () => {
    const context: Record<string, unknown> = {};
    const value = runInNewContext(
      `JSON.stringify(JSON.parse('${serializeForScript({ a: "'+(pwned=1)+'" })}'))`,
      context,
    );
    strictEqual(value, JSON.stringify({ a: "'+(pwned=1)+'" }));
    strictEqual(context.pwned, undefined);
  });

  it("should not give back a value with a double quote inside JSON.parse('…')", () => {
    throws(
      () => runInNewContext(`JSON.parse('${serializeForScript({ a: '"' })}')`),
      (error: Error) => error.name === 'SyntaxError',
    );
  });

  it('should serialize undefined as null', () => {
    strictEqual(serializeForScript(undefined), 'null');
  });
});
