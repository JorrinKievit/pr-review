# File Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking a `path:line` citation on a finding card opens the file in a sheet on that line, with the PR's changes marked and every comment on the file shown as a bubble under its line.

**Architecture:** The companion gains one RPC, `GetFileView`, that always answers with a patch: the full-context diff for a file in the PR, a synthesized one-hunk context patch for a file outside it or for a window of a big file. The extension splits `FileDiffView` into the fetching wrapper and a `PatchView` that renders a given patch with its notes, so the sheet and the item view share one renderer. Comments are restyled through one `Bubble` component.

**Tech Stack:** Effect 4 (RPC, PersistedCache), React 19, `@pierre/diffs`, `@base-ui/react`, vitest with testing-library (jsdom) in the extension, `@effect/vitest` in the companion.

**Spec:** `docs/file-sheet.md`

## Global Constraints

- Window cap: files above 5,000 lines return 300 lines around the cited line.
- Sheet width: 70vw, max 64rem.
- Key order on esc: comment box, sheet, chat panel.
- Copy: ref labels are exactly `at head`, `before the change`, `not changed by this PR`.
- Only `base` and `head` evidence links; `docs` and `related` stay text.

## Review Focus

- A citation on a file the PR deleted (exists at base only): the head read fails, the companion must read at the cited side's sha. Test in Task 2.
- A file with no trailing newline: the synthesized patch must not add a phantom empty line. Test in Task 1.
- A cited line past the window's end when the file is huge and the line is near the end: the window clamps to the file. Test in Task 1.
- Pressing j with the sheet open and a comment box open: the comment box closes with the sheet and the item moves. Test in Task 5.
- A base citation: the highlight and scroll target the deletions side. Test in Task 5 (mock records `selectedLines`).

---

### Task 1: Companion pure helpers

**Files:**
- Create: `apps/companion/src/fileView.ts`
- Test: `apps/companion/test/fileView.test.ts`

**Interfaces:**
- Produces: `WINDOW_CAP = 5000`, `WINDOW_AROUND = 150`, `contextPatch(path: string, text: string, from = 1): string`, `windowOf(text: string, line: number): { lines: string[]; from: number; to: number; total: number }`.

- [ ] **Step 1: Write the failing tests**

```ts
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
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/companion && npx vitest run test/fileView.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `fileView.ts`**

`linesOf(text)` splits on `\n` and drops the last empty element when the text ends with a newline. `windowOf` keeps `WINDOW_AROUND` lines each side, clamped to `[1, total]`, and when clamped at one end extends the other so the window stays 301 lines where the file allows. `contextPatch` writes the header and one hunk `@@ -from,n +from,n @@` with every line prefixed by a space.

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/companion && npx vitest run test/fileView.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/companion/src/fileView.ts apps/companion/test/fileView.test.ts
git commit -m "feat(companion): context patch and window helpers for the file sheet"
```

### Task 2: Domain schema, RPC and companion handler

**Files:**
- Modify: `packages/domain/src/schemas.ts` (add `FileView` after `Draft`)
- Modify: `packages/domain/src/rpcs.ts` (add `GetFileView` after `GetFilePatch`)
- Modify: `apps/companion/src/Git.ts:46,175` (`diff` takes `o?: { context?: number }`, appends `-U${context}`)
- Modify: `apps/companion/src/Store.ts:75` (`PatchKey` gains `context?: number`, in the digest)
- Modify: `apps/companion/src/handlers.ts:114,297` (cache lookup passes context; new handler)
- Modify: `apps/companion/test/fakes.ts:106-143` (fakeGit records `diffContexts: Array<number | undefined>`)
- Test: `apps/companion/test/handlers.test.ts`

**Interfaces:**
- Produces: `FileView = { patch: string; inPr: boolean; window: { from: number; to: number; total: number } | null }`; RPC `GetFileView({ ref, mergeBase, headSha, path, side, line })`.
- Consumes: Task 1 helpers.

- [ ] **Step 1: Write the failing tests** (in `describe('handlers')`)

```ts
it.effect('GetFileView for a file in the PR is the diff with unlimited context', () =>
  Effect.gen(function* () {
    const git = fakeGit({ diff: 'full diff', show: 'one\ntwo\n', changed: ['src/a.ts'] })
    const c = yield* setup({ git }).client
    const v = yield* c.GetFileView({ ref, mergeBase: 'MB1', headSha: 'HEAD1', path: 'src/a.ts', side: 'RIGHT', line: 1 })
    assert.deepStrictEqual(v, { patch: 'full diff', inPr: true, window: null })
    assert.strictEqual(git.diffContexts.at(-1), 1_000_000)
  }).pipe(Effect.scoped))

it.effect('GetFileView for a file outside the PR is the file at head as context', () =>
  Effect.gen(function* () {
    const git = fakeGit({ show: { 'HEAD1:src/z.ts': 'x\ny\n' } })
    const c = yield* setup({ git }).client
    const v = yield* c.GetFileView({ ref, mergeBase: 'MB1', headSha: 'HEAD1', path: 'src/z.ts', side: 'RIGHT', line: 2 })
    assert.isFalse(v.inPr)
    assert.include(v.patch, '@@ -1,2 +1,2 @@\n x\n y\n')
    assert.isNull(v.window)
  }).pipe(Effect.scoped))

it.effect('GetFileView reads a base citation at the merge base', () =>
  Effect.gen(function* () {
    const git = fakeGit({ show: { 'MB1:src/gone.ts': 'old\n' }, changed: ['src/gone.ts'] })
    const c = yield* setup({ git }).client
    const v = yield* c.GetFileView({ ref, mergeBase: 'MB1', headSha: 'HEAD1', path: 'src/gone.ts', side: 'LEFT', line: 1 })
    assert.isTrue(v.inPr)
  }).pipe(Effect.scoped))

it.effect('GetFileView windows a file above 5,000 lines', () =>
  Effect.gen(function* () {
    const big = Array.from({ length: 6000 }, (_, i) => `l${i + 1}`).join('\n') + '\n'
    const git = fakeGit({ show: big, changed: ['src/big.ts'] })
    const c = yield* setup({ git }).client
    const v = yield* c.GetFileView({ ref, mergeBase: 'MB1', headSha: 'HEAD1', path: 'src/big.ts', side: 'RIGHT', line: 3000 })
    assert.deepStrictEqual(v.window, { from: 2850, to: 3150, total: 6000 })
    assert.isTrue(v.inPr)
    assert.include(v.patch, '@@ -2850,301 +2850,301 @@\n l2850\n')
    assert.deepStrictEqual(git.diffContexts, [])
  }).pipe(Effect.scoped))
```

`fakeGit` gains `changed?: string[]` returned by `changedPaths`.

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/companion && npx vitest run test/handlers.test.ts -t GetFileView`
Expected: FAIL, `GetFileView` is not a function.

- [ ] **Step 3: Implement**

Handler order: `changedPaths(mergeBase, headSha)` through a `Cache` keyed `repoKey mergeBase..headSha` (same shape as `fetches` in Git); `inPr = changed.includes(path)`. Read `text = git.show(side === 'LEFT' ? mergeBase : headSha, path)`. If `linesOf(text).length > WINDOW_CAP`: `windowOf`, `contextPatch(path, lines.join('\n') + '\n', from)`, `window` set. Else if `inPr`: `patches.get(new PatchKey({ ..., context: 1_000_000 }))`, `window: null`. Else `contextPatch(path, text)`.

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/companion && npx vitest run test/handlers.test.ts && pnpm -w turbo typecheck --filter=@pr-review/companion --filter=@pr-review/domain`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/domain/src apps/companion/src apps/companion/test
git commit -m "feat(companion): GetFileView serves a cited file as a full-context patch"
```

### Task 3: Bubbles

**Files:**
- Create: `apps/extension/src/review/Bubble.tsx`
- Modify: `apps/extension/src/review/LineThread.tsx` (GitHubThread, DraftNote and the turns use `Bubble`)
- Modify: `apps/extension/src/review/ChatPanel.tsx` (turns use `Bubble`)
- Test: `apps/extension/test/Bubble.test.tsx`

**Interfaces:**
- Produces: `Bubble(props: { mine: boolean; author?: string; date?: string; label?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string })`. Renders `<div data-mine={mine}>` with `self-end` and `border border-border` when mine, `self-start bg-accent` otherwise; a header row with author, date, label and actions when any is given.

- [ ] **Step 1: Write the failing tests**

```tsx
it('aligns the viewer right and others left', () => {
  render(<><Bubble mine author="me">a</Bubble><Bubble mine={false} author="sam" date="2026-01-02T00:00:00Z">b</Bubble></>)
  expect(screen.getByText('a').closest('[data-mine]')).toHaveAttribute('data-mine', 'true')
  expect(screen.getByText('b').closest('[data-mine]')).toHaveAttribute('data-mine', 'false')
  expect(screen.getByText('sam')).toBeInTheDocument()
})
it('GitHubThread marks the viewer own comments as mine', () => {
  render(<GitHubThread prRef={ref} viewer="me" comments={[comment(1, 'me'), comment(2, 'sam')]} />)
  const bubbles = screen.getAllByRole('article')
  expect(bubbles[0]).toHaveAttribute('data-mine', 'true')
  expect(bubbles[1]).toHaveAttribute('data-mine', 'false')
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/extension && npx vitest run test/Bubble.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

`Bubble` is `role="article"` with `max-w-[85%]`. `GitHubThread` becomes a `flex flex-col gap-1.5` column of bubbles, author's "Make it a rule" as `actions`. `DraftNote` is a `mine` bubble with the Pending label and Edit/Delete as actions, editing inside. `LineThread` and `ChatPanel` turns: question as `mine`, answer as not mine with author `Claude`.

- [ ] **Step 4: Run all extension tests**

Run: `cd apps/extension && npx vitest run`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/extension/src/review apps/extension/test/Bubble.test.tsx
git commit -m "feat(extension): comments and chats are bubbles, the viewer's on the right"
```

### Task 4: PatchView split and fileView atom

**Files:**
- Modify: `apps/extension/src/review/FileDiffView.tsx` (export `PatchView`; `FileDiffView` fetches then renders it)
- Modify: `apps/extension/src/atoms.ts` (add `fileViewAtom(ref, mergeBase, headSha, path, side, line)` with a 5 minute idle TTL)
- Modify: `apps/extension/test/companion.ts` (default `GetFileView` handler returns `{ patch: \`patch of ${path}\`, inPr: true, window: null }`)

**Interfaces:**
- Produces: `PatchView(props: { prRef; mergeBase; headSha; path; patch: string; ranges; threads; viewer; collapsed?; onToggle?; highlight?: { side: Side; line: number }; hidden?: number; onShowWhole?: () => void })`. `highlight` sets `selectedLines` on `FileDiff` until the user selects lines, and scrolls the gutter cell `[data-column-number="<line>"]` of that side into view once after render.

- [ ] **Step 1: Refactor with the existing tests as the net**

Run: `cd apps/extension && npx vitest run test/ReviewPage.test.tsx`
Expected: PASS before and after.

- [ ] **Step 2: Typecheck and commit**

```bash
cd apps/extension && pnpm typecheck
git add apps/extension/src apps/extension/test/companion.ts
git commit -m "refactor(extension): PatchView renders a given patch; fileView atom"
```

### Task 5: The sheet

**Files:**
- Create: `apps/extension/src/review/FileSheet.tsx`
- Modify: `apps/extension/src/review/ReviewPage.tsx` (state, provider, hotkeys)
- Modify: `apps/extension/src/review/Findings.tsx` (evidence lines become buttons)
- Modify: `apps/extension/src/review/ItemView.tsx` (`FindingCard` needs `pr` for stack heads: pass `stack` and `number` through `DecisionFindings` props)
- Test: `apps/extension/test/ReviewPage.test.tsx`

**Interfaces:**
- Produces: `FileSheetTarget = { path: string; line: number; side: Side; headSha: string; mergeBase: string; citedBy: string }`; `FileSheetContext` with `open(t: FileSheetTarget)`; `useFileSheet()`; `FileSheet(props: { prRef; pr: PrView; target: FileSheetTarget; onClose })` rendered as `role="dialog" aria-label="<path>"`.
- Consumes: Task 4 `PatchView` and `fileViewAtom`.

- [ ] **Step 1: Write the failing tests**

```tsx
describe('file sheet', () => {
  const finding = (evidence: Finding['evidence']): Finding => ({ ...base finding, id: 'f1', title: 'Repeats the checker', evidence })
  it('opens a cited file on its line and closes on escape', async () => {
    const { fileViews } = renderPage({ opinion: { cached: opinionWith(finding([{ ref: 'head', path: 'api.ts', line: 2, quote: 'two' }])) } })
    await userEvent.click(await screen.findByRole('button', { name: 'api.ts:2' }))
    const sheet = await screen.findByRole('dialog', { name: 'api.ts' })
    expect(within(sheet).getByText('Repeats the checker')).toBeInTheDocument()
    expect(within(sheet).getByText('at head')).toBeInTheDocument()
    expect(within(sheet).getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute('href', 'https://github.com/acme/core/blob/HEAD1/api.ts#L2')
    expect(fileViews.at(-1)).toMatchObject({ path: 'api.ts', side: 'RIGHT', line: 2 })
    expect(selected.at(-1)).toEqual({ start: 2, end: 2, side: 'additions', endSide: 'additions' })
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'api.ts' })).not.toBeInTheDocument()
  })
  it('a base citation highlights the deletions side and says so', ...)   // label 'before the change', side 'LEFT', selected side 'deletions'
  it('a file outside the PR says so', ...)                               // GetFileView returns inPr false → 'not changed by this PR'
  it('a window says which lines it shows', ...)                          // window {from: 2850, to: 3150, total: 6000} → 'Lines 2850–3150 of 6000'
  it('j closes the sheet and the comment box and moves on', ...)
  it('docs evidence is not a button', ...)
})
```

The `FileDiff` mock records `selectedLines` into a module-level `selected` array; `renderPage` records `GetFileView` payloads into `fileViews`.

- [ ] **Step 2: Run to verify failure**

Run: `cd apps/extension && npx vitest run test/ReviewPage.test.tsx -t "file sheet"`
Expected: FAIL, no button named `api.ts:2`.

- [ ] **Step 3: Implement**

`FileSheet`: `<div role="presentation" className="fixed inset-0 z-40 bg-background/60" onClick={onClose}>` and `<aside role="dialog" aria-label={path} className="fixed inset-y-0 right-0 z-50 flex w-[70vw] max-w-[64rem] flex-col border-l border-border bg-background shadow-xl">`. Header: path:line in mono, `citedBy` dim, ref label pill, `Open on GitHub` anchor (`target="_blank" rel="noopener"`), close button (aria-label `Close`). Body: `PatchView` with `ranges=[]`, `highlight={{ side, line }}`, `threads={pr.threads}`, `viewer={pr.viewer}`; a window note above it. Mount with `motion`'s `motion.aside` `initial={{ x: '100%' }} animate={{ x: 0 }}` for the slide.

Ref label: `window ? 'Lines ${from}–${to} of ${total}' : side === 'LEFT' ? 'before the change' : inPr ? 'at head' : 'not changed by this PR'`.

`ReviewPage.Ready`: `const [sheet, setSheet] = useState<FileSheetTarget>()`; `select()` also clears it; Escape order `commentingOn → sheet → chat`; `<FileSheetContext value={{ open: setSheet }}>` wraps the main column; render `<FileSheet>` when set, keyed by path so a second line on the same file only changes `highlight`.

`FindingCard`: for `e.ref === 'base' | 'head'`, a `<button>` named `${path}:${line}` with the quote inside, `onClick` → `open({ path, line, side: ref === 'base' ? 'LEFT' : 'RIGHT', headSha, mergeBase, citedBy: f.title })`. `headSha`/`mergeBase`: when `e.pr` is set and is not this PR, both are that stack entry's `headSha`.

- [ ] **Step 4: Run to verify pass**

Run: `cd apps/extension && npx vitest run && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/extension/src apps/extension/test
git commit -m "feat(extension): a cited file opens in a sheet on its line"
```

### Task 6: Docs

**Files:**
- Modify: `README.md` (Use section: one sentence on clicking a citation; keys line adds esc order)

- [ ] **Step 1: Edit and commit**

```bash
git add README.md docs/file-sheet.md docs/superpowers/plans/2026-12-03-file-sheet.md
git commit -m "docs: the file sheet"
```
