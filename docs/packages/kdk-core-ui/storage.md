---
title: Storage
description: Browser storage and offline resource caching in kdk-core-ui
---

# Storage

The storage domain contains browser-backed key-value stores and an offline resource cache. Import them from `@kalisio/kdk-core-ui` and initialize each store before using it.

## Web Storage

`LocalStorage` wraps the browser's persistent `localStorage`. `SessionStorage` wraps `sessionStorage`, which is scoped to the page session. Both use a prefix to namespace keys and serialize values as JSON.

```js
import { LocalStorage, SessionStorage } from '@kalisio/kdk-core-ui'

LocalStorage.initialize('map-app')
LocalStorage.set('preferences', { units: 'metric' })
const preferences = LocalStorage.get('preferences', {})

SessionStorage.initialize('map-app')
SessionStorage.set('active-layer', 'roads')
```

Both expose synchronous `set`, `get`, `has`, `update`, `remove`, and `keys` methods. `keys()` returns an array of keys in the configured namespace with the storage prefix removed.

## IndexedDB

`IndexedDBStorage` is the shared instance. Use `createIndexedDBStorage()` to create a separate instance and initialize it with its own database name. The `set`, `get`, `has`, `update`, `remove`, and `keys` methods are asynchronous. `await storage.keys()` returns an array of keys in that instance's database. An update reads and writes the value in one IndexedDB transaction. Values are stored with the browser's structured clone instead of JSON, so dates, maps, and blobs keep their type.

```js
import { IndexedDBStorage } from '@kalisio/kdk-core-ui'

IndexedDBStorage.initialize('map-app')
await IndexedDBStorage.set('last-sync', new Date())
const lastSync = await IndexedDBStorage.get('last-sync', null)
```

## Offline cache

`LocalCache` uses IndexedDB for items and reference counts, and Cache Storage for fetched responses. It requires Cache Storage and Web Locks in a secure context such as HTTPS or localhost. Resource entries are reference-counted so multiple callers can share a cached response.

Use `await LocalCache.getStorage().keys()` to list the keys saved with `setItem()`.

```js
import { LocalCache } from '@kalisio/kdk-core-ui'

LocalCache.initialize('map-offline')
await LocalCache.setItem('saved-layers', ['roads'])
const savedLayers = await LocalCache.getItem('saved-layers')
```
