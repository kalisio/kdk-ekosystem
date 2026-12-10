import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import {
  resolveEnvironment, resolvePorts, resolveDomain, resolveKeycloak, resolveApi, resolveS3
} from '@kalisio/kdk-core-common/configuration'
import * as main from '@kalisio/kdk-core-common'
import pkg from '../package.json'

vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal(),
  existsSync: vi.fn(),
  readFileSync: vi.fn()
}))

beforeEach(() => {
  for (const key of ['NODE_ENV', 'PORT', 'HTTPS_PORT', 'CLIENT_PORT', 'HTTPS_CLIENT_PORT', 'SUBDOMAIN', 'HOST', 'HOSTNAME', 'KEYCLOAK_URL', 'KEYCLOAK_REALM',
    'S3_ENDPOINT', 'S3_BUCKET', 'S3_PREFIX', 'S3_ACCESS_KEY', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_REGION']) {
    vi.stubEnv(key, undefined)
  }
  vi.mocked(existsSync).mockReturnValue(false)
  vi.mocked(readFileSync).mockImplementation(() => { throw new Error('File unavailable') })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('resolveEnvironment', () => {
  it('defaults to production independently of Docker', () => {
    vi.mocked(existsSync).mockReturnValue(true)
    expect(resolveEnvironment()).toEqual({ environment: 'production', isDevelopment: false, isDocker: true })
  })
  it.each(['development', 'test', 'production', 'staging', ''])('preserves %s with either Docker result', environment => {
    vi.stubEnv('NODE_ENV', environment)
    expect(resolveEnvironment()).toEqual({ environment: environment || 'production', isDevelopment: environment === 'development', isDocker: false })
    vi.mocked(existsSync).mockReturnValue(true)
    expect(resolveEnvironment()).toEqual({ environment: environment || 'production', isDevelopment: environment === 'development', isDocker: true })
  })
  it.each([
    ['docker', '', true],
    ['other', '/docker/containers/id', true],
    ['other', 'other', false]
  ])('checks cgroup %j and mountinfo %j when the marker is absent', (cgroup, mountinfo, detected) => {
    vi.mocked(readFileSync).mockImplementation(path => ({
      '/proc/self/cgroup': cgroup,
      '/proc/self/mountinfo': mountinfo
    })[path])
    expect(resolveEnvironment().isDocker).toBe(detected)
  })
})

describe('resolvePorts', () => {
  it('uses the KDK defaults', () => {
    expect(resolvePorts()).toEqual({ server: 8081, client: 8080 })
  })
  it('accepts option defaults and prefers environment variables', () => {
    const options = Object.freeze({ serverPort: 9001, clientPort: 9000 })
    expect(resolvePorts(options)).toEqual({ server: 9001, client: 9000 })
    vi.stubEnv('HTTPS_PORT', '9443')
    vi.stubEnv('HTTPS_CLIENT_PORT', '8443')
    expect(resolvePorts(options)).toEqual({ server: 9443, client: 8443 })
    vi.stubEnv('PORT', '65535')
    vi.stubEnv('CLIENT_PORT', '1')
    expect(resolvePorts(options)).toEqual({ server: 65535, client: 1 })
  })
  it.each(['', 'abc', '8080.5', '65536', '0', '-1', 'Infinity'])('rejects invalid PORT %j in production', value => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('HTTPS_PORT', '8443')
    vi.stubEnv('PORT', value)
    expect(() => resolvePorts()).toThrow(/PORT must be an integer/)
  })
  it('rejects invalid CLIENT_PORT and invalid defaults', () => {
    expect(() => resolvePorts({ serverPort: 9000.5 })).toThrow(/PORT/)
    expect(resolvePorts({ serverPort: '09001', clientPort: null })).toEqual({ server: 9001, client: 8080 })
    expect(() => resolvePorts({ clientPort: false })).toThrow(/CLIENT_PORT/)
    vi.stubEnv('CLIENT_PORT', 'oops')
    expect(() => resolvePorts({ clientPort: 9000 })).toThrow(/CLIENT_PORT/)
    expect(() => resolvePorts(null)).toThrow(/options/)
  })
})

describe('resolveDomain', () => {
  it('uses the local client port in development', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CLIENT_PORT', '9000')
    vi.stubEnv('HOST', 'ignored')
    vi.mocked(existsSync).mockReturnValue(true)
    expect(resolveDomain({ name: 'c3x-web' })).toEqual({
      host: 'localhost', domain: 'http://localhost:9000', protocol: 'http'
    })
  })
  it('uses the local server port outside development', () => {
    expect(resolveDomain({ name: 'c3x-web' })).toEqual({
      host: 'localhost', domain: 'http://localhost:8081', protocol: 'http'
    })
    expect(resolveDomain({ name: 'c3x-web', serverPort: 9001 }).domain).toBe('http://localhost:9001')
    expect(() => resolveDomain()).toThrow(/options/)
    expect(() => resolveDomain({ name: ' ' })).toThrow(/application name/)
  })
  it('uses the application name or HOST for remote HTTPS deployments without validating ports', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('PORT', 'invalid')
    vi.stubEnv('SUBDOMAIN', 'example.com')
    expect(resolveDomain({ name: 'c3x-web' })).toEqual({
      host: 'c3x-web.example.com', domain: 'https://c3x-web.example.com', protocol: 'https'
    })
    vi.stubEnv('HOSTNAME', 'fallback')
    expect(resolveDomain({ name: 'c3x-web' }).host).toBe('fallback.example.com')
    vi.stubEnv('HOST', 'custom')
    expect(resolveDomain({ name: 'c3x-web' })).toEqual({
      host: 'custom.example.com', domain: 'https://custom.example.com', protocol: 'https'
    })
  })
})

describe('resolveKeycloak', () => {
  it.each([undefined, ''])('resolves no endpoint when KEYCLOAK_URL is not set %j', value => {
    vi.stubEnv('KEYCLOAK_URL', value)
    vi.stubEnv('KEYCLOAK_REALM', 'main')
    expect(resolveKeycloak()).toEqual({})
    vi.stubEnv('KEYCLOAK_REALM', undefined)
    expect(resolveKeycloak()).toEqual({})
  })
  it.each([' ', 'not-a-url', 'ftp://example.com', 'https:///example.com',
    'https://user:pass@example.com', 'https://:pass@example.com', 'https://example.com:bad', 'https://example.com?', 'https://example.com#fragment'
  ])('rejects invalid KEYCLOAK_URL %j', value => {
    vi.stubEnv('KEYCLOAK_URL', value)
    vi.stubEnv('KEYCLOAK_REALM', 'main')
    expect(() => resolveKeycloak()).toThrow(/KEYCLOAK_URL/)
  })
  it.each([undefined, '', ' ', 'main realm', '../main', '.', '..', 'main?foo', 'main#foo', 'a%2fb'])('rejects invalid or missing KEYCLOAK_REALM %j', value => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('KEYCLOAK_URL', 'https://example.com')
    vi.stubEnv('KEYCLOAK_REALM', value)
    expect(() => resolveKeycloak()).toThrow(/KEYCLOAK_REALM/)
  })
  it.each(['', '/', '///'])('generates all endpoints with trailing slash suffix %j', suffix => {
    const url = 'https://example.com/auth'
    const issuer = url + '/realms/main'
    const baseUrl = issuer + '/protocol/openid-connect/'
    vi.stubEnv('KEYCLOAK_URL', url + suffix)
    vi.stubEnv('KEYCLOAK_REALM', 'main')
    expect(resolveKeycloak()).toEqual({
      url,
      realm: 'main',
      issuer,
      baseUrl,
      authorizeUrl: baseUrl + 'auth',
      accessUrl: baseUrl + 'token',
      profileUrl: baseUrl + 'userinfo',
      logoutUrl: baseUrl + 'logout',
      jwksUrl: baseUrl + 'certs'
    })
  })
})

describe('resolveApi', () => {
  it('defaults to /api', () => {
    expect(resolveApi()).toEqual({ prefix: '/api' })
  })
  it('accepts the root API path and rejects invalid prefixes', () => {
    expect(resolveApi({ prefix: '' }).prefix).toBe('')
    expect(resolveApi({ prefix: '/v2' }).prefix).toBe('/v2')
    expect(() => resolveApi({ prefix: 'v2' })).toThrow(/prefix/)
    expect(() => resolveApi({ prefix: 1 })).toThrow(/prefix/)
    expect(() => resolveApi(null)).toThrow(/options/)
  })
})
describe('resolveS3', () => {
  it('returns service options and the bucket origin', () => {
    vi.stubEnv('S3_ENDPOINT', 'https://storage.example.com:9443/path')
    vi.stubEnv('S3_BUCKET', 'assets')
    vi.stubEnv('S3_ACCESS_KEY_ID', 'env-key')
    const origin = 'https://assets.storage.example.com:9443'

    expect(resolveS3({
      endpoint: 'https://fallback.example.com',
      bucket: 'fallback',
      prefix: 'uploads',
      region: 'eu-west-1',
      accessKeyId: 'option-key',
      secretAccessKey: 'option-secret'
    })).toEqual({
      options: {
        s3Client: {
          credentials: { accessKeyId: 'env-key', secretAccessKey: 'option-secret' },
          endpoint: 'https://storage.example.com:9443/path',
          region: 'eu-west-1',
          signatureVersion: 'v4'
        },
        bucket: 'assets',
        prefix: 'uploads'
      },
      origin
    })
  })

  it.each([{ endpoint: 'https://storage.example.com' }, { bucket: 'assets' }])(
    'returns an undefined origin when the endpoint or bucket is missing (%j)',
    options => {
      expect(resolveS3(options)).toHaveProperty('origin', undefined)
    }
  )
})

it('validates only the requested section', () => {
  vi.stubEnv('PORT', 'invalid')
  vi.stubEnv('KEYCLOAK_URL', 'invalid')
  expect(resolveEnvironment().environment).toBe('production')
  expect(resolveApi().prefix).toBe('/api')
  vi.stubEnv('KEYCLOAK_URL', 'http://localhost:8082')
  vi.stubEnv('KEYCLOAK_REALM', 'main')
  expect(resolveKeycloak().issuer).toBe('http://localhost:8082/realms/main')
})
it('keeps configuration utilities out of the main entry point', async () => {
  const configuration = await import('@kalisio/kdk-core-common/configuration')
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
  const specifier = '@kalisio/kdk-core-common/configuration'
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
  const specifier = '@kalisio/kdk-core-common/configuration'
  const load = type === 'commonjs'
    ? 'const api = require(\'./test/fixtures/default.cjs\')'
    : `import * as api from '${specifier}'`
  const assertions = `
    const assert = process.getBuiltinModule('node:assert/strict')
    assert.deepEqual(Object.keys(api).sort(), [
      'resolveApi', 'resolveDomain', 'resolveEnvironment', 'resolveKeycloak',
      'resolvePorts', 'resolveS3', 'resolveWebPush'
    ])
    assert.deepEqual(api.resolveApi(), { prefix: '/api' })
    assert.deepEqual(api.resolvePorts(), { server: 9001, client: 9000 })
    process.env.NODE_ENV = 'development'
    assert.equal(api.resolveEnvironment().isDevelopment, true)
    assert.equal(api.resolveDomain({ name: 'app' }).domain, 'http://localhost:9000')
    process.env.NODE_ENV = 'production'
    assert.equal(api.resolveDomain({ name: 'app' }).domain, 'http://localhost:9001')
    process.env.PORT = 'invalid'
    assert.throws(() => api.resolvePorts(), TypeError)
  `
  const execution = promisify(execFile)(process.execPath, [`--input-type=${type}`, '-e', `${load}\n${assertions}`], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env,
      NODE_OPTIONS: '--conditions=development',
      PORT: '9001',
      SUBDOMAIN: '',
      CLIENT_PORT: '9000'
    }
  })
  await execution
  expect(execution.child.exitCode).toBe(0)
})
