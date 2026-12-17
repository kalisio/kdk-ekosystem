import { createI18n } from 'vue-i18n'
import { is } from '@kalisio/common-core/predicates'
import { getLocales } from '@kalisio/common-core/runtime'
import { locale } from '@kalisio/common-core/utilities'
import en from './i18n/en.json'
import fr from './i18n/fr.json'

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

// Registers the KDK bundle then the application ones, so that later bundles take precedence
export function registerBundles (bundles) {
  // All bundles are checked before any is registered
  const normalized = [{ en, fr }, ...bundles.map(normalizeBundle)]
  const locales = getLocales()
  for (const bundle of normalized) {
    locales.registerResources('i18n', bundle)
    for (const code of Object.keys(bundle)) {
      if (!locales.list().includes(code)) locales.register(code)
    }
  }
}

export function createInstance () {
  const instance = createI18n({
    legacy: false,
    globalInjection: true,
    escapeParameter: true,
    fallbackWarn: false,
    messages: {}
  })
  instance.global.tie = (value, params = {}) => {
    if (!is.nonEmptyString(value)) return value
    // Vue I18n compiles missing keys as messages when given a boolean default.
    return instance.global.t(value, params, {
      missingWarn: false,
      fallbackWarn: false
    })
  }
  return instance
}
