import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

export default async function buildViewer() {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const dist = await mkdtemp(path.join(tmpdir(), 'bugcast-playwright-'))
  const cleanup = () => rm(dist, { recursive: true, force: true })
  try {
    await build({
      root,
      configFile: path.join(root, 'vite.config.ts'),
      define: {
        'import.meta.env.VITE_API_URL': JSON.stringify(''),
        'import.meta.env.VITE_WS_URL': JSON.stringify('/ws/live'),
      },
      build: { outDir: dist, emptyOutDir: false },
    })
    process.env.QA_VIEWER_DIST = dist
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}
