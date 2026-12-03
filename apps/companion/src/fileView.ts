/** A file above this many lines is served as a window around the cited line. */
export const WINDOW_CAP = 5000
/** Lines each side of the cited line in a window. */
export const WINDOW_AROUND = 150

/** The file's lines; a trailing newline ends the last line rather than starting an empty one. */
export const linesOf = (text: string): string[] => {
  const lines = text.split('\n')
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  return lines
}

/** A patch of one hunk holding `text` as context, so a diff renderer shows the file with its real line numbers starting at `from`. */
export const contextPatch = (path: string, text: string, from = 1): string => {
  const lines = linesOf(text)
  const n = lines.length
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -${from},${n} +${from},${n} @@\n${lines.map((l) => ` ${l}`).join('\n')}\n`
}

/** `WINDOW_AROUND` lines each side of `line`, clamped to the file; a clamp at one end extends the other. */
export const windowOf = (text: string, line: number): { lines: string[]; from: number; to: number; total: number } => {
  const all = linesOf(text)
  const total = all.length
  const size = Math.min(total, WINDOW_AROUND * 2 + 1)
  const from = Math.max(1, Math.min(line - WINDOW_AROUND, total - size + 1))
  const to = from + size - 1
  return { lines: all.slice(from - 1, to), from, to, total }
}
