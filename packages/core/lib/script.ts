/**
 * The characters escaped by `serializeForScript`, with their JSON escape.
 */
const scriptEscapes: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  "'": '\\u0027',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/**
 * Serialize a value as JSON that can be put as is in an inline `<script>`, as
 * a JavaScript value (`const options = {{{ options }}};`).
 *
 * The characters that could end the script (`<`, `>`), start an HTML entity
 * (`&`) or end a single-quoted string (`'`) are escaped. The result stays
 * valid JSON: in the older `JSON.parse('{{{ options }}}')` form, it cannot
 * inject a script either, but values with a `"`, a `\` or a line break are
 * not read correctly there.
 *
 * @param value The value to serialize.
 * @returns The JSON text, without any of the escaped characters.
 */
export const serializeForScript = (value: unknown): string =>
  (JSON.stringify(value) ?? 'null').replace(
    /[<>&'\u2028\u2029]/g,
    (character) => scriptEscapes[character] ?? character,
  );
