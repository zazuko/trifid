import i18n from 'i18n';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

const I18n = i18n.I18n;

const defaults: i18n.ConfigurationOptions = {
  queryParameter: 'lang',
  directory: 'locales',
  indent: '  ',
  extension: '.json',
  objectNotation: true,
  // Do not write to the locale files while the instance runs
  updateFiles: false,
  syncFiles: false,
  logDebugFn: (_msg) => {},
  logWarnFn: (_msg) => {},
  logErrorFn: (_msg) => {},
};

/**
 * The configuration fields that are options of the i18n package.
 *
 * The globals are merged into the configuration of every plugin: the other
 * fields, such as `endpoints` or `languages`, are not options of the package.
 */
const i18nOptions = new Set([
  'api',
  'autoReload',
  'cookie',
  'defaultLocale',
  'directory',
  'directoryPermissions',
  'extension',
  'fallbacks',
  'header',
  'indent',
  'locales',
  'logDebugFn',
  'logErrorFn',
  'logWarnFn',
  'missingKeyFn',
  'mustacheConfig',
  'objectNotation',
  'parser',
  'prefix',
  'preserveLegacyCase',
  'queryParameter',
  'register',
  'retryInDefaultLocale',
  'staticCatalog',
  'syncFiles',
  'updateFiles',
]);

/**
 * Get the default language of `globals.languages`, as Trifid core does:
 * `default`, or else the first supported language.
 *
 * @param languages The `languages` configuration, from `globals.languages`.
 * @returns The default language, or `undefined` if it is not configured.
 */
const getDefaultLanguage = (languages: unknown): string | undefined => {
  if (typeof languages !== 'object' || languages === null) {
    return undefined;
  }
  const { default: configuredDefault, supported } = languages as {
    default?: unknown;
    supported?: unknown;
  };
  const language = configuredDefault ?? (Array.isArray(supported) ? supported[0] : undefined);
  return typeof language === 'string' && language !== '' ? language : undefined;
};

/**
 * The options that Handlebars gives to a helper, with the data of the render.
 */
interface HelperOptions {
  data?: { root?: { session?: { currentLanguage?: unknown } } };
}

const factory: TrifidPlugin = async (trifid) => {
  const { config, registerTemplateHelper, server } = trifid;

  // Force user to define the `directory` parameter
  if (!config.directory || typeof config.directory !== 'string') {
    throw new Error("The 'directory' configuration field should be a non-empty string.");
  }

  // The languages of the instance are selected by Trifid core, with
  // `globals.languages`: its default language is the default locale too
  const defaultLanguage = getDefaultLanguage(config.languages);
  const i18nConfig = Object.fromEntries(
    Object.entries(config).filter(([key]) => i18nOptions.has(key)),
  );

  const i18nInstance = new I18n({
    ...defaults,
    ...(defaultLanguage ? { defaultLocale: defaultLanguage } : {}),
    ...i18nConfig,
  } as i18n.ConfigurationOptions);
  const defaultLocale = i18nInstance.getLocale();

  /**
   * Translate a phrase.
   *
   * The locale is always given: the i18n instance is shared by all the
   * requests, so that its current locale could be the one of another request.
   *
   * @param phrase The phrase to translate.
   * @param locale The locale.
   * @returns The translation.
   */
  const translate = (phrase: string, locale: string): string => i18nInstance.__({ phrase, locale });

  // The helpers of the template engine are shared by all the requests: the
  // language is read from the session that the page is rendered with
  registerTemplateHelper('i18n', (value: string, options?: HelperOptions) => {
    const currentLanguage = options?.data?.root?.session?.currentLanguage;
    return translate(
      value,
      typeof currentLanguage === 'string' && currentLanguage !== ''
        ? currentLanguage
        : defaultLocale,
    );
  });

  /**
   * Hook to store the translation function in the session.
   *
   * @param request Request.
   * @param _reply Reply.
   * @param done Done function.
   */
  const onRequestHookHandler = (
    request: FastifyRequest,
    _reply: FastifyReply,
    done: (err?: Error) => void,
  ) => {
    const session = request.session;
    const currentLanguage = (session.get('currentLanguage') ||
      session.get('defaultLanguage') ||
      defaultLocale) as string;
    session.set('t', (phrase: string) => translate(phrase, currentLanguage));

    done();
  };
  server.addHook('onRequest', onRequestHookHandler);
};

export default factory;
