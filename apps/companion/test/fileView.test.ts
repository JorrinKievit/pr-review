import { assert, describe, it } from '@effect/vitest'
import { contextPatch, windowOf } from '../src/fileView.ts'

describe('contextPatch', () => {
  it('wraps every line as context with real line numbers', () => {
    const p = contextPatch('src/a.ts', 'one\ntwo\n')
    assert.strictEqual(p, 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n one\n two\n')
  })
  it('starts the hunk at `from`', () => {
    assert.include(contextPatch('a', 'x\ny\n', 40), '@@ -40,2 +40,2 @@\n x\n y\n')
  })
  it('keeps a file without a trailing newline to its lines', () => {
    assert.include(contextPatch('a', 'x\ny'), '@@ -1,2 +1,2 @@\n x\n y\n')
  })
})

describe('windowOf', () => {
  const text = Array.from({ length: 6000 }, (_, i) => `l${i + 1}`).join('\n') + '\n'
  it('takes 150 lines each side of the line', () => {
    const w = windowOf(text, 3000)
    assert.deepStrictEqual([w.from, w.to, w.total, w.lines.length], [2850, 3150, 6000, 301])
    assert.strictEqual(w.lines[0], 'l2850')
  })
  it('clamps at the start and the end', () => {
    assert.deepStrictEqual([windowOf(text, 10).from, windowOf(text, 10).to], [1, 301])
    assert.deepStrictEqual([windowOf(text, 5990).from, windowOf(text, 5990).to], [5700, 6000])
  })
})
