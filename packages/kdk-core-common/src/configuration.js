import { existsSync, readFileSync } from 'node:fs'
import { assert, ensure, is } from '@kalisio/common-core/predicates'
import { cast } from '@kalisio/common-core/utilities'

function fileContains (path, value) {
  try {
    return readFileSync(path, 'utf8').includes(value)
  } catch {
    return false
  }
}

function isDocker () {
  return existsSync('/.dockerenv') ||
    fileContains('/proc/self/cgroup', 'docker') ||
    fileContains('/proc/self/mountinfo', '/docker/containers/')
}

function isDevelopment () {
  return process.env.NODE_ENV === 'development'
}

export function resolveEnvironment () {
  return {
    environment: process.env.NODE_ENV || 'production',
    isDevelopment: isDevelopment(),
    isDocker: isDocker()
  }
}

export function resolvePorts (options = {}) {
  assert.that(options, is.plainObject, 'Port options must be a plain object')
  const serverPort = process.env.PORT ?? process.env.HTTPS_PORT ?? options.serverPort ?? 8081
  const clientPort = process.env.CLIENT_PORT ?? process.env.HTTPS_CLIENT_PORT ?? options.clientPort ?? 8080
  const validPort = value => {
    if (!is.number(value) && !(is.string(value) && /^\d+$/.test(value))) return false
    const port = Number(value)
    return Number.isInteger(port) && is.inRange(port, 1, 65535)
  }
  ensure.all([
    { value: serverPort, validator: validPort, message: 'PORT must be an integer from 1 to 65535' },
    { value: clientPort, validator: validPort, message: 'CLIENT_PORT must be an integer from 1 to 65535' }
  ])
  return { server: cast.integer(serverPort), client: cast.integer(clientPort) }
}

export function resolveDomain (options) {
  assert.that(options, is.plainObject, 'Domain options must be a plain object')
  assert.that(options.name, is.nonEmptyString, 'Domain options require an application name')
  const subdomain = process.env.SUBDOMAIN
  if (subdomain) {
    const host = `${process.env.HOST || process.env.HOSTNAME || options.name}.${subdomain}`
    return { host, domain: `https://${host}`, protocol: 'https' }
  }
  const { client, server } = resolvePorts(options)
  const port = isDevelopment() ? client : server
  return { host: 'localhost', domain: `http://localhost:${port}`, protocol: 'http' }
}

export function resolveApi (options = {}) {
  assert.that(options, is.plainObject, 'API options must be a plain object')
  const { prefix = '/api' } = options
  assert.that(prefix, value => is.string(value) && (value === '' || value.startsWith('/')),
    'prefix must be empty or start with /')
  return { prefix }
}

export function resolveKeycloak () {
  const rawUrl = process.env.KEYCLOAK_URL
  if (rawUrl === undefined || rawUrl === '') return {}
  const realm = process.env.KEYCLOAK_REALM
  ensure.that(rawUrl, value => /^https?:\/\/[^/]/i.test(value) && is.url(value, ['http:', 'https:']),
    'KEYCLOAK_URL must be an absolute HTTP(S) URL')
  const parsed = new URL(rawUrl)
  ensure.that(rawUrl, value => !/[\s\\?#]/u.test(value) && !parsed.username && !parsed.password,
    'KEYCLOAK_URL cannot contain whitespace, backslashes, credentials, a query or a fragment')
  ensure.that(realm, value => is.safePathSegment(value) && !/[\s%?#]/u.test(value),
    'KEYCLOAK_REALM must be a non-empty URL path segment')
  let end = rawUrl.length
  while (rawUrl[end - 1] === '/') end--
  const url = rawUrl.slice(0, end)
  const issuer = `${url}/realms/${realm}`
  const baseUrl = `${issuer}/protocol/openid-connect/`
  return {
    url,
    realm,
    issuer,
    baseUrl,
    authorizeUrl: `${baseUrl}auth`,
    accessUrl: `${baseUrl}token`,
    profileUrl: `${baseUrl}userinfo`,
    logoutUrl: `${baseUrl}logout`,
    jwksUrl: `${baseUrl}certs`
  }
}

export function resolveS3 (options = {}) {
  assert.that(options, is.plainObject, 'S3 options must be a plain object')
  const endpoint = process.env.S3_ENDPOINT ?? options.endpoint
  const bucket = process.env.S3_BUCKET ?? options.bucket
  const prefix = process.env.S3_PREFIX ?? options.prefix
  const bucketEndpoint = endpoint && bucket ? new URL(endpoint) : undefined
  if (bucketEndpoint) bucketEndpoint.hostname = `${bucket}.${bucketEndpoint.hostname}`
  return {
    options: {
      s3Client: {
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY ?? process.env.S3_ACCESS_KEY_ID ?? options.accessKeyId,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? options.secretAccessKey
        },
        endpoint,
        region: process.env.S3_REGION ?? options.region,
        signatureVersion: options.signatureVersion ?? 'v4'
      },
      bucket,
      prefix
    },
    origin: bucketEndpoint?.origin
  }
}

export function resolveWebPush (options = {}) {
  assert.that(options, is.plainObject, 'WebPush options must be a plain object')
  return {
    vapidDetails: {
      subject: process.env.VAPID_SUBJECT ?? options.subject,
      publicKey: process.env.VAPID_PUBLIC_KEY ?? options.publicKey,
      privateKey: process.env.VAPID_PRIVATE_KEY ?? options.privateKey
    },
    disallowExternalPush: options.disallowExternalPush ?? true
  }
}
