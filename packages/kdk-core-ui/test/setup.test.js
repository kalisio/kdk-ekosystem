import { Lang, Quasar } from 'quasar'
import { createApp, h } from 'vue'
import { useI18n } from 'vue-i18n'
let getEventBus
let getLocales
let getLogger
let locale
let date
let setup

beforeEach(async () => {
  vi.resetModules()
  ;({ getEventBus, getLocales, getLogger } = await import('@kalisio/common-core/runtime'))
  ;({ locale } = await import('@kalisio/common-core/utilities'))
  ;({ date } = await import('@kalisio/common-time'))
  ;({ setup } = await import('../src/setup.js'))
})

vi.mock('quasar', () => import('quasar/dist/quasar.client.js'))

function locales (code = 'en', fallback = 'en') {
  return { default: code, fallback }
}

describe('setup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })
  it('sets up the shared services and returns a native Vue I18n plugin', async () => {
    const implementation = { info: vi.fn() }
    const app = createApp({})
    app.use(Quasar)
    const instance = await setup({ logger: () => implementation, locales: locales('fr-ca') })
    app.use(instance)
    getLogger('app').info('ready')
    expect(implementation.info).toHaveBeenCalled()
    expect(getEventBus()).toBeDefined()
    expect(instance.mode).toBe('composition')
    expect(instance.global.locale.value).toBe('fr-CA')
    expect(instance.global.fallbackLocale.value).toBe('en')
    expect(instance.global.t('CANCEL')).toBe('Annuler')
    expect(app.config.globalProperties.$t('CANCEL')).toBe('Annuler')
    expect(app.config.globalProperties.$q.lang.isoName).toBe('fr')
    expect(getLocales().list()).toEqual(['fr-CA', 'en', 'fr'])
    expect(getLocales().getResources('i18n')).toEqual([
      { locale: 'fr', resource: expect.objectContaining({ CANCEL: 'Annuler' }) },
      { locale: 'en', resource: expect.objectContaining({ CANCEL: 'Cancel' }) }
    ])
  })
  it('detects the language of the browser by default', async () => {
    vi.spyOn(locale, 'get').mockReturnValue('fr-ca')
    const instance = await setup()
    expect(getLocales().getCurrent()).toBe('fr-CA')
    expect(getLocales().getFallback()).toBe('en')
    expect(instance.global.t('CANCEL')).toBe('Annuler')
  })
  it('translates known keys through the global Composer and preserves literal values', async () => {
    const app = createApp({
      setup () {
        const { t, tie } = useI18n({ useScope: 'global' })
        expect(t('CANCEL')).toBe('Annuler')
        expect(tie('CANCEL')).toBe('Annuler')
        expect(tie('welcome', { name: 'Sam' })).toBe('Welcome, Sam!')
        expect(tie('Hello {name}', { name: 'Sam' })).toBe('Hello {name}')
        expect(tie('Contact support@example.com')).toBe('Contact support@example.com')
        expect(tie('yes | no')).toBe('yes | no')
        expect(tie('missing.key')).toBe('missing.key')
        for (const value of ['', undefined, null, false, 0, {}]) {
          expect(tie(value)).toBe(value)
        }
        return () => h('div')
      }
    })
    app.use(Quasar)
    app.use(await setup({ locales: locales('fr'), i18n: { bundles: [{ en: { welcome: 'Welcome, {name}!' } }] } }))
    const warn = vi.spyOn(console, 'warn')
    app.mount(document.createElement('div'))
    app.unmount()
    expect(warn).not.toHaveBeenCalled()
  })
  it('makes the translations, the Quasar language and the dates follow the locale changes', async () => {
    const instance = await setup({ locales: locales('en-us', 'fr-ca') })
    expect(instance.global.locale.value).toBe('en-US')
    expect(instance.global.fallbackLocale.value).toBe('fr-CA')
    expect(Lang.props.isoName).toBe('en-US')
    expect(date.format(0, 'MMMM')).toBe('January')
    const changed = vi.fn()
    getEventBus().on('locale:changed', changed)
    // The KDK bundles make French selectable
    await getLocales().setCurrent('fr')
    expect(instance.global.locale.value).toBe('fr')
    expect(instance.global.t('CANCEL')).toBe('Annuler')
    expect(Lang.props.isoName).toBe('fr')
    expect(date.format(0, 'MMMM')).toBe('janvier')
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ data: { locale: 'fr', previous: 'en-US' } }))
  })
  it('merges application bundles in order while preserving separate locale messages', async () => {
    const regional = vi.fn(async () => ({ menu: { title: 'Regional' } }))
    const unused = vi.fn()
    const staticMessages = { CANCEL: 'App cancel', menu: { title: 'Base', action: 'Save' }, choices: ['A', 'B'] }
    const { global } = await setup({
      locales: locales('en-gb', 'fr-ca'),
      i18n: {
        bundles: [
          { en: staticMessages, 'en-GB': regional, es: unused },
          { en: async () => ({ CANCEL: 'Cancel now', menu: { action: 'Submit' }, choices: ['C'] }), fr: { fallbackOnly: 'Secours' } }
        ]
      }
    })
    expect(regional).toHaveBeenCalledOnce()
    expect(unused).not.toHaveBeenCalled()
    expect(getLocales().list()).toContain('es')
    expect(global.getLocaleMessage('en-GB')).toEqual({ menu: { title: 'Regional' } })
    expect(global.getLocaleMessage('en').choices).toEqual(['C'])
    expect(global.t('menu.title')).toBe('Regional')
    expect(global.t('menu.action')).toBe('Submit')
    expect(global.t('fallbackOnly')).toBe('Secours')
    expect(global.t('CANCEL')).toBe('Cancel now')
    expect(staticMessages.menu.action).toBe('Save')
  })
  it('resolves regional fallback locales', async () => {
    await setup({ locales: locales('sw-KE', 'fr-CA') })
    expect(Lang.props.isoName).toBe('fr')
  })
  it('maps plain English to US English', async () => {
    await setup({ locales: locales('en-GB', 'fr') })
    expect(Lang.props.isoName).toBe('en-US')
  })
  it('loads only the first matching application pack', async () => {
    const regional = vi.fn(() => import('quasar/lang/de-CH.js'))
    const base = vi.fn(() => import('quasar/lang/de.js'))
    const fallback = vi.fn(() => import('quasar/lang/fr.js'))
    await setup({ locales: locales('de-ch', 'fr'), i18n: { quasarLanguages: { 'de-CH': regional, de: base, fr: fallback } } })
    expect(Lang.props.isoName).toBe('de-CH')
    expect(regional).toHaveBeenCalledOnce()
    expect(base).not.toHaveBeenCalled()
    expect(fallback).not.toHaveBeenCalled()
  })
  it('loads the base language of a regional fallback', async () => {
    const base = vi.fn(() => import('quasar/lang/fr.js'))
    await setup({ locales: locales('sw', 'fr-CA'), i18n: { quasarLanguages: { fr: base } } })
    expect(Lang.props.isoName).toBe('fr')
    expect(base).toHaveBeenCalledOnce()
  })
  it('selects the Quasar languages with import.meta.glob', async () => {
    await setup({ locales: locales('de-AT'), i18n: { quasarLanguages: import.meta.glob('/node_modules/quasar/lang/{en-US,fr,de}.js') } })
    expect(Lang.props.isoName).toBe('de')
  })
  it('allows an application to customize a pack', async () => {
    const fr = vi.fn(async () => {
      const { default: pack } = await import('quasar/lang/fr.js')
      return { default: { ...pack, nativeName: 'Custom French' } }
    })
    await setup({ locales: locales('fr-FR'), i18n: { quasarLanguages: { fr } } })
    expect(fr).toHaveBeenCalledOnce()
    expect(Lang.props.nativeName).toBe('Custom French')
  })
  it('preserves the installed language when no pack matches', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    const set = vi.spyOn(Lang, 'set')
    await setup({ locales: locales('en'), i18n: { quasarLanguages: { de: () => import('quasar/lang/de.js') } } })
    expect(set).not.toHaveBeenCalled()
    expect(Lang.props.isoName).toBe('fr')
  })
  it.each([
    [{ i18n: { bundles: [[]] } }, 'Translation bundle must be a plain object'],
    [{ i18n: { bundles: [{ 'en-GB': {}, 'en-gb': {} }] } }, 'Duplicate resource locale: en-GB']
  ])('rejects invalid bundles %#', async (options, message) => {
    await expect(setup({ locales: locales(), ...options })).rejects.toThrow(message)
  })
  it.each([
    [{ locale: 'fr' }, 'the locale option was moved, pass it as default in the locales option'],
    [{ fallback: 'en' }, 'the fallback option was moved, pass it as fallback in the locales option'],
    [{ bundles: [] }, 'the bundles option was moved, pass it in the i18n option'],
    [{ quasarLanguages: {} }, 'the quasarLanguages option was moved, pass it in the i18n option'],
    [{ i18n: [] }, 'i18n must be a plain object'],
    ['fr', 'options must be a plain object']
  ])('rejects the moved or invalid options %j', async (options, message) => {
    await expect(setup(options)).rejects.toThrow(message)
  })
  it('rejects failed translation loads without changing the Quasar language', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    await expect(setup({
      locales: locales('en'),
      i18n: { bundles: [{ en: async () => { throw new Error('Translations unavailable') } }] }
    })).rejects.toThrow('Translations unavailable')
    expect(Lang.props.isoName).toBe('fr')
  })
  it('preserves the installed language when a pack fails to load', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    const it = vi.fn(async () => { throw new Error('Language pack unavailable') })
    const en = vi.fn(() => import('quasar/lang/en-US.js'))
    await expect(setup({ locales: locales('it'), i18n: { quasarLanguages: { it, en } } })).rejects.toThrow('Language pack unavailable')
    expect(en).not.toHaveBeenCalled()
    expect(Lang.props.isoName).toBe('fr')
  })
  it('rejects a second call', async () => {
    await setup({ locales: locales() })
    await expect(setup({ locales: locales() })).rejects.toThrow('Locales already created')
  })
})
