import { useAtomValue } from '@effect/atom-react'
import type { FileView, Finding, FindingStates, PrRef, PrView, Side } from '@pr-review/domain'
import { AsyncResult } from 'effect/reactivity'
import { motion } from 'motion/react'
import { createContext, useContext, useMemo, useState } from 'react'
import { useAtoms } from '../atoms.ts'
import { Pill, Spinner } from '../ui/index.tsx'
import { type FindingAt, PatchView } from './FileDiffView.tsx'

/**
 * Where the findings sit in this file: each base or head citation of it on the PR in view, and the anchor of a finding
 * that cites it nowhere else. One bubble per finding and line.
 */
export function findingsAt(findings: ReadonlyArray<Finding>, target: { path: string; headSha: string; other?: boolean | undefined }, prNumber: number): FindingAt[] {
  if (target.other) return []
  const out: FindingAt[] = []
  const seen = new Set<string>()
  const place = (finding: Finding, side: Side, line: number) => {
    const k = `${finding.id} ${side}:${line}`
    if (!seen.has(k)) (seen.add(k), out.push({ finding, side, line }))
  }
  for (const f of findings) {
    const cited = f.evidence.filter((e) => (e.ref === 'base' || e.ref === 'head') && e.path === target.path && (e.pr === undefined || e.pr === prNumber))
    for (const e of cited) place(f, e.ref === 'base' ? 'LEFT' : 'RIGHT', e.line)
    if (cited.length === 0 && f.anchor?.path === target.path) place(f, 'RIGHT', f.anchor.line)
  }
  return out
}

/** A cited line to open: which file (and its path before the PR moved it), at which commits, and which finding asked for it. */
export type FileSheetTarget = { path: string; previous?: string | undefined; line: number; side: Side; headSha: string; mergeBase: string; citedBy: string; /** The file belongs to another PR of the stack: shown as is, no comments. */ other?: boolean | undefined }

export const FileSheetContext = createContext<{ open: (t: FileSheetTarget) => void }>({ open: () => {} })
export const useFileSheet = () => useContext(FileSheetContext)

/**
 * The cited file in a sheet over the main pane, scrolled to its line, with the PR's changes marked and every comment on
 * it under its line. Everything the item view's diffs allow works here too.
 */
export function FileSheet({ prRef, pr, target, findings, onClose }: { prRef: PrRef; pr: PrView; target: FileSheetTarget; /** Claude's findings not dismissed, placed where they cite this file. */ findings?: { all: ReadonlyArray<Finding>; states: FindingStates } | undefined; onClose: () => void }) {
  const { fileViewAtom } = useAtoms()
  const at = useMemo(() => (findings ? findingsAt(findings.all, target, pr.number) : []), [findings, target, pr.number])
  const view = useAtomValue(fileViewAtom(prRef, target.mergeBase, target.headSha, target.path, target.previous, target.side, target.line))
  // A second citation on the same file is a new read (the window may differ); the file in view stays up until it lands.
  const [last, setLast] = useState<{ side: Side; view: FileView }>()
  if (AsyncResult.isSuccess(view) && last?.view !== view.value) setLast({ side: target.side, view: view.value })
  const held = last && last.side === target.side && (last.view.window === null || (target.line >= last.view.window.from && target.line <= last.view.window.to)) ? last.view : undefined
  const done = AsyncResult.isSuccess(view) ? view.value : held
  const sha = target.side === 'LEFT' ? target.mergeBase : target.headSha
  const label = done
    ? done.window
      ? `Lines ${done.window.from}–${done.window.to} of ${done.window.total}`
      : target.side === 'LEFT'
        ? 'before the change'
        : done.inPr
          ? 'at head'
          : 'not changed by this PR'
    : undefined
  return (
    <>
      <div role="presentation" className="fixed inset-0 z-40 bg-background/60" onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-label={target.path}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        transition={{ type: 'tween', duration: 0.18, ease: 'easeOut' }}
        className="fixed inset-y-0 right-0 z-50 flex w-[70vw] max-w-[64rem] flex-col border-l border-border bg-background shadow-xl"
      >
        <header className="flex flex-col gap-1 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="min-w-0 truncate font-mono text-sm">
              {target.path}:{target.line}
            </span>
            {label && <Pill>{label}</Pill>}
            <a
              href={`https://${prRef.host}/${prRef.owner}/${prRef.repo}/blob/${sha}/${target.path}#L${target.line}`}
              target="_blank"
              rel="noopener"
              className="ml-auto text-sm text-muted-foreground hover:text-foreground"
            >
              Open on GitHub
            </a>
            <button type="button" aria-label="Close" onClick={onClose} className="px-1 text-muted-foreground hover:text-foreground">
              ×
            </button>
          </div>
          <p className="truncate text-sm text-dim">{target.citedBy}</p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {AsyncResult.isFailure(view) ? (
            <p className="text-destructive">Could not load {target.path}.</p>
          ) : !done ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Spinner /> {target.path}
            </p>
          ) : (
            <PatchView
              prRef={prRef}
              mergeBase={target.mergeBase}
              headSha={target.headSha}
              path={target.path}
              patch={done.patch}
              ranges={[]}
              threads={pr.threads}
              viewer={pr.viewer}
              highlight={{ side: target.side, line: target.line }}
              commentable={done.inPr && !target.other}
              findings={findings ? { at, states: findings.states } : undefined}
              empty="nothing to show"
            />
          )}
        </div>
      </motion.aside>
    </>
  )
}
