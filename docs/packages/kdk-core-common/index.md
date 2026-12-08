---
title: core-common
description: The Kalisio Development Kit Core Common Package
---

# core-common

## Application configuration

Import the synchronous resolvers from `@kalisio/kdk-core-common/configuration` in Node.js 24. The dedicated entry point supports ESM imports and native CommonJS `require()`. Use it in API and frontend build configuration files. The separate Node.js-only export keeps Docker’s filesystem checks and other server configuration code out of the browser-facing main entry point. Resolvers read environment variables when called. Developer assertions follow the common-core mode selected at import time.

The `import` and `require` conditions select the built ESM (`dist/configuration.mjs`) and CommonJS (`dist/configuration.cjs`) files respectively. When working with local, unbuilt packages, set this environment variable before launching the process that loads your configuration:

```bash
export NODE_OPTIONS=--conditions=development
```

The `development` condition takes precedence and selects `src/configuration.js` for both ESM and CommonJS. Node applies the condition to transitive dependencies as well, so linked dependencies with a `development` export can also load from source. Webpack's `resolve.conditionNames` applies only to modules Webpack resolves. Native Node.js loads files such as `config/default.cjs` using its own conditions.

### `resolveEnvironment()`

Returns `{ environment, isDevelopment, isDocker }`. `environment` is the current `NODE_ENV` or `production` when unset or empty. Custom values are preserved. `isDevelopment` is true exactly when the environment is `development`. `isDocker` reflects native Node.js filesystem checks for `/.dockerenv`, Docker markers in `/proc/self/cgroup`, or Docker container mounts in `/proc/self/mountinfo`, independently of `NODE_ENV`. There are no options or required variables.

### `resolvePorts(options = {})`

Returns numeric `serverPort` and `clientPort` values. The server port uses the first defined value from `PORT`, `HTTPS_PORT`, `options.serverPort`, and `8081`. The client port uses the first defined value from `CLIENT_PORT`, `HTTPS_CLIENT_PORT`, `options.clientPort`, and `8080`. Unset environment variables and nullish options are skipped. The selected value must be an integer or a string of decimal digits representing an integer from 1 through 65535. An empty or invalid selected value throws a `TypeError` in every environment.

```js
const { serverPort, clientPort } = resolvePorts({ serverPort: 9001, clientPort: 9000 })
```

### `resolveDomain(options)`

Returns `{ host, domain, protocol }`. Supply a non-empty application `name`. With a non-empty `SUBDOMAIN`, the hostname is `${HOST || HOSTNAME || name}.${SUBDOMAIN}` and the domain is its HTTPS URL without an appended port. Otherwise the host is `localhost` and the domain is an HTTP URL with the client port in development or the server port in other environments. Local deployments call `resolvePorts(options)` and validate both ports. Remote deployments skip port resolution. The protocol is `http` or `https`.

```js
const { host, domain } = resolveDomain({ name: 'c3x-web' })
```

### `resolveKeycloak()`

Reads the required `KEYCLOAK_URL` and `KEYCLOAK_REALM` variables with no options or defaults. The URL must be absolute HTTP(S), without credentials, whitespace, backslashes, a query, or a fragment. A base path such as `/auth` is supported. The realm must be a non-empty URL path segment without whitespace, percent escapes, query or fragment delimiters, or path traversal segments. Invalid configuration throws a `TypeError` in every environment.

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

Returns `{ apiPrefix, apiLimiter }`. The `apiPrefix` option defaults to `/api` and accepts a slash-prefixed path or an empty string for a root API. `apiLimiter` defaults to `null` (disabled) and accepts a plain object with the application's HTTP and WebSocket limiter settings. The resolver does not read environment variables. Path and option types are developer contracts. The resolver copies limiter settings and preserves callback references.

```js
const api = resolveApi({
  apiPrefix: '/api/v2',
  apiLimiter: {
    http: { windowMs: 60_000, max: 120 },
    websocket: { interval: 60_000, tokensPerInterval: 120 }
  }
})
```

### API configuration with CommonJS

```js
// config/default.cjs
const {
  resolvePorts,
  resolveDomain,
  resolveApi
} = require('@kalisio/kdk-core-common/configuration')

const { serverPort } = resolvePorts()
const { host, domain } = resolveDomain({ name: 'c3x-web' })
const { apiPrefix, apiLimiter } = resolveApi()

module.exports = {
  host,
  domain,
  port: serverPort,
  apiPath: apiPrefix,
  apiLimiter
}
```

### Frontend build configuration with ESM

```js
// quasar.config.js
import {
  resolvePorts,
  resolveDomain
} from '@kalisio/kdk-core-common/configuration'

const { clientPort } = resolvePorts()
const { domain } = resolveDomain({ name: 'c3x-web' })

export default {
  devServer: { port: clientPort },
  build: { env: { APP_DOMAIN: domain } }
}
```
