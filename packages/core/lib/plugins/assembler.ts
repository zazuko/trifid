import type { TrifidConfig } from '../../types/index.ts';
import defaultPlugins from './default.ts';
import load from './loader.ts';
import sort from './sort.ts';
import standardize from './standardize.ts';
import type { LoadedPlugin, StandardizedPlugin } from './standardize.ts';

const assembler = async (
  config: TrifidConfig,
  additionalPlugins: Record<string, LoadedPlugin> = {},
): Promise<Array<[string, StandardizedPlugin]>> => {
  const loadedPlugins = await load(config);

  const plugins: Record<string, LoadedPlugin> = {
    ...defaultPlugins,
    ...additionalPlugins,
    ...loadedPlugins,
  };

  // A plugin configured as `null` is disabled, even a built-in one
  for (const [name, plugin] of Object.entries(config.plugins ?? {})) {
    if (plugin === null) {
      delete plugins[name];
    }
  }

  return sort(
    Object.entries(plugins).map(([name, plugin]): [string, StandardizedPlugin] => {
      return [name, standardize(plugin)];
    }),
  );
};

export default assembler;
