import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { defineConfig, mergeConfig } from 'vitest/config'
import { baseConfig } from '../../vitest.base-config.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default mergeConfig(baseConfig, defineConfig({
  root: __dirname,
  // Linked packages (quasar-core) must use the same copies as kdk-core-ui
  resolve: {
    dedupe: ['quasar', 'vue', 'vue-i18n']
  },
  test: {
    name: 'kdk-core-ui',
    environment: 'happy-dom'
  }
}))
