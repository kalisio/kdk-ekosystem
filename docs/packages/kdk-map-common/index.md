---
title: kdk-map-common
description: The Kalisio Development Kit Map Common Package
---

# kdk-map-common

## Installation

```bash
pnpm add @kalisio/kdk-map-common
```

## Application configuration

The synchronous `resolvePlanets()` resolver is available from `@kalisio/kdk-map-common/configuration` in Node.js 24, with ESM imports or native CommonJS `require()`. Use this Node.js-only entry point in API or frontend build configuration. The separate export keeps deployment configuration out of the browser-facing main entry point.

The `import` and `require` conditions select the built ESM (`dist/configuration.mjs`) and CommonJS (`dist/configuration.cjs`) files respectively. When working with local, unbuilt packages, set this environment variable before launching the process that loads your configuration:

```bash
export NODE_OPTIONS=--conditions=development
```

The `development` condition takes precedence and selects `src/configuration.js` for both ESM and CommonJS. Node applies the condition to transitive dependencies as well, so linked dependencies with a `development` export can also load from source. Webpack's `resolve.conditionNames` applies only to modules Webpack resolves. Native Node.js loads files such as `config/default.cjs` using its own conditions.

### `resolvePlanets(planets = {})`

Pass a plain object keyed by Planet name. Each definition can have an HTTP(S) `domain` and `gateway` URL. The resolver reads no environment variables. Set any application-specific environment values when you build the definitions.

The resolver returns `planets` and `csp`.

- `planets`, a copy of the input definitions, including any extra properties.
- `csp.connectSrc`, an array containing Planet HTTP(S) domain URLs, their WebSocket equivalents, and HTTP(S) gateway URLs. Domain schemes map from `http:` to `ws:` and from `https:` to `wss:`.
- `csp.imgSrc`, an array containing the gateway URLs.

Missing, empty, and unusable URLs are skipped when constructing the source lists. Source URLs must form a single CSP token, so literal whitespace, semicolons, and commas must be percent-encoded. Sources are deduplicated in encounter order and the definitions are left untouched. With no definitions, the resolver returns an empty object and two empty arrays.

### Resolve Planet sources from environment values

```js
// config/default.cjs
const { resolvePlanets } =
  require('@kalisio/kdk-map-common/configuration')

const { planets, csp } = resolvePlanets({
  'irsn-planet': {
    domain: process.env.IRSN_PLANET_KANO_URL,
    gateway: process.env.IRSN_PLANET_GATEWAY_URL
  }
})

module.exports = { planets, csp }
```

### Frontend build configuration with ESM

```js
// quasar.config.js
import { resolvePlanets } from '@kalisio/kdk-map-common/configuration'

const { planets } = resolvePlanets({
  primary: {
    domain: process.env.PLANET_URL,
    gateway: process.env.PLANET_GATEWAY_URL
  }
})

export default {
  build: { env: { PLANETS: JSON.stringify(planets) } }
}
```
