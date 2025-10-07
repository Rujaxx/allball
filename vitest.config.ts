const { defineConfig } = require('vitest/config')
import vitePluginRequire from 'vite-plugin-require'

export default defineConfig({
  test: {
    globals: true,
    globalSetup: "./src/common/testDb/globalSetup",
  },
  plugins: [vitePluginRequire()],
})