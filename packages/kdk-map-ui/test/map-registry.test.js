import { Store } from '@kalisio/kdk-core-ui'
import { MapRegistry } from '../src/map-registry.js'

const { warnMock } = vi.hoisted(() => ({
  warnMock: vi.fn()
}))

vi.mock('@kalisio/common-core/runtime', async (importOriginal) => {
  const runtime = await importOriginal()
  return {
    ...runtime,
    getLogger: (category) => {
      if (Array.isArray(category) && category.join(':') === 'kdk-map-ui:map-registry') {
        return { warn: warnMock }
      }
      return runtime.getLogger(category)
    }
  }
})

describe('kdk-map-ui:map-registry', () => {
  const ids = ['test-main', 'test-secondary', 'test-external']

  afterEach(() => {
    ids.forEach(id => {
      if (MapRegistry.has(id)) MapRegistry.remove(id)
    })
    vi.clearAllMocks()
  })

  it('creates a map with default state', () => {
    const map = MapRegistry.create('test-main')
    expect(map.id).toBe('test-main')
    expect(map.path).toBe('maps.test-main')
    expect(map.state).toEqual({
      layers: [],
      time: null,
      selection: [],
      viewports: {}
    })
  })

  it('creates a map with custom state', () => {
    const state = {
      layers: [{ id: 'trees', visible: true, variant: null }],
      time: '2026-11-17T10:00:00Z',
      selection: []
    }
    const map = MapRegistry.create('test-main', state)
    expect(map.state).toEqual({
      ...state,
      viewports: {}
    })
  })

  it('rejects duplicate map IDs', () => {
    const map = MapRegistry.create('test-main')
    expect(() => MapRegistry.create('test-main'))
      .toThrow("Map 'test-main' already exists")
    expect(MapRegistry.get('test-main')).toBe(map)
  })

  it('rejects creating a map already initialized in the Store', () => {
    const state = {
      layers: [],
      time: null,
      selection: [],
      viewports: {}
    }
    Store.set('maps.test-external', state)
    expect(() => MapRegistry.create('test-external'))
      .toThrow("Map 'test-external' already exists")
    expect(Store.get('maps.test-external')).toEqual(state)
  })

  it.each([
    '',
    null,
    undefined,
    42,
    {},
    [],
    'main.map',
    'main/map',
    'main map',
    '__proto__',
    'prototype',
    'constructor',
    'toString',
    'valueOf',
    'hasOwnProperty'
  ])('rejects invalid map ID %s', (id) => {
    expect(() => MapRegistry.create(id))
      .toThrow('id must be a valid map identifier')
    expect(() => MapRegistry.get(id))
      .toThrow('id must be a valid map identifier')
    expect(() => MapRegistry.has(id))
      .toThrow('id must be a valid map identifier')
    expect(() => MapRegistry.remove(id))
      .toThrow('id must be a valid map identifier')
  })

  it('retrieves the same map instance', () => {
    const map = MapRegistry.create('test-main')
    expect(MapRegistry.get('test-main')).toBe(map)
    expect(MapRegistry.get('test-main')).toBe(map)
  })

  it('returns null for an unknown map', () => {
    expect(MapRegistry.get('test-main')).toBeNull()
  })

  it('checks whether a map exists', () => {
    expect(MapRegistry.has('test-main')).toBe(false)
    MapRegistry.create('test-main')
    expect(MapRegistry.has('test-main')).toBe(true)
  })

  it('lists maps', () => {
    const main = MapRegistry.create('test-main')
    const secondary = MapRegistry.create('test-secondary')
    const maps = MapRegistry.list()
    expect(maps).toContain(main)
    expect(maps).toContain(secondary)
  })

  it('retrieves a map initialized directly in the Store', () => {
    Store.set('maps.test-external', {
      layers: [],
      time: null,
      selection: [],
      viewports: {}
    })
    const map = MapRegistry.get('test-external')
    expect(map).not.toBeNull()
    expect(map.id).toBe('test-external')
    expect(MapRegistry.get('test-external')).toBe(map)
  })

  it('lists maps initialized directly in the Store', () => {
    Store.set('maps.test-external', {
      layers: [],
      time: null,
      selection: [],
      viewports: {}
    })
    expect(MapRegistry.list().map(map => map.id))
      .toContain('test-external')
  })

  it('reads the current state from the Store', () => {
    const map = MapRegistry.create('test-main')
    Store.set('maps.test-main.time', '2026-11-17T10:00:00Z')
    expect(map.time).toBe('2026-11-17T10:00:00Z')
  })

  it('removes a map and its state', () => {
    MapRegistry.create('test-main')
    expect(MapRegistry.remove('test-main')).toBe(true)
    expect(MapRegistry.has('test-main')).toBe(false)
    expect(MapRegistry.get('test-main')).toBeNull()
    expect(Store.has('maps.test-main')).toBe(false)
  })

  it('removes a map initialized directly in the Store without creating an instance', () => {
    Store.set('maps.test-external', {
      layers: [],
      time: null,
      selection: [],
      viewports: {}
    })
    expect(MapRegistry.remove('test-external')).toBe(true)
    expect(Store.has('maps.test-external')).toBe(false)
    expect(MapRegistry.has('test-external')).toBe(false)
    expect(MapRegistry.get('test-external')).toBeNull()
    expect(warnMock).not.toHaveBeenCalled()
  })

  it('creates a new instance after removal', () => {
    const first = MapRegistry.create('test-main')
    MapRegistry.remove('test-main')
    const second = MapRegistry.create('test-main')
    expect(second).not.toBe(first)
    expect(second.id).toBe(first.id)
  })

  it('warns when removing an unknown map', () => {
    expect(MapRegistry.remove('test-main')).toBe(false)
    expect(warnMock).toHaveBeenCalledOnce()
    expect(warnMock).toHaveBeenCalledWith(
      "Cannot remove map 'test-main': map does not exist"
    )
  })

  it('does not warn when removing an existing map', () => {
    MapRegistry.create('test-main')
    expect(MapRegistry.remove('test-main')).toBe(true)
    expect(warnMock).not.toHaveBeenCalled()
  })
})
