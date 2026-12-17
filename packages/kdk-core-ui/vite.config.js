import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { baseConfig } from '../../vite.base-config.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default mergeConfig(baseConfig, defineConfig({
  root: __dirname,
  plugins: [
    vue()
  ],
  build: {
    lib: {
      entry: {
        index: path.resolve(__dirname, 'src/index.js'),
        setup: path.resolve(__dirname, 'src/setup.js')
      }
    },
    rolldownOptions: {
      // 'config' is an alias resolved by the consuming app
      external: ['config']
    }
  }
}))
