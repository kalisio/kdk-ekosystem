---
title: core-common
description: The Kalisio Development Kit Core Common Package
---

# core-common

## Application configuration

Import the synchronous resolvers from `@kalisio/kdk-core-common/configuration` in Node.js 24. The dedicated entry point supports ESM imports and native CommonJS `require()`. Use it in API and frontend build configuration files. The separate Node.js-only export keeps Docker’s filesystem checks and other server configuration code out of the browser-facing main entry point. Resolvers read environment variables when called. Developer assertions follow the common-core mode selected at import time.

The `node` export loads `src/configuration.js` for both ESM and CommonJS. When working with linked, unbuilt dependencies that expose a `development` condition, set `NODE_OPTIONS=--conditions=development` before launching Node.js so those dependencies can also load from source. Webpack's `resolve.conditionNames` applies to modules Webpack resolves. Native Node.js uses its own conditions to load files such as `config/default.cjs`.

### `resolveEnvironment()`

Returns `{ environment, isDevelopment, isDocker }`. `environment` is the current `NODE_ENV` or `production` when unset or empty. Custom values are preserved. `isDevelopment` is true exactly when the environment is `development`. `isDocker` reflects native Node.js filesystem checks for `/.dockerenv`, Docker markers in `/proc/self/cgroup`, or Docker container mounts in `/proc/self/mountinfo`, independently of `NODE_ENV`. There are no options or required variables.

### `resolvePorts(options = {})`

Returns numeric `server` and `client` values. The server port uses the first defined value from `PORT`, `HTTPS_PORT`, `options.serverPort`, and `8081`. The client port uses the first defined value from `CLIENT_PORT`, `HTTPS_CLIENT_PORT`, `options.clientPort`, and `8080`. Unset environment variables and nullish options are skipped. The selected value must be an integer or a string of decimal digits representing an integer from 1 through 65535. An empty or invalid selected value throws a `TypeError` in every environment.

```js
const { server, client } = resolvePorts({ serverPort: 9001, clientPort: 9000 })
```

### `resolveDomain(options)`

Returns `{ host, domain, protocol }`. Supply a non-empty application `name`. With a non-empty `SUBDOMAIN`, the hostname is `${HOST || HOSTNAME || name}.${SUBDOMAIN}` and the domain is its HTTPS URL without an appended port. Otherwise the host is `localhost` and the domain is an HTTP URL with the client port in development or the server port in other environments. Local deployments call `resolvePorts(options)` and validate both ports. Remote deployments skip port resolution. The protocol is `http` or `https`.

```js
const { host, domain } = resolveDomain({ name: 'c3x-web' })
```

### `resolveKeycloak()`

Reads the `KEYCLOAK_URL` and `KEYCLOAK_REALM` variables with no options or defaults. Keycloak is optional: when `KEYCLOAK_URL` is unset or empty, the function returns an empty object, so every property below is `undefined`. Otherwise both variables are required. The URL must be absolute HTTP(S), without credentials, whitespace, backslashes, a query, or a fragment. A base path such as `/auth` is supported. The realm must be a non-empty URL path segment without whitespace, percent escapes, query or fragment delimiters, or path traversal segments. Invalid configuration throws a `TypeError` in every environment.

| Property | Value |
| --- | --- |
| `url` | `KEYCLOAK_URL` with trailing slashes removed |
| `realm` | `KEYCLOAK_REALM` |
| `issuer` | `${url}/realms/${realm}` |
| `baseUrl` | `${issuer}/protocol/openid-connect/` |
| `authorizeUrl` | `${baseUrl}auth` |
| `accessUrl` | `${baseUrl}token` |
| `profileUrl` | `${baseUrl}userinfo` |
| `logoutUrl` | `${baseUrl}logout` |
| `jwksUrl` | `${baseUrl}certs` |

### `resolveApi(options = {})`

Returns `{ prefix }`. The `prefix` option defaults to `/api` and accepts a slash-prefixed path or an empty string for a root API.

```js
const { prefix } = resolveApi({ prefix: '/api/v2' })
```

### `resolveS3(options = {})`

Returns `{ options, origin }`. Use `options` to configure the S3 service. It contains `{ s3Client, bucket, prefix }`, and the default `s3Client.signatureVersion` is `v4`.

| Option | Environment variables in priority order |
| --- | --- |
| `endpoint` | `S3_ENDPOINT` |
| `bucket` | `S3_BUCKET` |
| `prefix` | `S3_PREFIX` |
| `region` | `S3_REGION` |
| `accessKeyId` | `S3_ACCESS_KEY`, then `S3_ACCESS_KEY_ID` |
| `secretAccessKey` | `S3_SECRET_ACCESS_KEY` |

Environment variables take precedence over their corresponding options. When both the endpoint and bucket are set, `origin` is the URL origin formed by prepending the bucket name to the endpoint hostname. For example, bucket `assets` and endpoint `https://storage.example.com` yield `https://assets.storage.example.com`. When either value is missing, `origin` is `undefined`. Use the origin in whichever CSP directives the application needs.

### API configuration with CommonJS

```js
// config/default.cjs
const {
  resolvePorts,
  resolveDomain,
  resolveApi
} = require('@kalisio/kdk-core-common/configuration')

const { server: serverPort } = resolvePorts()
const { host, domain } = resolveDomain({ name: 'c3x-web' })
const { prefix: apiPath } = resolveApi()

module.exports = {
  host,
  domain,
  port: serverPort,
  apiPath
}
```

### Frontend build configuration with ESM

```js
// quasar.config.js
import {
  resolvePorts,
  resolveDomain
} from '@kalisio/kdk-core-common/configuration'

const { client: clientPort } = resolvePorts()
const { domain } = resolveDomain({ name: 'c3x-web' })

export default {
  devServer: { port: clientPort },
  build: { env: { APP_DOMAIN: domain } }
}
```
