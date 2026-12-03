import { useAtomValue } from '@effect/atom-react'
import type { PrRef, PrView, Side } from '@pr-review/domain'
import { AsyncResult } from 'effect/reactivity'
import { motion } from 'motion/react'
import { createContext, useContext } from 'react'
import { useAtoms } from '../atoms.ts'
import { Pill, Spinner } from '../ui/index.tsx'
import { PatchView } from './FileDiffView.tsx'

/** A cited line to open: which file, at which commits, and which finding asked for it. */
export type FileSheetTarget = { path: string; line: number; side: Side; headSha: string; mergeBase: string; citedBy: string }

export const FileSheetContext = createContext<{ open: (t: FileSheetTarget) => void }>({ open: () => {} })
export const useFileSheet = () => useContext(FileSheetContext)

/**
 * The cited file in a sheet over the main pane, scrolled to its line, with the PR's changes marked and every comment on
 * it under its line. Everything the item view's diffs allow works here too.
 */
export function FileSheet({ prRef, pr, target, onClose }: { prRef: PrRef; pr: PrView; target: FileSheetTarget; onClose: () => void }) {
  const { fileViewAtom } = useAtoms()
  const view = useAtomValue(fileViewAtom(prRef, target.mergeBase, target.headSha, target.path, target.side, target.line))
  const done = AsyncResult.isSuccess(view) ? view.value : undefined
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
              empty="nothing to show"
            />
          )}
        </div>
      </motion.aside>
    </>
  )
}
