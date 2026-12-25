import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'
import dts from 'vite-plugin-dts'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  root: command === 'serve' ? 'playground' : process.cwd(),
  resolve: {
    alias: {
      '@guillemservera/vue-drawer': resolve(__dirname, 'src/index.ts'),
    },
  },
  plugins: [
    vue(),
    dts({
      entryRoot: 'src',
      include: ['src'],
      exclude: ['tests', 'playground'],
      bundleTypes: true,
      tsconfigPath: resolve(__dirname, 'tsconfig.build.json'),
    }),
  ],
  build: {
    // Vite 6's default, which 0.3.0 was built for. Later majors raise the default and would drop older browsers.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      fileName: 'index',
      cssFileName: 'style',
      formats: ['es'],
    },
    reportCompressedSize: true,
    rolldownOptions: {
      external: ['vue'],
    },
  },
  css: {
    devSourcemap: true,
  },
}))
