import { Lang } from 'quasar'
import { createI18n } from 'vue-i18n'
import { is } from '@kalisio/common-core/predicates'
import { getLocales, setLocales } from '@kalisio/common-core/runtime'
import { locale, object } from '@kalisio/common-core/utilities'
import en from './i18n/en.json'
import fr from './i18n/fr.json'

const quasarLanguages = {
  en: () => import('quasar/lang/en-US.js'),
  'en-US': () => import('quasar/lang/en-US.js'),
  fr: () => import('quasar/lang/fr.js')
}

function normalizeBundle (bundle) {
  if (!is.plainObject(bundle)) throw new TypeError('Translation bundle must be a plain object')
  const normalized = {}
  for (const [code, resource] of Object.entries(bundle)) {
    const canonical = locale.normalize(code)
    if (Object.hasOwn(normalized, canonical)) throw new Error(`Duplicate resource locale: ${canonical}`)
    normalized[canonical] = resource
  }
  return normalized
}

function register (locales, bundle) {
  locales.registerResources('i18n', bundle)
  for (const code of Object.keys(bundle)) {
    if (!locales.list().includes(code)) locales.register(code)
  }
}

async function loadTranslations (code, resource) {
  const translations = typeof resource === 'function' ? await resource() : resource
  if (!is.plainObject(translations)) throw new TypeError(`Translations for ${code} must be a plain object`)
  return translations
}

async function create (options = {}) {
  const {
    locale: defaultLocale = locale.get(),
    fallback = 'en',
    bundles = [],
    bus,
    quasarLanguages: applicationLanguages = {}
  } = options
  const applicationBundles = bundles.map(normalizeBundle)
  setLocales({ default: defaultLocale, fallback, bus })
  const locales = getLocales()
  for (const bundle of [{ en, fr }, ...applicationBundles]) {
    register(locales, bundle)
  }

  const current = locales.getCurrent()
  const fallbackLocale = locales.getFallback()
  const messages = {}
  // Locales returns the newest contribution first for each locale.
  for (const { locale: code, resource } of locales.getResources('i18n').reverse()) {
    const translations = await loadTranslations(code, resource)
    messages[code] ??= {}
    object.merge(messages[code], translations)
  }
  const languages = { ...quasarLanguages, ...applicationLanguages }
  const language = locale.candidates(current, fallbackLocale).find(code => Object.hasOwn(languages, code))
  const instance = createI18n({
    legacy: false,
    globalInjection: true,
    locale: current,
    fallbackLocale,
    escapeParameter: true,
    fallbackWarn: false,
    messages
  })
  instance.global.tie = (value, params = {}) => {
    if (!is.nonEmptyString(value)) return value
    // Vue I18n compiles missing keys as messages when given a boolean default.
    return instance.global.t(value, params, {
      missingWarn: false,
      fallbackWarn: false
    })
  }
  if (language) Lang.set((await languages[language]()).default)
  return instance
}

async function registerBundle (composer, bundle) {
  const locales = getLocales()
  if (!locales) throw new Error('Call i18n.create() before registering a translation bundle')
  const normalized = normalizeBundle(bundle)
  const messages = await Promise.all(Object.entries(normalized).map(async ([code, resource]) =>
    [code, await loadTranslations(code, resource)]
  ))
  register(locales, normalized)
  for (const [code, translations] of messages) {
    composer.mergeLocaleMessage(code, translations)
  }
}

export const i18n = {
  create,
  registerBundle
}
