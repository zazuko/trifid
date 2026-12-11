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
 * (`&`) or end a single-quoted string (`'`) are escaped, and the result stays
 * valid JSON.
 *
 * Use it as a JavaScript value, not inside a string literal: in the older
 * `JSON.parse('{{{ options }}}')` form, nothing can end the string, but the
 * string literal reads the escapes of the JSON (`\"`, `\n`, `\\`) first, so
 * that a value with a double quote, a line break or a backslash fails to
 * parse, or gives another value.
 *
 * @param value The value to serialize.
 * @returns The JSON text, without any of the escaped characters.
 */
export const serializeForScript = (value: unknown): string =>
  (JSON.stringify(value) ?? 'null').replace(
    /[<>&'\u2028\u2029]/g,
    (character) => scriptEscapes[character] ?? character,
  );
