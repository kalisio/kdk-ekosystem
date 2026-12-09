// @vitest-environment node

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { LocalCache } from '../../src/storage/local-cache.js'

const TILE_URL = 'https://example.org/tiles/1.png'
const FILE_URL = 'https://example.org/data/file.pmtiles'

// Keep the cache isolated per test and clone responses like Cache Storage does.
const createCacheStorage = () => {
  const caches = new Map()
  return {
    async open (name) {
      if (!caches.has(name)) {
        const entries = new Map()
        caches.set(name, {
          async put (url, response) {
            if (response.status === 206 || response.headers.get('vary') === '*') {
              throw new TypeError('Response cannot be stored')
            }
            entries.set(url, response.clone())
          },
          async match (url) { return entries.get(url)?.clone() },
          async delete (url) { return entries.delete(url) }
        })
      }
      return caches.get(name)
    },
    async match (url, { cacheName }) { return caches.get(cacheName)?.match(url) },
    async has (name) { return caches.has(name) },
    async delete (name) { return caches.delete(name) }
  }
}

// Fake request() operator, fetch() resolves with what respond() returns, possibly a pending promise
const createFakeRequest = (url, respond = () => new Response('content')) => {
  const controller = new AbortController()
  return {
    url,
    signal: controller.signal,
    get aborted () {
      return controller.signal.aborted
    },
    abort: (reason) => controller.abort(reason),
    fetch: vi.fn(async (options) => respond(options))
  }
}
// Fake partial response for a byte range of a 100 bytes resource
const createRangeResponse = (start, end) => new Response(`bytes ${start}-${end}`, {
  status: 206,
  headers: {
    'Content-Range': `bytes ${start}-${end}/100`,
    'Content-Length': '999',
    'Content-Encoding': 'gzip',
    'Content-Type': 'application/octet-stream'
  }
})

describe('LocalCache', () => {
  const cacheName = 'tiles'

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('caches', createCacheStorage())
    LocalCache.initialize()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('initialization', () => {
    it('requires Cache Storage', () => {
      vi.stubGlobal('caches', undefined)
      expect(() => LocalCache.initialize()).toThrow('LocalCache requires the Cache Storage API')
    })
    it('requires Web Locks', () => {
      vi.stubGlobal('navigator', {})
      expect(() => LocalCache.initialize()).toThrow('LocalCache requires the Web Locks API')
    })
  })

  describe('items', () => {
    it('returns null for a missing item', async () => {
      expect(await LocalCache.getItem('missing')).toBeNull()
    })
    it('stores and removes an item', async () => {
      await LocalCache.setItem('item', { name: 'tile' })
      expect(await LocalCache.getItem('item')).toEqual({ name: 'tile' })
      await LocalCache.removeItem('item')
      expect(await LocalCache.getItem('item')).toBeNull()
    })
    it('keeps structured-cloneable types', async () => {
      await LocalCache.setItem('item', { date: new Date(0) })
      expect((await LocalCache.getItem('item')).date).toBeInstanceOf(Date)
    })
    it('propagates storage errors other than DataCloneError', async () => {
      const error = new DOMException('Storage is full', 'QuotaExceededError')
      const set = vi.spyOn(LocalCache.getStorage(), 'set').mockRejectedValue(error)
      await expect(LocalCache.setItem('item', { value: 1 })).rejects.toBe(error)
      expect(set).toHaveBeenCalledTimes(1)
    })
    it('stores proxied items as plain JSON data', async () => {
      await LocalCache.setItem('item', new Proxy({ value: 1 }, {}))
      expect(await LocalCache.getItem('item')).toEqual({ value: 1 })
    })
  })
  describe('resources', () => {
    it('caches a resource and counts its references', async () => {
      const request = createFakeRequest(TILE_URL)
      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(true)
      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(true)
      expect(request.fetch).toHaveBeenCalledTimes(1)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(2)
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(true)
    })
    it('identifies a resource by its canonical key', async () => {
      await LocalCache.set(cacheName, 'https://EXAMPLE.org:443/data/../tiles/1.png', createFakeRequest(TILE_URL))
      await LocalCache.set(cacheName, `${TILE_URL}#fragment`, createFakeRequest(TILE_URL))
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(2)
    })
    it('accepts Request objects as resource keys', async () => {
      await LocalCache.set(cacheName, new Request(`${TILE_URL}#first`), createFakeRequest(TILE_URL))
      await LocalCache.set(cacheName, `${TILE_URL}#second`, createFakeRequest(TILE_URL))
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(2)
    })
    it('counts references per cache', async () => {
      const otherCacheName = `${cacheName}-other`
      await LocalCache.set(cacheName, TILE_URL, createFakeRequest(TILE_URL))
      await LocalCache.set(otherCacheName, TILE_URL, createFakeRequest(TILE_URL))
      expect(await LocalCache.has(otherCacheName, TILE_URL)).toBe(true)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
      expect(await LocalCache.getCount(otherCacheName, TILE_URL)).toBe(1)
    })
    it('does not report an unreferenced cache entry as present', async () => {
      const cache = await LocalCache.createCache(cacheName)
      await cache.put(TILE_URL, new Response('orphan'))
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(false)
    })
    it('removes a resource with its last reference', async () => {
      const request = createFakeRequest(TILE_URL)
      await LocalCache.set(cacheName, TILE_URL, request)
      await LocalCache.set(cacheName, TILE_URL, request)
      await LocalCache.unset(cacheName, TILE_URL)
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(true)
      await LocalCache.unset(cacheName, TILE_URL)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await caches.match(TILE_URL, { cacheName })).toBeUndefined()
    })
    it('does not recreate a cache deleted externally on unset()', async () => {
      await LocalCache.set(cacheName, TILE_URL, createFakeRequest(TILE_URL))
      await caches.delete(cacheName)
      await LocalCache.unset(cacheName, TILE_URL)
      expect(await caches.has(cacheName)).toBe(false)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
    })
    it('ignores unset() when the resource is not referenced', async () => {
      await LocalCache.unset(cacheName, TILE_URL)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await caches.has(cacheName)).toBe(false)
    })
    it('does not cache an error response', async () => {
      const request = createFakeRequest(TILE_URL, () => new Response('missing', { status: 404 }))
      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(false)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await caches.match(TILE_URL, { cacheName })).toBeUndefined()
    })
    it('accepts opaque responses even though their status cannot be inspected', async () => {
      const response = Response.error()
      vi.spyOn(response, 'type', 'get').mockReturnValue('opaque')
      const request = createFakeRequest(TILE_URL, () => response)

      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(true)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(true)
    })
    it('forwards fetch options to the request operator', async () => {
      const request = createFakeRequest(FILE_URL)
      const options = { headers: { Range: 'bytes=0-99' } }
      expect(await LocalCache.set(cacheName, `${FILE_URL}?range=0-99`, request, options)).toBe(true)
      expect(request.fetch).toHaveBeenCalledExactlyOnceWith(options)
    })
    it('does not create a reference when Cache.put() rejects the response', async () => {
      const request = createFakeRequest(TILE_URL, () => new Response('content', { headers: { Vary: '*' } }))
      await expect(LocalCache.set(cacheName, TILE_URL, request)).rejects.toThrow()
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(false)
    })
    it('downloads a resource once for concurrent set() calls', async () => {
      const download = Promise.withResolvers()
      const request = createFakeRequest(TILE_URL, () => download.promise)
      const first = LocalCache.set(cacheName, TILE_URL, request)
      const second = LocalCache.set(cacheName, TILE_URL, request)
      // The second call must wait for the first download instead of starting its own
      try {
        await vi.waitFor(() => expect(request.fetch).toHaveBeenCalledTimes(1))
      } finally {
        download.resolve(new Response('content'))
        await Promise.allSettled([first, second])
      }
      expect(await Promise.all([first, second])).toEqual([true, true])
      expect(request.fetch).toHaveBeenCalledTimes(1)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(2)
    })
    it('downloads different resources concurrently in the same cache', async () => {
      const firstDownload = Promise.withResolvers()
      const secondDownload = Promise.withResolvers()
      const firstRequest = createFakeRequest(TILE_URL, () => firstDownload.promise)
      const secondRequest = createFakeRequest(FILE_URL, () => secondDownload.promise)
      const first = LocalCache.set(cacheName, TILE_URL, firstRequest)
      const second = LocalCache.set(cacheName, FILE_URL, secondRequest)
      try {
        // Both fetches must start before either download is resolved
        await vi.waitFor(() => {
          expect(firstRequest.fetch).toHaveBeenCalledTimes(1)
          expect(secondRequest.fetch).toHaveBeenCalledTimes(1)
        })
      } finally {
        firstDownload.resolve(new Response('tile'))
        secondDownload.resolve(new Response('file'))
        await Promise.allSettled([first, second])
      }
      expect(await Promise.all([first, second])).toEqual([true, true])
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
      expect(await LocalCache.getCount(cacheName, FILE_URL)).toBe(1)
    })
    it('releases references correctly for concurrent unset() calls', async () => {
      const request = createFakeRequest(TILE_URL)
      await Promise.all(Array.from({ length: 3 }, () => LocalCache.set(cacheName, TILE_URL, request)))
      await Promise.all([LocalCache.unset(cacheName, TILE_URL), LocalCache.unset(cacheName, TILE_URL)])
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
      await Promise.all([LocalCache.unset(cacheName, TILE_URL), LocalCache.unset(cacheName, TILE_URL)])
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await caches.match(TILE_URL, { cacheName })).toBeUndefined()
    })
    it('removes a cache only once pending downloads are done', async () => {
      const download = Promise.withResolvers()
      const request = createFakeRequest(TILE_URL, () => download.promise)
      const caching = LocalCache.set(cacheName, TILE_URL, request)
      await vi.waitFor(() => expect(request.fetch).toHaveBeenCalled())
      const removal = LocalCache.removeCache(cacheName)
      try {
        // Removal is pending while the shared lock is held by the download
        await vi.waitFor(async () => {
          const { pending } = await navigator.locks.query()
          expect(pending.some(lock => lock.name === JSON.stringify([LocalCache.name, cacheName]) && lock.mode === 'exclusive')).toBe(true)
        })
      } finally {
        download.resolve(new Response('content'))
        await Promise.allSettled([caching, removal])
      }
      expect(await caching).toBe(true)
      await removal
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await caches.has(cacheName)).toBe(false)
    })
    it('removes only the targeted cache and its references', async () => {
      const otherCacheName = `${cacheName}-other`
      await LocalCache.set(cacheName, TILE_URL, createFakeRequest(TILE_URL))
      await LocalCache.set(cacheName, FILE_URL, createFakeRequest(FILE_URL))
      await LocalCache.set(otherCacheName, TILE_URL, createFakeRequest(TILE_URL))
      await LocalCache.removeCache(cacheName)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await LocalCache.getCount(cacheName, FILE_URL)).toBeNull()
      expect(await caches.has(cacheName)).toBe(false)
      expect(await LocalCache.getCount(otherCacheName, TILE_URL)).toBe(1)
      expect(await LocalCache.has(otherCacheName, TILE_URL)).toBe(true)
    })
    it('drops a stale counter when the resource vanished and the download fails', async () => {
      await LocalCache.set(cacheName, TILE_URL, createFakeRequest(TILE_URL))
      await caches.delete(cacheName)
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(false)
      const request = createFakeRequest(TILE_URL, () => new Response('error', { status: 500 }))
      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(false)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
    })
    it('downloads a vanished resource again from a single reference', async () => {
      const request = createFakeRequest(TILE_URL)
      await LocalCache.set(cacheName, TILE_URL, request)
      await LocalCache.set(cacheName, TILE_URL, request)
      await caches.delete(cacheName)
      expect(await LocalCache.set(cacheName, TILE_URL, request)).toBe(true)
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(true)
    })
    it('leaves the cache untouched when aborted while waiting for a lock', async () => {
      const download = Promise.withResolvers()
      const pending = createFakeRequest(TILE_URL, () => download.promise)
      const caching = LocalCache.set(cacheName, TILE_URL, pending)
      await vi.waitFor(() => expect(pending.fetch).toHaveBeenCalled())
      const request = createFakeRequest(TILE_URL)
      const waiting = LocalCache.set(cacheName, TILE_URL, request)
      try {
        request.abort()
        await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
      } finally {
        download.resolve(new Response('content'))
        await Promise.allSettled([caching, waiting])
      }
      expect(request.fetch).not.toHaveBeenCalled()
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
    })
    it('stops waiting for a lock when the fetch options signal is aborted', async () => {
      const download = Promise.withResolvers()
      const pending = createFakeRequest(TILE_URL, () => download.promise)
      const caching = LocalCache.set(cacheName, TILE_URL, pending)
      await vi.waitFor(() => expect(pending.fetch).toHaveBeenCalled())
      const controller = new AbortController()
      const request = createFakeRequest(TILE_URL)
      const waiting = LocalCache.set(cacheName, TILE_URL, request, { signal: controller.signal })
      try {
        controller.abort()
        await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
      } finally {
        download.resolve(new Response('content'))
        await Promise.allSettled([caching, waiting])
      }
      expect(request.fetch).not.toHaveBeenCalled()
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBe(1)
    })
    it('does not add a reference when an in-flight download is aborted', async () => {
      const download = Promise.withResolvers()
      const request = createFakeRequest(TILE_URL, () => download.promise)
      request.signal.addEventListener('abort', () => download.reject(request.signal.reason), { once: true })
      const caching = LocalCache.set(cacheName, TILE_URL, request)
      const rejection = expect(caching).rejects.toMatchObject({ name: 'AbortError' })
      try {
        await vi.waitFor(() => expect(request.fetch).toHaveBeenCalled())
      } finally {
        request.abort()
      }
      await rejection
      expect(await LocalCache.getCount(cacheName, TILE_URL)).toBeNull()
      expect(await LocalCache.has(cacheName, TILE_URL)).toBe(false)
    })
    it('stores byte ranges under distinct keys', async () => {
      const firstKey = `${FILE_URL}?range=0-9`
      const secondKey = `${FILE_URL}?range=10-19`
      const firstOptions = { headers: { Range: 'bytes=0-9' } }
      const secondOptions = { headers: { Range: 'bytes=10-19' } }
      const firstRequest = createFakeRequest(FILE_URL, () => createRangeResponse(0, 9))
      const secondRequest = createFakeRequest(FILE_URL, () => createRangeResponse(10, 19))
      await LocalCache.set(cacheName, firstKey, firstRequest, firstOptions)
      await LocalCache.set(cacheName, secondKey, secondRequest, secondOptions)
      expect(firstRequest.fetch).toHaveBeenCalledWith(firstOptions)
      expect(secondRequest.fetch).toHaveBeenCalledWith(secondOptions)
      const first = await caches.match(firstKey, { cacheName })
      const second = await caches.match(secondKey, { cacheName })
      expect(await first.text()).toBe('bytes 0-9')
      expect(await second.text()).toBe('bytes 10-19')
      // Stored as a 200 without headers describing the original transfer
      expect(first.status).toBe(200)
      expect(first.headers.has('content-range')).toBe(false)
      expect(first.headers.has('content-length')).toBe(false)
      expect(first.headers.has('content-encoding')).toBe(false)
      expect(first.headers.get('content-type')).toBe('application/octet-stream')
    })
  })
})
