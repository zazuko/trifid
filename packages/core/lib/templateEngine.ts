import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';

import { mergeConfig } from './config/merge.ts';

import type {
  ConfigRecord,
  RegisterTemplateHelper,
  RenderFunction,
  TemplateEngineInstance,
} from '../types/index.ts';

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * Resolved template engine options (after merging the defaults with the
 * user-provided options).
 */
interface TemplateOptions {
  files: Record<string, string>;
  partials: Record<string, string>;
  title: string;
  scripts: string[];
  styles: string[];
  body: string;
  disableHeader: boolean;
  disableFooter: boolean;
  [key: string]: unknown;
}

const defaultConfig = {
  files: {
    main: `${currentDir}/../views/layouts/main.hbs`,
    header: `${currentDir}/../views/partials/header.hbs`,
    footer: `${currentDir}/../views/partials/footer.hbs`,
  },
  partials: {},
  title: 'Trifid',
  scripts: [],
  styles: [],
  body: '',
  disableHeader: false,
  disableFooter: false,
};

/**
 * Add the URLs of a page to the URLs of every page, once each.
 *
 * @param base The URLs of every page.
 * @param added The URLs of the page: a list, a single URL, or nothing.
 * @returns The URLs of the page, in order.
 */
const concatUrls = (base: unknown[], added: unknown): unknown[] => {
  const pageUrls = Array.isArray(added) ? added : added ? [added] : [];
  return [...new Set([...base, ...pageUrls])];
};

/**
 * Create a new template engine instance.
 *
 * @param defaultOptions Default optioons for the template engine.
 * @param locals Trifid locals.
 * @param subpath Subpath the instance is served under.
 * @returns Template engine instance.
 */
const templateEngine = async (
  defaultOptions: ConfigRecord,
  locals: Map<string, unknown>,
  subpath: string = '/',
): Promise<TemplateEngineInstance> => {
  // Each instance has its own Handlebars environment, so that the helpers and
  // partials of an instance do not leak into the other ones
  const handlebars = Handlebars.create();

  const registerHelper: RegisterTemplateHelper = (name, fn) => {
    handlebars.registerHelper(name, fn);
  };

  // A regular function, so that `this` is the current context of the template
  registerHelper(
    'ifEquals',
    function (this: unknown, arg1: unknown, arg2: unknown, options: Handlebars.HelperOptions) {
      return arg1 === arg2 ? options.fn(this) : options.inverse(this);
    },
  );

  // Read the values of a JSON string, such as the `jsonld` variable of the entity renderer.
  // A missing or empty value gives nothing, so that `{{#with}}` renders its `{{else}}` block;
  // invalid JSON is an error, rather than an empty object that would hide it.
  registerHelper('parseJson', (value: unknown) => {
    if (typeof value !== 'string' || value === '') {
      return undefined;
    }
    try {
      return JSON.parse(value);
    } catch (error) {
      throw new Error(`parseJson: the value is not valid JSON (${(error as Error).message})`, {
        cause: error,
      });
    }
  });

  const templateOptions = mergeConfig<ConfigRecord>(
    defaultConfig,
    defaultOptions,
  ) as TemplateOptions;

  const resolvedTemplates = new Map<string, Handlebars.TemplateDelegate>();

  const resolveTemplate = async (path: string): Promise<Handlebars.TemplateDelegate> => {
    const cached = resolvedTemplates.get(path);
    if (cached) {
      return cached;
    }
    const template = await fs.readFile(path);
    const compiled = handlebars.compile(`${template}`);
    resolvedTemplates.set(path, compiled);
    return compiled;
  };

  if (!templateOptions?.files) {
    throw new Error('no files defined');
  }

  if (!templateOptions?.files?.main) {
    throw new Error("no 'main' template was defined");
  }

  // Register all partials before the first render, and fail at startup if one cannot be loaded
  await Promise.all(
    Object.entries(templateOptions.partials).map(async ([partialName, partialPath]) => {
      handlebars.registerPartial(partialName, await resolveTemplate(partialPath));
    }),
  );

  const templates = Object.fromEntries(
    await Promise.all(
      Object.entries(templateOptions.files).map(
        async (t): Promise<[string, Handlebars.TemplateDelegate]> => [
          t[0],
          await resolveTemplate(t[1]),
        ],
      ),
    ),
  );
  const templatesWithoutMain = Object.fromEntries(
    Object.entries(templates).filter((t) => t[0] !== 'main'),
  );
  const mainTemplate = templates.main;
  if (!mainTemplate) {
    throw new Error("no 'main' template was defined");
  }

  const render: RenderFunction = async (request, templatePath, context, options = {}) => {
    const session = request ? Object.fromEntries(request.session.entries()) : {};
    const template = await resolveTemplate(templatePath);
    const localsObject = Object.fromEntries(locals.entries());
    // Merged into new objects: the values of the session and of the locals are
    // shared between the requests, and must not be changed
    const mergedSession = mergeConfig<ConfigRecord>(
      session,
      context.session as ConfigRecord | undefined,
    );
    const mergedLocals = mergeConfig<ConfigRecord>(
      localsObject,
      context.locals as ConfigRecord | undefined,
    );
    const mergedContext = mergeConfig<ConfigRecord>({ subpath }, context);
    mergedContext.locals = mergedLocals;
    mergedContext.session = mergedSession;
    const body = template(mergedContext);

    const renderedOptions = mergeConfig<ConfigRecord>(
      { subpath },
      mergedContext,
      templateOptions,
      options,
    );
    // The styles and scripts of the page are added after the ones of every page
    renderedOptions.styles = concatUrls(templateOptions.styles, options.styles);
    renderedOptions.scripts = concatUrls(templateOptions.scripts, options.scripts);
    const renderedPartials = Object.fromEntries(
      Object.entries(templatesWithoutMain).map((t) => [t[0], t[1](renderedOptions)]),
    );

    return mainTemplate({
      ...renderedOptions,
      ...renderedPartials,
      body,
    });
  };

  return { render, registerHelper };
};

export default templateEngine;
