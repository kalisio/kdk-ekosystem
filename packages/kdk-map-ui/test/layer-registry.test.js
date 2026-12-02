import { Store } from '@kalisio/kdk-core-ui'
import { LayerRegistry } from '../src/layer-registry.js'
import { Layer } from '../src/layer.js'

const { warnMock } = vi.hoisted(() => ({
  warnMock: vi.fn()
}))

vi.mock('@kalisio/common-core/runtime', async (importOriginal) => {
  const runtime = await importOriginal()
  return {
    ...runtime,
    getLogger: (category) => {
      if (Array.isArray(category) && category.join(':') === 'kdk-map-ui:layer-registry') {
        return { warn: warnMock }
      }
      return runtime.getLogger(category)
    }
  }
})

describe('kdk-map-ui:layer-registry', () => {
  const ids = [
    'test-main',
    'test-secondary',
    'test-external',
    'test.layer.with.dots',
    'test/layer',
    'test layer'
  ]

  afterEach(() => {
    ids.forEach(id => {
      if (LayerRegistry.has(id)) LayerRegistry.remove(id)
    })
    vi.clearAllMocks()
  })

  it('creates a layer with its definition', () => {
    const definition = {
      name: 'trees',
      scope: 'static',
      label: 'layers.trees.label',
      tags: ['vegetation']
    }
    const layer = LayerRegistry.create('test-main', definition)
    expect(layer).toBeInstanceOf(Layer)
    expect(layer.id).toBe('test-main')
    expect(layer.scope).toBe('static')
    expect(layer.state).toEqual(definition)
    expect(Store.get(Layer.getPath('test-main'))).toEqual(definition)
  })

  it.each(['user', 'static', 'system'])('accepts scope %s', (scope) => {
    const layer = LayerRegistry.create('test-main', { scope })
    expect(layer.scope).toBe(scope)
  })

  it.each([
    undefined,
    null,
    '',
    'invalid',
    42
  ])('rejects invalid scope %s', (scope) => {
    expect(() => LayerRegistry.create('test-main', { scope }))
      .toThrow('scope must be user, static or system')
    expect(LayerRegistry.has('test-main')).toBe(false)
  })

  it.each([
    [undefined],
    [null],
    [42],
    [[]],
    ['definition'],
    [Object.assign(new Date(0), { scope: 'static' })]
  ])('rejects invalid definition %s', (definition) => {
    expect(() => LayerRegistry.create('test-main', definition))
      .toThrow('definition must be an object')
    expect(LayerRegistry.has('test-main')).toBe(false)
  })

  it('rejects duplicate layer IDs', () => {
    const layer = LayerRegistry.create('test-main', { scope: 'static' })
    expect(() => LayerRegistry.create('test-main', { scope: 'user' }))
      .toThrow("Layer 'test-main' already exists")
    expect(LayerRegistry.get('test-main')).toBe(layer)
    expect(layer.scope).toBe('static')
  })

  it('rejects creating a layer already initialized in the Store', () => {
    const definition = {
      name: 'external',
      scope: 'system'
    }
    Store.set(Layer.getPath('test-external'), definition)
    expect(() => LayerRegistry.create('test-external', { scope: 'user' }))
      .toThrow("Layer 'test-external' already exists")
    expect(Store.get(Layer.getPath('test-external'))).toEqual(definition)
  })

  it.each([
    [''],
    [' '],
    [null],
    [undefined],
    [42],
    [{}],
    [[]],
    ['__proto__'],
    ['prototype'],
    ['constructor'],
    ['toString'],
    ['valueOf'],
    ['hasOwnProperty']
  ])('rejects invalid layer ID %s', (id) => {
    expect(() => LayerRegistry.create(id, { scope: 'static' }))
      .toThrow('id must be a valid layer identifier')
    expect(() => LayerRegistry.get(id))
      .toThrow('id must be a valid layer identifier')
    expect(() => LayerRegistry.has(id))
      .toThrow('id must be a valid layer identifier')
    expect(() => LayerRegistry.remove(id))
      .toThrow('id must be a valid layer identifier')
  })

  it('supports layer IDs containing dots', () => {
    const id = 'test.layer.with.dots'
    const definition = {
      name: 'stations',
      scope: 'static'
    }
    const layer = LayerRegistry.create(id, definition)
    expect(layer.id).toBe(id)
    expect(layer.path).toBe('layers["test.layer.with.dots"]')
    expect(LayerRegistry.has(id)).toBe(true)
    expect(LayerRegistry.get(id)).toBe(layer)
    expect(layer.name).toBe('stations')
    expect(Store.get('layers')[id]).toEqual(definition)
    expect(LayerRegistry.list()).toContain(layer)
  })

  it.each([
    'test/layer',
    'test layer'
  ])('supports layer ID %s', (id) => {
    const definition = { scope: 'static' }
    const layer = LayerRegistry.create(id, definition)
    expect(layer.id).toBe(id)
    expect(LayerRegistry.has(id)).toBe(true)
    expect(LayerRegistry.get(id)).toBe(layer)
    expect(Store.get('layers')[id]).toEqual(definition)
    expect(LayerRegistry.list()).toContain(layer)
  })

  it('retrieves the same layer instance', () => {
    const layer = LayerRegistry.create('test-main', { scope: 'static' })
    expect(LayerRegistry.get('test-main')).toBe(layer)
    expect(LayerRegistry.get('test-main')).toBe(layer)
  })

  it('returns null for an unknown layer', () => {
    expect(LayerRegistry.get('test-main')).toBeNull()
  })

  it('checks whether a layer exists', () => {
    expect(LayerRegistry.has('test-main')).toBe(false)
    LayerRegistry.create('test-main', { scope: 'static' })
    expect(LayerRegistry.has('test-main')).toBe(true)
  })

  it('lists registered layers', () => {
    const main = LayerRegistry.create('test-main', { scope: 'static' })
    const secondary = LayerRegistry.create('test-secondary', { scope: 'user' })
    expect(LayerRegistry.list()).toEqual([main, secondary])
  })

  it('returns an empty list when no layers exist', () => {
    expect(LayerRegistry.list()).toEqual([])
  })

  it('returns an independent list', () => {
    const layer = LayerRegistry.create('test-main', { scope: 'static' })
    const list = LayerRegistry.list()
    list.push('other')
    expect(LayerRegistry.list()).toEqual([layer])
  })

  it('retrieves a layer initialized directly in the Store', () => {
    Store.set(Layer.getPath('test-external'), {
      name: 'external',
      scope: 'system'
    })
    const layer = LayerRegistry.get('test-external')
    expect(layer).toBeInstanceOf(Layer)
    expect(layer.id).toBe('test-external')
    expect(layer.scope).toBe('system')
    expect(LayerRegistry.get('test-external')).toBe(layer)
  })

  it('lists layers initialized directly in the Store', () => {
    Store.set(Layer.getPath('test-external'), { scope: 'system' })
    expect(LayerRegistry.list().map(layer => layer.id))
      .toContain('test-external')
  })

  it('reads updated layer state from the Store', () => {
    const layer = LayerRegistry.create('test-main', {
      scope: 'static',
      tags: []
    })
    Store.set(`${layer.path}.tags`, ['updated'])
    expect(layer.tags).toEqual(['updated'])
  })

  it('removes a layer and its state', () => {
    LayerRegistry.create('test-main', { scope: 'static' })
    expect(LayerRegistry.remove('test-main')).toBe(true)
    expect(LayerRegistry.has('test-main')).toBe(false)
    expect(LayerRegistry.get('test-main')).toBeNull()
    expect(Store.has(Layer.getPath('test-main'))).toBe(false)
  })

  it('removes a layer initialized directly in the Store without creating an instance', () => {
    Store.set(Layer.getPath('test-external'), { scope: 'system' })
    expect(LayerRegistry.remove('test-external')).toBe(true)
    expect(Store.has(Layer.getPath('test-external'))).toBe(false)
    expect(LayerRegistry.has('test-external')).toBe(false)
    expect(LayerRegistry.get('test-external')).toBeNull()
    expect(warnMock).not.toHaveBeenCalled()
  })

  it('removes a layer whose ID contains dots', () => {
    const id = 'test.layer.with.dots'
    LayerRegistry.create(id, { scope: 'static' })
    expect(LayerRegistry.remove(id)).toBe(true)
    expect(LayerRegistry.has(id)).toBe(false)
    expect(LayerRegistry.get(id)).toBeNull()
    expect(Store.has(Layer.getPath(id))).toBe(false)
  })

  it('updates the list when a layer is removed', () => {
    LayerRegistry.create('test-main', { scope: 'static' })
    const secondary = LayerRegistry.create('test-secondary', { scope: 'user' })
    LayerRegistry.remove('test-main')
    expect(LayerRegistry.list()).toEqual([secondary])
  })

  it('creates a new instance after removal', () => {
    const first = LayerRegistry.create('test-main', { scope: 'static' })
    LayerRegistry.remove('test-main')
    const second = LayerRegistry.create('test-main', { scope: 'user' })
    expect(second).not.toBe(first)
    expect(second.id).toBe(first.id)
    expect(second.scope).toBe('user')
  })

  it('warns when removing an unknown layer', () => {
    expect(LayerRegistry.remove('test-main')).toBe(false)
    expect(warnMock).toHaveBeenCalledOnce()
    expect(warnMock).toHaveBeenCalledWith(
      "Cannot remove layer 'test-main': layer does not exist"
    )
  })

  it('does not warn when removing an existing layer', () => {
    LayerRegistry.create('test-main', { scope: 'static' })
    expect(LayerRegistry.remove('test-main')).toBe(true)
    expect(warnMock).not.toHaveBeenCalled()
  })
})
