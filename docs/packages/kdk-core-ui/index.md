---
title: kdk-core-ui
description: Kalisio Development Kit Core UI Package
---

# kdk-core-ui

_Kalisio Development Kit Core UI Package_

## Overview

The package provides browser [storage](./storage.md) and [internationalization](#internationalization).

## Installation

Install with your preferred package manager:

::: code-group

```bash [pnpm]
pnpm add @kalisio/kdk-core-ui
```

```bash [npm]
npm install @kalisio/kdk-core-ui
```

```bash [yarn]
yarn add @kalisio/kdk-core-ui
```

:::

## Internationalization

### `i18n.create(options)`

Call `i18n.create()` once at startup, before any other package creates locales. It initializes the shared common-core `Locales` instance and returns a promise for a native Vue I18n plugin in Composition API mode. Use its `global` Composer or Vue I18n's `useI18n()` in components.

| Option | Default | Description |
| --- | --- | --- |
| `locale` | `locale.get()` from common-core | Initial locale. Locale tags are canonicalized, so `fr-ca` becomes `fr-CA`. |
| `fallback` | `'en'` | Fallback locale used by common-core and Vue I18n. |
| `bundles` | `[]` | Application bundles in ascending precedence order. A bundle maps locale tags to message objects or functions that return them. |
| `bus` | `undefined` | Optional common-core `EventBus` passed to `Locales`. |
| `quasarLanguages` | `{}` | Application Quasar language loaders keyed by canonical locale tags. Loaders extend or override the built-in entries. |

KDK includes English and French core messages as a static bundle. Application bundles can supply message objects or asynchronous loaders. For the same locale and key, application messages override KDK messages, and later application bundles override earlier ones. Nested message objects merge by key. Vue I18n resolves missing messages using the locale-specific dictionaries and fallback chain.

In a browser app, you must install Quasar before calling `i18n.create()`. Installing Quasar afterward can override the language pack selected during initialization. Pack selection uses common-core's `locale.candidates()` to try the current locale and its variants, then the fallback locale and its variants. The built-in loaders map `en` and `en-US` to US English and `fr` to French. The first matching loader supplies the pack. If no loader matches, Quasar keeps its currently installed language.

```js
import { createApp } from 'vue'
import { Quasar } from 'quasar'
import { i18n } from '@kalisio/kdk-core-ui/i18n'
import App from './App.vue'

const app = createApp(App)
app.use(Quasar)

const translations = await i18n.create({
  locale: 'fr-CA',
  fallback: 'en',
  bundles: [
    { en: { app: { title: 'Layer catalog' } } },
    {
      fr: () => import('./translations/fr.json').then(module => module.default),
      'fr-CA': () => import('./translations/fr-CA.json').then(module => module.default)
    }
  ]
})

app.use(translations)
app.mount('#app')
```

A translation loader returns the message object. When importing JSON, return the module's `default` export as above. A Quasar loader returns a module whose `default` export is the language pack. For example, add German after installing Quasar.

```js
app.use(await i18n.create({
  locale: 'de',
  quasarLanguages: {
    de: () => import('quasar/lang/de.js')
  }
}))
```

Initialization loads the translation contributions for the initial locale, its variants and the fallback chain. A translation or Quasar pack loading failure rejects `create`. Loading starts after the shared locale manager has been created. If loading fails, stop app setup. Calling `i18n.create()` again in the same runtime rejects with `AssertionError`.

Other packages must wait for `i18n.create()` to resolve before registering locale resources with the shared `Locales` instance. Runtime language switching is intentionally unsupported for now. Initialization selects the Quasar language pack once.

### `Composer.tie(value, params?)`

The global Composer provides `tie()` for values that can be translation keys or literal strings. It uses Vue I18n's fallback chain and supports interpolation. If no translation exists, it returns the original string verbatim. It also returns empty strings and non-string values unchanged. Calls to `tie()` suppress missing translation and fallback warnings.

For example, with `locale: 'fr'`, `fallback: 'en'`, and an English bundle containing `app.title` set to `'Layer catalog'` and `app.welcome` set to `'Welcome, {name}!'`, a component can use both Composer methods directly.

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

### `i18n.registerBundle(composer, bundle)`

After initialization, pass the target Vue I18n Composer, typically the plugin's `global` Composer. The function returns a promise that resolves after all contributions in the new bundle have loaded and been merged into the Composer. It also registers the bundle and its locale tags in the shared `Locales` instance. New messages take precedence for the same locale and key. If a loader rejects, the Composer and shared `Locales` keep their previous messages and resources.

For example, build a translation bundle from a layer catalog whose entries have an `id` and a `titles` map keyed by locale.

```js
const entries = await loadLayerCatalog()
const byLocale = new Map()

for (const { id, titles } of entries) {
  for (const [code, title] of Object.entries(titles)) {
    if (!byLocale.has(code)) byLocale.set(code, [])
    byLocale.get(code).push([id, title])
  }
}

const bundle = Object.fromEntries(Array.from(byLocale, ([code, titles]) => [
  code, { layers: Object.fromEntries(titles) }
]))
await i18n.registerBundle(translations.global, bundle)
const label = translations.global.t('layers.roads')
```

A subsequent registration loads the new bundle only, including any contributions for locales outside the initial fallback chain. Bundle caching is outside the current API.
