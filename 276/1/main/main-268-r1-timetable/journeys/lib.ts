import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Locator, Page } from '@playwright/test'

// Saves a panel's whole text and its list items beside the journey's evidence, for the
// main-against-branch comparison.
export async function save(journeyUrl: string, label: string, panel: Locator) {
  const file = fileURLToPath(journeyUrl)
  const out = join(dirname(file), '..', basename(file).replace(/\.ts$/, ''))
  mkdirSync(out, { recursive: true })
  const lists: Record<string, string[]> = {}
  for (const list of await panel.locator('ul[aria-label], ol[aria-label]').all()) {
    const name = (await list.getAttribute('aria-label')) ?? '?'
    lists[name] = (await list.locator(':scope > li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  }
  const text = (await panel.innerText()).replace(/[ \t]+/g, ' ')
  writeFileSync(join(out, `panel-${label}.json`), JSON.stringify({ text, lists }, null, 2))
}

export async function api(page: Page, path: string) {
  const r = await page.request.get(path)
  return r.json()
}
