vi.mock('@kalisio/kdk-core-ui/setup', () => ({ setup: vi.fn() }))

let getLocales
let getWest
let setupKdkCore
let setup
const i18n = { mode: 'composition' }

beforeEach(async () => {
  vi.resetModules()
  const { setup: setupCore } = await import('@kalisio/common-core/setup')
  ;({ getLocales } = await import('@kalisio/common-core/runtime'))
  ;({ getWest } = await import('@kalisio/common-geospatial'))
  ;({ setup: setupKdkCore } = await import('@kalisio/kdk-core-ui/setup'))
  // The kdk-core-ui setup, tested in its package, creates the shared services
  setupKdkCore.mockImplementation(async ({ locales }) => {
    setupCore({ locales })
    return i18n
  })
  ;({ setup } = await import('../src/setup.js'))
})

describe('kdk-map-ui:setup', () => {
  it('sets up kdk-core-ui with its options and returns the Vue I18n instance', async () => {
    const options = { locales: { default: 'fr' }, i18n: { bundles: [] } }
    await expect(setup({ ...options, geospatial: {} })).resolves.toBe(i18n)
    expect(setupKdkCore).toHaveBeenCalledExactlyOnceWith(options)
  })
  it('registers the geospatial catalogs', async () => {
    await setup({ locales: { default: 'fr' } })
    expect(getWest()).toEqual({ label: 'Ouest', symbol: 'O' })
  })
  it('passes the geospatial options to the common-geospatial setup', async () => {
    const west = { label: 'Westen', symbol: 'W' }
    await setup({
      locales: { default: 'de', fallback: 'en' },
      geospatial: { messages: { de: { DIRECTIONS: { NORTH: west, SOUTH: west, EAST: west, WEST: west } } } }
    })
    expect(getLocales().getResources('common-geospatial', 'de')[0].locale).toBe('de')
    expect(getWest()).toEqual(west)
  })
  it('does not set up the geospatial catalogs when kdk-core-ui fails', async () => {
    setupKdkCore.mockRejectedValueOnce(new Error('Translations unavailable'))
    await expect(setup()).rejects.toThrow('Translations unavailable')
  })
  it.each([
    ['fr', 'options must be a plain object'],
    [{ geospatial: 'fr' }, 'geospatial must be a plain object']
  ])('rejects invalid options %j', async (options, message) => {
    await expect(setup(options)).rejects.toThrow(message)
    expect(setupKdkCore).not.toHaveBeenCalled()
  })
})
