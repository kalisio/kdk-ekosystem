import { Registry } from '@kalisio/common-core/structures'
import { Engines } from '../src/engine-registry.js'

describe('kdk-map-ui:engine-registry', () => {
  afterEach(() => {
    Engines.clear()
  })

  it('is a registry', () => {
    expect(Engines).toBeInstanceOf(Registry)
  })

  it('registers an engine factory', () => {
    const factory = vi.fn()
    Engines.register('test-maplibre', factory)
    expect(Engines.has('test-maplibre')).toBe(true)
    expect(Engines.get('test-maplibre')).toBe(factory)
  })

  it('does not execute the factory when registering', () => {
    const factory = vi.fn()
    Engines.register('test-maplibre', factory)
    expect(factory).not.toHaveBeenCalled()
  })

  it('supports asynchronous factories', () => {
    const factory = async () => ({ destroy () {} })
    Engines.register('test-maplibre', factory)
    expect(Engines.get('test-maplibre')).toBe(factory)
  })

  it.each([
    null,
    undefined,
    42,
    {},
    [],
    'factory'
  ])('rejects invalid factory %s', (factory) => {
    expect(() => Engines.register('test-maplibre', factory))
      .toThrow()
    expect(Engines.has('test-maplibre')).toBe(false)
  })

  it('replaces an engine factory', () => {
    const first = vi.fn()
    const second = vi.fn()
    Engines.register('test-maplibre', first)
    Engines.replace('test-maplibre', second)
    expect(Engines.get('test-maplibre')).toBe(second)
    expect(second).not.toHaveBeenCalled()
  })

  it.each([
    null,
    undefined,
    42,
    {},
    [],
    'factory'
  ])('rejects replacing an engine with invalid factory %s', (factory) => {
    const initial = vi.fn()
    Engines.register('test-maplibre', initial)
    expect(() => Engines.replace('test-maplibre', factory))
      .toThrow()
    expect(Engines.get('test-maplibre')).toBe(initial)
  })
})
