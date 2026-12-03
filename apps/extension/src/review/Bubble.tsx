import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/**
 * One comment or chat turn. The viewer's own sit on the right, outlined; everyone else's on the left on the accent
 * background. The header carries who, when, a label and any actions.
 */
export function Bubble(props: { mine: boolean; author?: string | undefined; date?: string | undefined; label?: ReactNode; actions?: ReactNode; className?: string | undefined; 'aria-label'?: string | undefined; children: ReactNode }) {
  const { mine } = props
  const header = props.author || props.date || props.label || props.actions
  return (
    <div
      role="article"
      aria-label={props['aria-label']}
      data-mine={mine}
      className={cn('flex max-w-[85%] min-w-0 flex-col rounded-lg px-2.5 py-1.5 font-sans whitespace-normal', mine ? 'self-end border border-border text-foreground' : 'self-start bg-accent text-muted-foreground', props.className)}
    >
      {header && (
        <p className="mb-0.5 flex items-center gap-2 text-sm">
          {props.author && <span className="font-medium text-foreground">{props.author}</span>}
          {props.date && <span className="text-dim">{new Date(props.date).toLocaleDateString()}</span>}
          {props.label}
          {props.actions && <span className="ml-auto flex gap-2 pl-2 text-dim">{props.actions}</span>}
        </p>
      )}
      {props.children}
    </div>
  )
}
