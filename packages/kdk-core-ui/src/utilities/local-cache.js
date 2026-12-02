import { is } from '@kalisio/common-core/predicates'
import { getLogger } from '@kalisio/common-core/runtime'
import { createIndexedDBStorage } from './indexeddb-storage.js'

const logger = getLogger(['kdk-core-ui', 'local-cache'])

const DEFAULT_NAME = 'kdk-offline-cache'
// Headers describing the original transfer, they would contradict a partial response stored as a 200
const TRANSFER_HEADERS = ['content-range', 'content-length', 'content-encoding']

// Canonical form of a resource key, resolved as Cache Storage does: absolute URL without fragment.
// It also reduces a Request to its URL.
const canonicalKey = (key) => {
  const url = new URL(new Request(key).url)
  url.hash = ''
  return url.href
}
// A resource is identified by its cache and its canonical key, JSON makes the pair unambiguous
const referenceKey = (cacheName, key) => JSON.stringify([cacheName, key])
// Prefix shared by all reference keys of a cache, e.g. '["tiles",'
const cachePrefix = (cacheName) => JSON.stringify([cacheName]).slice(0, -1) + ','
// Cache.put() rejects 206, so a partial response is stored as a 200 holding only the requested range.
// The key must identify that range in its path or query, as Cache Storage ignores fragments.
const storableResponse = (response) => {
  const headers = new Headers(response.headers)
  TRANSFER_HEADERS.forEach((name) => headers.delete(name))
  return new Response(response.body, { status: 200, headers })
}

// Locks are shared across all tabs of the origin. set/unset hold their cache lock in shared mode
// and serialize on the resource, removeCache holds the cache lock exclusively.
// An IndexedDB transaction cannot span the fetch of a resource, hence the locks.
// An aborted signal stops waiting for the locks.
const lockCache = (name, cacheName, options, task) =>
  navigator.locks.request(JSON.stringify([name, cacheName]), options, task)
const lockResource = (name, cacheName, key, options, task) =>
  lockCache(name, cacheName, { ...options, mode: 'shared' }, () =>
    navigator.locks.request(JSON.stringify([name, cacheName, key]), options, task))

export const LocalCache = {
  initialize (name = DEFAULT_NAME) {
    // Both APIs are only available in secure contexts (HTTPS or localhost)
    if (!is.defined(globalThis.caches)) throw new Error('LocalCache requires the Cache Storage API (secure context)')
    if (!is.defined(globalThis.navigator?.locks)) throw new Error('LocalCache requires the Web Locks API (secure context)')
    this.name = name
    this.storage = createIndexedDBStorage()
    this.storage.initialize(name)
    // Reference counters live in their own database so that they never collide with items
    this.references = createIndexedDBStorage()
    this.references.initialize(`${name}-references`)
  },
  getStorage () {
    return this.storage
  },
  async getItem (key) {
    // Keep LocalForage behaviour: null for a missing key
    return this.storage.get(key, null)
  },
  async setItem (key, item) {
    try {
      await this.storage.set(key, item)
    } catch (error) {
      if (error.name !== 'DataCloneError') throw error
      // Values holding proxies (e.g. Vue reactive objects) cannot be structured-cloned, fall back to plain JSON data
      await this.storage.set(key, JSON.parse(JSON.stringify(item)))
    }
  },
  async removeItem (key) {
    await this.storage.remove(key)
  },
  async createCache (cacheName) {
    // caches.open() creates the cache if it does not exist yet
    return caches.open(cacheName)
  },
  async getCache (cacheName) {
    return caches.open(cacheName)
  },
  async removeCache (cacheName) {
    return lockCache(this.name, cacheName, { mode: 'exclusive' }, async () => {
      const prefix = cachePrefix(cacheName)
      const references = (await this.references.keys()).filter((reference) => reference.startsWith(prefix))
      // Counters first, cache last, as in unset()
      await Promise.all(references.map((reference) => this.references.remove(reference)))
      await caches.delete(cacheName)
    })
  },
  // True only if the resource is referenced and actually present in the cache
  async has (cacheName, key) {
    const url = canonicalKey(key)
    const count = await this.references.get(referenceKey(cacheName, url), 0)
    if (count <= 0) return false
    // Unlike caches.open(), this does not create a missing cache
    return !!(await caches.match(url, { cacheName }))
  },
  // Snapshot that may change right after, counters are only updated by set(), unset() and removeCache().
  // Keep LocalForage behaviour: null for a missing key
  async getCount (cacheName, key) {
    return this.references.get(referenceKey(cacheName, canonicalKey(key)), null)
  },
  // Returns true if the resource is cached once the call completes. The request comes from the request()
  // operator so that the caller keeps control over it
  async set (cacheName, key, request, fetchOptions = {}) {
    const url = canonicalKey(key)
    // Aborting either the request or the fetch options signal stops waiting for the locks
    const signal = is.defined(fetchOptions.signal) ? AbortSignal.any([request.signal, fetchOptions.signal]) : request.signal
    return lockResource(this.name, cacheName, url, { signal }, async () => {
      const reference = referenceKey(cacheName, url)
      const count = await this.references.get(reference, 0)
      if (count > 0) {
        if (await caches.match(url, { cacheName })) {
          await this.references.update(reference, (count) => count + 1)
          return true
        }
        // The resource vanished (cache deleted outside of LocalCache): its references went with it,
        // drop the stale counter right away so that a failed download leaves no trace
        logger.warn('Resource {url} missing from cache {cacheName}, resetting its counter', { url, cacheName })
        await this.references.remove(reference)
      }
      let response = await request.fetch(fetchOptions)
      // Do not cache error responses (opaque responses from no-cors requests cannot be inspected)
      if (!response.ok && response.type !== 'opaque') {
        logger.warn('Unable to cache {url}: HTTP {status}', { url: request.url, status: response.status })
        return false
      }
      // A 206 only answers a Range header set by the caller, in the request options or the fetch options
      if (response.status === 206) response = storableResponse(response)
      const cache = await this.getCache(cacheName)
      // Resource first, counter last: a counter always implies a cached resource
      await cache.put(url, response)
      await this.references.set(reference, 1)
      return true
    })
  },
  async unset (cacheName, key) {
    const url = canonicalKey(key)
    return lockResource(this.name, cacheName, url, {}, async () => {
      const reference = referenceKey(cacheName, url)
      const count = await this.references.get(reference, 0)
      if (count <= 0) return
      if (count > 1) {
        await this.references.update(reference, (count) => count - 1)
        return
      }
      // Counter first, resource last: an interruption leaves an orphan resource
      // that the next set() overwrites, never a counter pointing to a missing resource
      await this.references.remove(reference)
      // caches.open() would recreate a cache deleted outside of LocalCache
      if (await caches.has(cacheName)) {
        const cache = await this.getCache(cacheName)
        await cache.delete(url)
      }
    })
  }
}
