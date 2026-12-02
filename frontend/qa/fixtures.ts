import { expect, test as base } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const python = path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')

export const test = base.extend<{ seedTicks: number; startClock: () => Promise<void> }>({
  seedTicks: [0, { option: true }],
  baseURL: async ({ seedTicks }, provide, testInfo) => {
    const child = spawn(python, [
      path.join(root, 'frontend/qa/serve.py'), testInfo.outputPath('career.sqlite'), String(seedTicks),
    ], { windowsHide: true, stdio: 'pipe' })
    let diagnostics = ''
    child.stderr.setEncoding('utf8').on('data', line => { diagnostics += line })
    const closed = once(child, 'close')
    const output = createInterface({ input: child.stdout })
    try {
      const address = await Promise.race([
        once(output, 'line').then(([line]) => String(line)),
        closed.then(([code]) => { throw new Error(`QA server exited (${code}).\n${diagnostics}`) }),
      ])
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(address)) throw new Error(`Invalid QA server address: ${address}`)
      await provide(address)
    } finally {
      child.stdin.end()
      output.close()
      await closed
      if (diagnostics && testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach('backend.log', { body: diagnostics, contentType: 'text/plain' })
      }
    }
  },
  startClock: async ({ request }, provide) => {
    await provide(async () => {
      const response = await request.post('/__qa/start')
      await expect(response).toBeOK()
      expect(await response.json()).toEqual({ started: true })
    })
  },
})

export { expect }
