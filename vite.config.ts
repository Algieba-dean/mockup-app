import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-fonts',
      enforce: 'pre',
      transform(css, id) {
        // Keep the family names already stored in users' canvas drafts.
        if (id.includes('/@fontsource-variable/') && id.endsWith('.css')) {
          return css.replaceAll(" Variable';", "';")
        }
      },
      generateBundle() {
        const root = 'node_modules/@fontsource-variable'
        for (const family of readdirSync(root)) {
          this.emitFile({
            type: 'asset',
            fileName: `licenses/${family}.txt`,
            source: readFileSync(join(root, family, 'LICENSE')),
          })
        }
      },
    },
    {
      name: 'offline-assets',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) return
        const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
          .filter(file => /\.(html|js|css|woff2|jpg|svg|png)$/.test(file) && file !== 'sw.js')
          .sort()
        const urls = files.map(file => '/' + file.replaceAll('\\', '/'))
        const worker = readFileSync('src/offline-worker.js', 'utf8')
        const hash = createHash('sha256').update(worker).update(JSON.stringify(urls))
        for (const file of files) hash.update(readFileSync(join(dir, file)))
        writeFileSync(join(dir, 'sw.js'),
          `const version = "${hash.digest('hex')}"\nconst assets = ${JSON.stringify(urls)}\n${worker}`)
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'fabric', test: /node_modules[\\/]fabric[\\/]/ }] },
      },
    },
  },
})
