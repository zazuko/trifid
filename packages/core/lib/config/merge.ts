import cloneDeep from 'lodash/cloneDeep.js';
import mergeWith from 'lodash/mergeWith.js';

/**
 * Merge configuration objects: a later object overrides an earlier one.
 *
 * Objects are merged deeply, key by key, so that a configuration only sets the
 * values it changes. Arrays are values as a whole: a later array replaces an
 * earlier one, instead of being merged with it item by item.
 *
 * @param sources The objects to merge, from the lowest to the highest priority.
 * @returns A new object, which shares nothing with the sources.
 */
export const mergeConfig = <T extends object>(...sources: Array<T | undefined>): T =>
  mergeWith({}, ...sources.map((source) => source ?? {}), (_target: unknown, source: unknown) =>
    Array.isArray(source) ? cloneDeep(source) : undefined,
  ) as T;
