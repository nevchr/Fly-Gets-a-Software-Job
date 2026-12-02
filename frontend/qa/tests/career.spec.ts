import type { APIRequestContext, Page, WebSocketRoute } from '@playwright/test'
import type { Job, SimulationEvent } from '../../src/types/simulation'
import { expect, test } from '../fixtures'

const chat = (page: Page) => page.getByRole('region', { name: 'BUG CHAT' })

async function currentJob(request: APIRequestContext): Promise<Job> {
  const response = await request.get('/api/current-job')
  await expect(response).toBeOK()
  const job = await response.json()
  expect(job).toMatchObject({ id: 1, company_name: expect.any(String), title: expect.any(String) })
  return job
}

async function joinBroadcast(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Fly Gets a Software Job' })).toBeVisible()
  await expect(page.getByText('ON AIR', { exact: true })).toBeVisible()
}

test.describe('first listing', () => {
  test.use({ seedTicks: 1 })

  test('a viewer follows the first application through an accepted offer', { tag: '@smoke' },
    async ({ page, request, startClock }) => {
      const job = await currentJob(request)
      await joinBroadcast(page)
      const firstJob = chat(page).getByRole('article').filter({ hasText: job.company_name })
      await expect(firstJob.getByText('JOB FOUND', { exact: true })).toBeVisible()
      await expect(firstJob).toContainText(job.title)
      await startClock()

      for (const milestone of ['APPLICATION SENT', 'OFFER ACCEPTED']) {
        await expect(firstJob.getByText(milestone, { exact: true }).first()).toBeVisible()
      }
    })
})

test('a dropped live connection reconnects and delivers new events', async ({ page, startClock }) => {
  let firstSocket: WebSocketRoute | undefined
  await page.routeWebSocket('**/ws/live', socket => {
    socket.connectToServer()
    firstSocket ??= socket
  })
  await joinBroadcast(page)
  await expect(chat(page).getByText(/The feed is quiet/)).toBeVisible()
  await firstSocket!.close({ code: 1012, reason: 'QA service restart' })
  await expect(page.getByLabel('Reconnecting', { exact: true })).toBeVisible()
  await expect(page.getByText('ON AIR', { exact: true })).toBeVisible()
  await startClock()
  await expect(chat(page).getByText('JOB FOUND', { exact: true }).first()).toBeVisible()
})

test.describe('submitted application', () => {
  test.use({ seedTicks: 3 })

  test('refresh preserves the active job, event history and simulation tick', async ({ page, request }) => {
    const job = await currentJob(request)
    expect(job.status).toBe('applied')
    await joinBroadcast(page)
    const step = page.locator('section').filter({ has: page.getByRole('heading', { name: 'CURRENT STEP' }) })
    async function expectSavedApplication() {
      await expect(step.getByText(job.company_name, { exact: true })).toBeVisible()
      await expect(step.getByText(job.title, { exact: true })).toBeVisible()
      await expect(chat(page).getByRole('article').first()).toContainText('APPLICATION SENT')
      await expect(chat(page).getByRole('article').first()).toContainText(job.company_name)
      await expect(page.getByText('SIMULATION TICK 000003', { exact: true })).toBeVisible()
    }
    await expectSavedApplication()
    await page.reload()
    await expectSavedApplication()
  })

  test('career stats count a submitted application before any offer', async ({ page }) => {
    await joinBroadcast(page)
    await expect(chat(page).getByText('APPLICATION SENT', { exact: true })).toBeVisible()
    // The existing tiles group a visible label and a strong numeric value.
    const count = (label: string) => page.getByText(label, { exact: true }).locator('..').getByRole('strong')
    await expect(count('APPLICATIONS'), 'One submitted application must be counted').toHaveText('1')
    await expect(count('OFFERS')).toHaveText('0')
  })

  test('history rejects out-of-range limits and serves the latest events', async ({ request }) => {
    for (const limit of [0, 501]) {
      const rejected = await request.get(`/api/events?limit=${limit}`)
      expect(rejected.status()).toBe(422)
      expect((await rejected.json()).detail).toEqual([
        expect.objectContaining({ loc: ['query', 'limit'] }),
      ])
    }
    const valid = await request.get('/api/events?limit=2')
    await expect(valid).toBeOK()
    const events: SimulationEvent[] = await valid.json()
    expect(events.map(event => event.type)).toEqual(['APPLICATION_SENT', 'JOB_VIEWED'])
    expect(events[0].id).toBeGreaterThan(events[1].id)
  })
})

test.describe('completed technical interview', () => {
  test.use({ seedTicks: 7 })

  test('technical accuracy shows the first answered question in its category', async ({ page }) => {
    await joinBroadcast(page)
    await expect(chat(page).getByText('TECHNICAL ANSWERED', { exact: true })).toBeVisible()
    const accuracy = page.locator('section').filter({ has: page.getByRole('heading', { name: 'TECHNICAL ACCURACY' }) })
    await expect(accuracy.getByText('100%', { exact: true })).toBeVisible()
    const category = accuracy.getByText('linked lists', { exact: true }).locator('..')
    await expect(category.getByText('1/1', { exact: true })).toBeVisible()
  })

  test('a failed initial API read recovers on refresh', { tag: '@smoke' }, async ({ page }) => {
    // The live socket clears old warnings when it opens. Deliver the 503 after
    // its first real snapshot so this check always represents the same outage.
    const snapshot = page.waitForEvent('websocket').then(socket => socket.waitForEvent('framereceived'))
    await page.route('**/api/interview-stats', async route => {
      await snapshot
      await route.fulfill({ status: 503, json: { detail: 'Temporary QA outage' } })
    }, { times: 1 })

    await page.goto('/')
    await expect(page.getByText('Backend signal unavailable. Is the simulator running?')).toBeVisible()
    const recovery = page.waitForResponse(response => new URL(response.url()).pathname === '/api/interview-stats')
    await page.reload()
    expect((await recovery).status()).toBe(200)
    await expect(page.getByText('ON AIR', { exact: true })).toBeVisible()
    await expect(page.getByText('1/1', { exact: true })).toBeVisible()
    await expect(page.getByText(/Backend signal unavailable/)).toHaveCount(0)
  })
})
