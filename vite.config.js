import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: 'app',
  build: {
    assetsInlineLimit: 0,
    modulePreload: { polyfill:false },
    license: {fileName:'licenses.txt'},
  },
})
