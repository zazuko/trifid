import fastifyStatic from '@fastify/static';

import { joinSubpath } from '../lib/subpath.ts';

import type { TrifidPlugin } from '../types/index.ts';

const supportedDotfiles = ['allow', 'deny', 'ignore'] as const;
type Dotfiles = (typeof supportedDotfiles)[number];

const factory: TrifidPlugin = async (trifid) => {
  const { config, paths, subpath } = trifid;
  const { directory, dotfiles = 'ignore' } = config;
  if (typeof directory !== 'string' || !directory) {
    throw new Error("configuration is missing 'directory' field");
  }
  if (!supportedDotfiles.includes(dotfiles as Dotfiles)) {
    throw new Error(
      `'dotfiles' must be one of ${supportedDotfiles.map((v) => `'${v}'`).join(', ')}`,
    );
  }

  const staticConfiguration = {
    root: directory,
    decorateReply: false,
    // Files and directories starting with a dot (`.env`, `.git`, `.well-known`)
    // are not served, unless the configuration explicitly allows them.
    dotfiles: dotfiles as Dotfiles,
  };
  if (!paths || (Array.isArray(paths) && paths.length === 0)) {
    // Register static file serving for the root path
    trifid.server.register(fastifyStatic, {
      ...staticConfiguration,
      prefix: subpath,
    });
  } else {
    // Register static file serving for each configured path
    paths.forEach((path) => {
      trifid.server.register(fastifyStatic, {
        ...staticConfiguration,
        prefix: joinSubpath(subpath, path),
      });
    });
  }

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        // Serve static files after other routes
        order: 1200,
      };
    },
  };
};

export default factory;
