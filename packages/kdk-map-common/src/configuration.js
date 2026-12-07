import { assert, is } from '@kalisio/common-core/predicates'
import { object } from '@kalisio/common-core/utilities'

function isHttpSource (value) {
  return is.string(value) && !/[\s;,]/u.test(value) &&
    is.authorityUrl(value) && is.url(value, ['http:', 'https:'])
}

export function resolvePlanets (planets = {}) {
  assert.that(planets, is.plainObject, 'Planet definitions must be a plain object')
  const connectSrc = new Set()
  const imgSrc = new Set()
  for (const planet of Object.values(planets)) {
    const { domain, gateway } = planet ?? {}
    if (isHttpSource(domain)) {
      connectSrc.add(domain)
      connectSrc.add(domain.replace(/^https?:/i, scheme => scheme.toLowerCase() === 'https:' ? 'wss:' : 'ws:'))
    }
    if (isHttpSource(gateway)) {
      connectSrc.add(gateway)
      imgSrc.add(gateway)
    }
  }
  return {
    planets: object.clone(planets),
    csp: {
      connectSrc: [...connectSrc],
      imgSrc: [...imgSrc]
    }
  }
}
