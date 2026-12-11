# trifid-plugin-i18n

A Trifid plugin to add i18n support to Trifid.

## Usage

Install this Trifid plugin using:

```sh
npm install trifid-plugin-i18n
```

The plugin needs to be added to the Trifid config under the `plugins` property.
It must run after the `locals` plugin of Trifid core (order `11`), which selects the language of the request.
The default order (`100`) works; with an order lower than `11`, the plugin would always use `en`.
The config for the [i18n](https://www.npmjs.com/package/i18n) package can be set using the `config` property.
The `directory` configuration field is required, and should point to the directory where your i18n JSON files are stored.
See the [i18n list of configuration options](https://www.npmjs.com/package/i18n#list-of-all-configuration-options) for more details.

Example of configuration:

```yaml
plugins:
  # […] your other plugins
  i18n:
    module: "trifid-plugin-i18n"
    config:
      directory: file:locales
      locales:
        - en
        - de
      # …other configuration fields
```

The plugin uses the following defaults for the i18n package:

- `extension`: `.json`
- `indent`: two spaces
- `objectNotation`: `true`, so that a key like `nav.home` reads the `home` field of the `nav` object
- `logDebugFn`, `logWarnFn`, `logErrorFn`: functions that do nothing, so that the i18n package does not log anything

## Language selection

The language of each request is selected by Trifid core, not by the i18n package: the `lang` query parameter, then the `i18n` cookie, then the `Accept-Language` header of the browser, and then the default language.
The languages that can be selected are configured once for the whole instance, with `globals.languages`; see [Language selection](https://github.com/zazuko/trifid#language-selection) in the Trifid documentation.

```yaml
globals:
  languages:
    default: en
    supported:
      - en
      - de
```

The plugin translates into the selected language, from its file in `directory`.
`locales` only lists the files that the i18n package loads when it starts; it does not change which languages can be selected.

`defaultLocale` is the default language of `globals.languages` unless it is set: the i18n package uses it when there is no file for the selected language, and for its own fallbacks, such as `retryInDefaultLocale`.

The options of the i18n package that detect the locale from the request (`queryParameter`, `cookie`, `header`) have no effect.

## Using the translations

The translations are read from one JSON file per locale in the `directory` folder, for example `locales/de.json`:

```json
{
  "nav": {
    "home": "Startseite"
  }
}
```

In Handlebars templates, use the `i18n` helper:

```hbs
<a href="/">{{i18n "nav.home"}}</a>
```

In plugins, the translation function is stored as `t` in the session of the request:

```js
const t = request.session.get('t');
const label = t('nav.home');
```

If a key has no translation, the key itself is returned.
A default text can be given after a `:`, for example `{{i18n "nav.home:Home"}}` returns `Home` if `nav.home` has no translation.
Note that by default the i18n package also writes missing keys to the JSON files; set `updateFiles: false` to prevent this.
