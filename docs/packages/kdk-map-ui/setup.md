---
title: setup
description: Set up a KDK map application, with kdk-core-ui and the geospatial catalogs.
---

# setup

Sets up a KDK map application, together with the libraries kdk-map-ui depends on:

1. the [kdk-core-ui setup](../kdk-core-ui/setup.md) sets up the shared services, the time locales and the Vue I18n instance,
2. the [common-geospatial setup](https://kalisio.github.io/common-ekosystem/packages/common-geospatial/setup.html) registers the catalogs of cardinal directions and validation messages.

A map application calls this setup only, instead of the kdk-core-ui one.

## Signature

```js
const translations = await setup(options = {})
```

## Parameters

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `options` | `object` | no | `{}` | Setup options, grouped by object. Every option but `geospatial` is passed to the [kdk-core-ui setup](../kdk-core-ui/setup.md#parameters). |
| `options.geospatial` | `object` | no | — | Options of the [common-geospatial setup](https://kalisio.github.io/common-ekosystem/packages/common-geospatial/setup.html), such as additional catalogs in `messages`. |

## Returns

| Type | Description |
|---|---|
| `Promise<I18n>` | Vue I18n plugin returned by the kdk-core-ui setup. |

## Throws

Rejects with the errors of the kdk-core-ui setup, in which case the geospatial catalogs are not registered. Development assertions reject non-plain options and a `geospatial` option that is not a plain object.

## Examples

```js
import { createApp } from 'vue'
import { Quasar } from 'quasar'
import { setup } from '@kalisio/kdk-map-ui/setup'
import App from './App.vue'

const app = createApp(App)
app.use(Quasar)

app.use(await setup({
  logger: () => console,
  i18n: {
    bundles: [{ fr: () => import('./translations/fr.json').then(module => module.default) }],
    quasarLanguages: import.meta.glob('/node_modules/quasar/lang/{en-US,fr}.js')
  }
}))
app.mount('#app')
```
