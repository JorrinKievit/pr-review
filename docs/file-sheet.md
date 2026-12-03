# File sheet

A panel that opens a cited file on its cited line, from the evidence lines on a finding card. The file shows with the PR's changes marked, and every comment on it under its line.

## Decisions

| Question | Decision |
| --- | --- |
| What opens it | The `path:line` evidence lines on a finding card, in the PR review and in the stack view. Base and head citations only; docs and related-repo citations stay text. |
| How it opens | A sheet slides in from the right over the main pane. The finding stays behind it. About 70% of the viewport, at most 64rem, with a dim backdrop. Not remembered across reloads. |
| What it shows | The whole file at the cited ref, scrolled to the line with the line highlighted. A file in the PR renders as a diff with unlimited context, so added and removed lines are marked and comments on removed lines have a place. A file the PR did not touch renders as a plain file. |
| Big files | Above 5,000 lines the companion returns 300 lines around the cited line, as a plain window with the real line numbers; the header offers GitHub for the rest. A windowed file never carries change markers. |
| Actions | Everything the item view allows: select lines to ask Claude, the gutter + to draft a comment, edit drafts, make a rule. A file outside the PR allows asking only; GitHub refuses comments there. |
| Comments | Claude's findings sit under the lines they cite (every base or head citation of the file on this PR, or the anchor when the file is cited nowhere else), as Claude's bubble with severity, title, take, "Instead", and Use as comment and Dismiss. Dismissed findings stay out. GitHub threads, pending drafts and Claude chats sit under their lines, as in the item view. Each comment is a bubble: the viewer's own comments and drafts right-aligned and outlined like their questions to Claude, other authors left on the accent background with name and date above. The style applies in the sheet and in the item view's inline diffs; one component. |
| Keys | esc closes the comment box, then the sheet, then the chat panel. j and k close the sheet and move. a and p judge the item behind it. |
| Header | Path and line, which finding cited it, a ref label (at head, before the change, not changed by this PR), Open on GitHub, close. |
| Companion | One RPC, GetFileView: ref, mergeBase, headSha, path, side, line. The companion decides between the full-context diff and the plain file, and windows big files. Full-context patches cache next to the existing ones. |
| Same file twice | A second citation on an open file scrolls, no reload: the file in view stays up until the new read lands, unless the new line is outside its window. |
| Renamed files | The sheet is asked for with the file's old path, so the diff pairs the rename and the old side reads at the old path. |
| Stack evidence | A citation's `pr` field picks the head from the stack entries; another PR's file opens at that head as a plain file. |

## Shape

The companion always answers with a patch. A file outside the PR, and a window, come as a synthesized patch of one context hunk, so the extension renders every case through the same diff component and comments land on their lines.

```ts
FileView = { patch: string; inPr: boolean; window: { from: number; to: number; total: number } | null }

Rpc.make('GetFileView', {
  payload: { ref: PrRef, mergeBase: String, headSha: String, path: String, side: Side, line: Number },
  success: FileView,
  error: RepoNotConfigured | GitError | CompanionUnavailable,
})
```
