import { Lang, Quasar } from 'quasar'
import { createApp, h } from 'vue'
import { useI18n } from 'vue-i18n'
let createEventBus
let getLocales
let locale
let i18n

beforeEach(async () => {
  vi.resetModules()
  ;({ createEventBus, getLocales } = await import('@kalisio/common-core/runtime'))
  ;({ locale } = await import('@kalisio/common-core/utilities'))
  ;({ i18n } = await import('../src/i18n.js'))
})

vi.mock('quasar', () => import('quasar/dist/quasar.client.js'))

describe('i18n', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })
  it('requires initialization before registering a bundle', async () => {
    await expect(i18n.registerBundle(undefined, {})).rejects.toThrow('Locales have not been created')
  })
  it('uses the detected locale and returns a native Vue I18n plugin', async () => {
    vi.spyOn(locale, 'get').mockReturnValue('fr-ca')
    const app = createApp({})
    app.use(Quasar)
    const instance = await i18n.create()
    app.use(instance)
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
    app.use(await i18n.create({
      locale: 'fr',
      fallback: 'en',
      bundles: [{ en: { welcome: 'Welcome, {name}!' } }]
    }))
    const warn = vi.spyOn(console, 'warn')
    app.mount(document.createElement('div'))
    app.unmount()
    expect(warn).not.toHaveBeenCalled()
  })
  it('normalizes explicit locales, notifies the global event bus and loads the default US English pack', async () => {
    const detect = vi.spyOn(locale, 'get')
    const changed = vi.fn()
    createEventBus().on('locale:changed', changed)
    const instance = await i18n.create({ locale: 'en-us', fallback: 'fr-ca' })
    expect(detect).not.toHaveBeenCalled()
    expect(instance.global.locale.value).toBe('en-US')
    expect(instance.global.fallbackLocale.value).toBe('fr-CA')
    expect(Lang.props.isoName).toBe('en-US')
    await getLocales().setCurrent('fr')
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ data: { locale: 'fr', previous: 'en-US' } }))
  })
  it('merges application bundles in order while preserving separate locale messages', async () => {
    const regional = vi.fn(async () => ({ menu: { title: 'Regional' } }))
    const unused = vi.fn()
    const staticMessages = { CANCEL: 'App cancel', menu: { title: 'Base', action: 'Save' }, choices: ['A', 'B'] }
    const { global } = await i18n.create({
      locale: 'en-gb',
      fallback: 'fr-ca',
      bundles: [
        { en: staticMessages, 'en-GB': regional, es: unused },
        { en: async () => ({ CANCEL: 'Cancel now', menu: { action: 'Submit' }, choices: ['C'] }), fr: { fallbackOnly: 'Secours' } }
      ]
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
    await i18n.create({ locale: 'sw-KE', fallback: 'fr-CA' })
    expect(Lang.props.isoName).toBe('fr')
  })
  it('maps plain English to US English', async () => {
    await i18n.create({ locale: 'en-GB', fallback: 'fr' })
    expect(Lang.props.isoName).toBe('en-US')
  })
  it('loads only the first matching application pack', async () => {
    const regional = vi.fn(() => import('quasar/lang/de-CH.js'))
    const base = vi.fn(() => import('quasar/lang/de.js'))
    const fallback = vi.fn(() => import('quasar/lang/fr.js'))
    await i18n.create({ locale: 'de-ch', fallback: 'fr', quasarLanguages: { 'de-CH': regional, de: base, fr: fallback } })
    expect(Lang.props.isoName).toBe('de-CH')
    expect(regional).toHaveBeenCalledOnce()
    expect(base).not.toHaveBeenCalled()
    expect(fallback).not.toHaveBeenCalled()
  })
  it('loads the base language of a regional fallback', async () => {
    const base = vi.fn(() => import('quasar/lang/de.js'))
    await i18n.create({ locale: 'sw', fallback: 'de-DE', quasarLanguages: { de: base } })
    expect(Lang.props.isoName).toBe('de')
    expect(base).toHaveBeenCalledOnce()
  })
  it('allows an application to override a default loader', async () => {
    const fr = vi.fn(async () => {
      const { default: pack } = await import('quasar/lang/fr.js')
      return { default: { ...pack, nativeName: 'Custom French' } }
    })
    await i18n.create({ locale: 'fr-FR', quasarLanguages: { fr } })
    expect(fr).toHaveBeenCalledOnce()
    expect(Lang.props.nativeName).toBe('Custom French')
  })
  it('preserves the installed language when no configured loader matches', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    const set = vi.spyOn(Lang, 'set')
    await i18n.create({ locale: 'sw-KE', fallback: 'de' })
    expect(set).not.toHaveBeenCalled()
    expect(Lang.props.isoName).toBe('fr')
  })
  it('registers a dynamic bundle on a Composer and keeps previous messages', async () => {
    const original = vi.fn(async () => ({ layers: { roads: 'Roads', parks: 'Parks' } }))
    const { global } = await i18n.create({ locale: 'en-GB', bundles: [{ en: original }] })
    const bundle = { en: async () => ({ layers: { roads: 'Highways' } }), 'fr-ca': { layers: { roads: 'Routes' } } }
    await i18n.registerBundle(global, bundle)
    expect(original).toHaveBeenCalledOnce()
    expect(global.t('layers.roads')).toBe('Highways')
    expect(global.t('layers.parks')).toBe('Parks')
    expect(global.getLocaleMessage('fr-CA')).toEqual({ layers: { roads: 'Routes' } })
    expect(getLocales().list()).toContain('fr-CA')
    expect(getLocales().getResources('i18n', 'fr-CA')[0].resource).toBe(bundle['fr-ca'])
  })
  it('rejects invalid bundle shapes and duplicate canonical locales', async () => {
    await expect(i18n.create({ bundles: [[]] })).rejects.toThrow('Translation bundle must be a plain object')
    await expect(i18n.create({ bundles: [{ 'en-GB': {}, 'en-gb': {} }] })).rejects.toThrow('Duplicate resource locale: en-GB')
  })
  it('rejects failed translation loads without changing the Quasar language', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    await expect(i18n.create({
      locale: 'en',
      bundles: [{ en: async () => { throw new Error('Translations unavailable') } }]
    })).rejects.toThrow('Translations unavailable')
    expect(Lang.props.isoName).toBe('fr')
  })
  it('preserves the installed language when a pack fails to load', async () => {
    Lang.set((await import('quasar/lang/fr.js')).default)
    const it = vi.fn(async () => { throw new Error('Language pack unavailable') })
    const en = vi.fn(() => import('quasar/lang/en-US.js'))
    await expect(i18n.create({ locale: 'it', quasarLanguages: { it, en } })).rejects.toThrow('Language pack unavailable')
    expect(en).not.toHaveBeenCalled()
    expect(Lang.props.isoName).toBe('fr')
    await expect(i18n.create({ locale: 'en' })).rejects.toThrow('Locales already created')
  })
  it('leaves the Composer and Locales unchanged after a dynamic loader fails', async () => {
    const { global } = await i18n.create({ locale: 'en' })
    const locales = getLocales()
    const resources = locales.getResources('i18n')
    await expect(i18n.registerBundle(global, {
      en: { CANCEL: 'Abort' },
      es: async () => { throw new Error('Translations unavailable') }
    })).rejects.toThrow('Translations unavailable')
    expect(global.t('CANCEL')).toBe('Cancel')
    expect(locales.getResources('i18n')).toEqual(resources)
    expect(locales.list()).not.toContain('es')
    await expect(i18n.registerBundle(global, { en: async () => [] })).rejects.toThrow('Translations for en must be a plain object')
    await i18n.registerBundle(global, { en: { CANCEL: 'Abort' } })
    expect(global.t('CANCEL')).toBe('Abort')
  })
})
