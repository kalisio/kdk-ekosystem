import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { afterEach, expect, it, vi } from 'vitest'
import { resolvePlanets } from '@kalisio/kdk-map-common/configuration'

afterEach(() => vi.unstubAllEnvs())
it('accepts empty Planet definitions without loading unrelated configuration', () => {
  vi.stubEnv('KEYCLOAK_URL', 'invalid')
  vi.stubEnv('PORT', 'invalid')
  expect(resolvePlanets()).toEqual({ planets: {}, connectSrc: [], imgSrc: [] })
  expect(resolvePlanets({})).toEqual(resolvePlanets())
  expect(() => resolvePlanets([])).toThrow(/Planet definitions/)
})
it('converts an HTTP Planet domain to a WebSocket source and includes the gateway', () => {
  const planets = { local: { domain: 'http://localhost:8080', gateway: 'http://localhost:8081' } }
  expect(resolvePlanets(planets)).toEqual({
    planets,
    connectSrc: ['http://localhost:8080', 'ws://localhost:8080', 'http://localhost:8081'],
    imgSrc: ['http://localhost:8081']
  })
})
it('deduplicates sources for multiple Planets', () => {
  vi.stubEnv('IRSN_PLANET_KANO_URL', 'https://planet.example.com:8443/path/')
  vi.stubEnv('IRSN_PLANET_GATEWAY_URL', 'https://gateway.example.com')
  const planet = Object.freeze({ domain: process.env.IRSN_PLANET_KANO_URL, gateway: process.env.IRSN_PLANET_GATEWAY_URL })
  const planets = Object.freeze({ 'irsn-planet': planet, duplicate: planet, other: { domain: 'https://other.example.com' } })
  const result = resolvePlanets(planets)
  const { connectSrc, imgSrc } = result
  expect(connectSrc).toEqual([
    planet.domain, 'wss://planet.example.com:8443/path/', planet.gateway,
    'https://other.example.com', 'wss://other.example.com'
  ])
  expect(imgSrc).toEqual([planet.gateway])
  expect(result.planets).toEqual(planets)
  result.planets['irsn-planet'].domain = 'https://changed.example.com'
  expect(planets['irsn-planet'].domain).toBe(planet.domain)
})
it('skips missing, empty and unusable optional source values', () => {
  const planets = {
    absent: undefined,
    empty: { domain: '', gateway: null },
    invalid: { domain: 'planet.example.com', gateway: 'ftp://gateway.example.com' },
    invalidDomainProtocol: { domain: 'ftp://planet.example.com', gateway: 'gateway.example.com' },
    whitespace: { domain: 'https://planet.example.com/with space' },
    delimiters: { domain: 'https://planet.example.com/path;directive', gateway: 'https://gateway.example.com/path,policy' },
    gatewayOnly: { gateway: 'https://gateway.example.com' }
  }
  expect(resolvePlanets(planets)).toEqual({
    planets,
    connectSrc: ['https://gateway.example.com'],
    imgSrc: ['https://gateway.example.com']
  })
})
it.each(['commonjs', 'module'])('loads the dedicated entry point under native %s', async type => {
  const specifier = '@kalisio/kdk-map-common/configuration'
  const load = type === 'commonjs'
    ? `const { resolvePlanets } = require('${specifier}')`
    : `import { resolvePlanets } from '${specifier}'`
  const assertions = `
    const assert = process.getBuiltinModule('node:assert/strict')
    assert.deepEqual(resolvePlanets(), { planets: {}, connectSrc: [], imgSrc: [] })
  `
  await promisify(execFile)(process.execPath, [`--input-type=${type}`, '-e', `${load}\n${assertions}`], {
    cwd: new URL('..', import.meta.url)
  })
})
