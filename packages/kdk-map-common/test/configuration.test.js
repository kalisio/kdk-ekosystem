import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, expect, it, vi } from 'vitest'
import { resolvePlanets } from '@kalisio/kdk-map-common/configuration'
import * as main from '@kalisio/kdk-map-common'
import pkg from '../package.json'

afterEach(() => vi.unstubAllEnvs())
it('accepts empty Planet definitions without loading unrelated configuration', () => {
  vi.stubEnv('KEYCLOAK_URL', 'invalid')
  vi.stubEnv('PORT', 'invalid')
  expect(resolvePlanets()).toEqual({ planets: {}, csp: { connectSrc: [], imgSrc: [] } })
  expect(resolvePlanets({})).toEqual(resolvePlanets())
  expect(() => resolvePlanets([])).toThrow(/Planet definitions/)
})
it('converts an HTTP Planet domain to a WebSocket source and includes the gateway', () => {
  const planets = { local: { domain: 'http://localhost:8080', gateway: 'http://localhost:8081' } }
  expect(resolvePlanets(planets)).toEqual({
    planets,
    csp: {
      connectSrc: ['http://localhost:8080', 'ws://localhost:8080', 'http://localhost:8081'],
      imgSrc: ['http://localhost:8081']
    }
  })
})
it('deduplicates sources for multiple Planets', () => {
  vi.stubEnv('IRSN_PLANET_KANO_URL', 'https://planet.example.com:8443/path/')
  vi.stubEnv('IRSN_PLANET_GATEWAY_URL', 'https://gateway.example.com')
  const planet = Object.freeze({ domain: process.env.IRSN_PLANET_KANO_URL, gateway: process.env.IRSN_PLANET_GATEWAY_URL })
  const planets = Object.freeze({ 'irsn-planet': planet, duplicate: planet, other: { domain: 'https://other.example.com' } })
  const result = resolvePlanets(planets)
  const { connectSrc, imgSrc } = result.csp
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
    csp: {
      connectSrc: ['https://gateway.example.com'],
      imgSrc: ['https://gateway.example.com']
    }
  })
})
it('keeps configuration utilities out of the main entry point', async () => {
  const configuration = await import('@kalisio/kdk-map-common/configuration')
  for (const name of Object.keys(configuration)) {
    expect(main).not.toHaveProperty(name)
  }
})
it('publishes the same export subpaths as the workspace manifest', () => {
  // pnpm replaces exports with publishConfig.exports when packing
  expect(Object.keys(pkg.publishConfig.exports)).toEqual(Object.keys(pkg.exports))
})
it.each([
  ['module', ''],
  ['commonjs', ''],
  ['module', '--conditions=development'],
  ['commonjs', '--conditions=development']
])('resolves the configuration to source in native Node.js using %s (NODE_OPTIONS=%j)', async (type, nodeOptions) => {
  // Resolution only: loading would also require dependencies to be built
  const specifier = '@kalisio/kdk-map-common/configuration'
  const resolved = type === 'commonjs'
    ? `require.resolve('${specifier}')`
    : `process.getBuiltinModule('node:url').fileURLToPath(import.meta.resolve('${specifier}'))`
  const expected = fileURLToPath(new URL('../src/configuration.js', import.meta.url))
  const script = `process.getBuiltinModule('node:assert/strict').equal(${resolved}, ${JSON.stringify(expected)})`
  const execution = promisify(execFile)(process.execPath, [`--input-type=${type}`, '-e', script], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NODE_OPTIONS: nodeOptions }
  })
  await execution
  expect(execution.child.exitCode).toBe(0)
})
it.each(['module', 'commonjs'])('loads the configuration in native Node.js using %s', async type => {
  // Workspace dependencies may be linked without a build, so load them from source
  const specifier = '@kalisio/kdk-map-common/configuration'
  const load = type === 'commonjs'
    ? 'const api = require(\'./test/fixtures/default.cjs\')'
    : `import * as api from '${specifier}'`
  const assertions = `
    const assert = process.getBuiltinModule('node:assert/strict')
    assert.deepEqual(Object.keys(api), ['resolvePlanets'])
    assert.deepEqual(api.resolvePlanets(), { planets: {}, csp: { connectSrc: [], imgSrc: [] } })
  `
  const execution = promisify(execFile)(process.execPath, [`--input-type=${type}`, '-e', `${load}\n${assertions}`], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NODE_OPTIONS: '--conditions=development' }
  })
  await execution
  expect(execution.child.exitCode).toBe(0)
})
it('applies the development condition to a transitive workspace dependency', async () => {
  const script = `
    const assert = require('node:assert/strict')
    const { registerHooks } = require('node:module')
    let coreURL
    const hooks = registerHooks({
      resolve (specifier, context, nextResolve) {
        const result = nextResolve(specifier, context)
        if (specifier === '@kalisio/kdk-core-common') coreURL = result.url
        return result
      }
    })
    require('@kalisio/kdk-map-common')
    hooks.deregister()
    assert.ok(coreURL.endsWith('/kdk-core-common/src/index.js'), coreURL)
  `
  const execution = promisify(execFile)(process.execPath, ['--input-type=commonjs', '-e', script], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NODE_OPTIONS: '--conditions=development' }
  })
  await execution
  expect(execution.child.exitCode).toBe(0)
})
