import { assert, is } from '@kalisio/common-core/predicates'
import { setup as setupCore } from '@kalisio/common-core/setup'
import { locale } from '@kalisio/common-core/utilities'
import { setup as setupTime } from '@kalisio/common-time/setup'
import { setup as setupLocales } from '@kalisio/quasar-core/setup'
import { createInstance, registerBundles } from './i18n.js'

// Options of the former i18n.create(), rejected with the place where they now go
const MOVED_OPTIONS = {
  locale: 'pass it as default in the locales option',
  fallback: 'pass it as fallback in the locales option',
  bundles: 'pass it in the i18n option',
  quasarLanguages: 'pass it in the i18n option'
}

export async function setup (options = {}) {
  assert.that(options, is.plainObject, 'options must be a plain object')
  for (const [name, hint] of Object.entries(MOVED_OPTIONS)) {
    assert.that(options[name], value => value === undefined, `the ${name} option was moved, ${hint}`)
  }
  // The language of the browser by default
  const { logger, locales = { default: locale.get(), fallback: 'en' }, i18n = {} } = options
  assert.that(i18n, is.plainObject, 'i18n must be a plain object')
  const { bundles = [], quasarLanguages } = i18n
  // Shared services first, as the setups of the other libraries rely on them
  setupCore({ logger, locales })
  await setupTime()
  registerBundles(bundles)
  const instance = createInstance()
  // quasar-core sets the locale and fallback locale of the instance, and loads the messages
  await setupLocales({ i18n: instance, quasarLanguages })
  return instance
}
