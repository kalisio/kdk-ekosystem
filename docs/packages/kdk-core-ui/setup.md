---
title: setup
description: Set up the shared services, the time locales and the Vue I18n instance of a KDK application.
---

# setup

Sets up a KDK application, together with the libraries kdk-core-ui depends on:

1. the [common-core setup](https://kalisio.github.io/common-ekosystem/packages/common-core/setup.html) creates the event bus, the logger and the locales,
2. the [common-time setup](https://kalisio.github.io/common-ekosystem/packages/common-time/setup.html) makes dates follow the current locale,
3. the KDK and application bundles are registered, and the Vue I18n instance is created and linked to the locales through the setup of `@kalisio/quasar-core`.

The application calls this setup only, and does not call the setups of these libraries itself. In a browser app, install Quasar first: installing it afterward can override the language pack selected during initialization.

KDK includes English and French core messages as a static bundle. The KDK and application bundles are registered as resources of the locales under the `i18n` namespace, and their locale tags become selectable locales. For the same locale and key, application messages override KDK messages, and later application bundles override earlier ones. Nested message objects merge by key. Vue I18n resolves missing messages using the locale-specific dictionaries and fallback chain.

The locale and fallback locale of the instance come from the locales, and the translations and the Quasar language pack follow the locale changes together: after `await getLocales().setCurrent('fr')`, both are in French. A locale change that fails leaves the whole interface in the current language.

Choose the Quasar language packs of the application with `quasarLanguages`, usually with `import.meta.glob`, so that only these packs end up in its build. Each pack is loaded only when its locale is selected, and a locale uses the pack of its closest parent tag, so `de-AT` uses `de`. If no pack matches, Quasar keeps its currently installed language.

Pass the translations with the `i18n.bundles` option. Translations registered later under the `i18n` namespace are loaded at the next locale change.

## Signature

```js
const translations = await setup(options = {})
```

## Parameters

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `options` | `object` | no | `{}` | Setup options, grouped by object. |
| `options.logger` | `function` | no | — | Logger factory passed to the common-core setup. |
| `options.locales` | `object` | no | `{ default: locale.get(), fallback: 'en' }` | Locale options passed to the common-core setup. By default, the language of the browser with an English fallback. |
| `options.i18n` | `object` | no | `{}` | Internationalization options. |
| `options.i18n.bundles` | `Array<object>` | no | `[]` | Application bundles in ascending precedence order. A bundle maps locale tags to message objects or functions that return them. |
| `options.i18n.quasarLanguages` | `object` | no | `en-US` and `fr` | Loaders of the Quasar language packs of the application, keyed by locale tag or by file path as returned by `import.meta.glob`. It replaces the default packs. |

## Returns

| Type | Description |
|---|---|
| `Promise<I18n>` | Native Vue I18n plugin in Composition API mode. Use its `global` Composer or Vue I18n's `useI18n()` in components. |

## Throws

Rejects with `AssertionError` on a second call, as the locales already exist, and with the error of a translation, Quasar pack or Moment locale loading: stop app setup then. Rejects with a `TypeError` for a bundle that is not a plain object, and with an error for duplicate locale tags in a bundle. Development assertions reject non-plain options and the options of the former `i18n.create()` (`locale`, `fallback`, `bundles`, `quasarLanguages`), with a message saying where they now go.

## Examples

```js
import { createApp } from 'vue'
import { Quasar } from 'quasar'
import { setup } from '@kalisio/kdk-core-ui/setup'
import App from './App.vue'

const app = createApp(App)
app.use(Quasar)

const translations = await setup({
  logger: () => console,
  i18n: {
    bundles: [
      { en: { app: { title: 'Layer catalog' } } },
      {
        fr: () => import('./translations/fr.json').then(module => module.default),
        de: () => import('./translations/de.json').then(module => module.default)
      }
    ],
    quasarLanguages: import.meta.glob('/node_modules/quasar/lang/{en-US,fr,de}.js')
  }
})

app.use(translations)
app.mount('#app')
```

A translation loader returns the message object. When importing JSON, return the module's `default` export as above. The glob path is relative to the root of the application, which must depend on Quasar directly. Without Vite, list the loaders by locale tag instead: `{ de: () => import('quasar/lang/de.js') }`.

## Composer.tie

The global Composer provides `tie()` for values that can be translation keys or literal strings. It uses Vue I18n's fallback chain and supports interpolation. If no translation exists, it returns the original string verbatim. It also returns empty strings and non-string values unchanged. Calls to `tie()` suppress missing translation and fallback warnings.

For example, with the locale `fr`, the fallback `en`, and an English bundle containing `app.title` set to `'Layer catalog'` and `app.welcome` set to `'Welcome, {name}!'`, a component can use both Composer methods directly.

```js
import { useI18n } from 'vue-i18n'

const { t, tie } = useI18n({ useScope: 'global' })

t('CANCEL') // 'Annuler'
tie('CANCEL') // 'Annuler'
tie('app.title') // 'Layer catalog' (English fallback)
tie('app.welcome', { name: 'Sam' }) // 'Welcome, Sam!'
tie('Hello {name}', { name: 'Sam' }) // 'Hello {name}'
tie('Contact support@example.com') // 'Contact support@example.com'
```
