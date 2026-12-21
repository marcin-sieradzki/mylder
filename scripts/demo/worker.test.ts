import { relative } from 'node:path'
import { build, type Rolldown } from 'vite'
import { describe, expect, it } from 'vitest'

// The demo's worker as `npm run demo` bundles it (scripts/demo/worker.config.ts), not written out:
// what it carries is what a visitor downloads.
const built = await build({
  configFile: 'scripts/demo/worker.config.ts',
  logLevel: 'silent',
  build: { write: false },
})
const [worker] = (Array.isArray(built) ? built[0] : (built as Rolldown.RolldownOutput)).output
/** The modules the worker carries code of: a module whose code is all left out is not carried. */
const modules =
  worker.type === 'chunk'
    ? Object.entries(worker.modules)
        .filter(([, module]) => module.renderedLength > 0)
        .map(([id]) => relative('.', id))
    : []

describe("the demo's worker", () => {
  it('runs the tracker on the timetable source and the SIRI-ET reader (ADR 0020)', () => {
    expect(modules).toContain('src/siri-et/reader.ts')
    expect(modules).toContain('src/demo/routes.ts')
  })

  it('carries none of the server’s switches or the listener, which read its environment', () => {
    expect(modules).not.toContain('src/tracker/runtime.ts')
    expect(modules).not.toContain('src/tracker/source.ts')
    expect(modules.filter((id) => id.startsWith('src/listener/'))).toEqual([])
  })
})
