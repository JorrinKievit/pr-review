import type { Thread } from '@pr-review/domain'
import { render, screen } from '@testing-library/react'
import { Bubble } from '../src/review/Bubble.tsx'
import { GitHubThread } from '../src/review/LineThread.tsx'

const ref = { host: 'github.com', owner: 'acme', repo: 'core', number: 7 }
const comment = (id: number, author: string): Thread => ({ id, path: 'a.ts', line: 1, side: 'RIGHT', author, body: `said by ${author}`, inReplyTo: id === 1 ? null : 1, createdAt: '2026-01-02T00:00:00Z' })

test('aligns the viewer right and others left', () => {
  render(
    <>
      <Bubble mine author="me">a</Bubble>
      <Bubble mine={false} author="sam" date="2026-01-02T00:00:00Z">b</Bubble>
    </>,
  )
  expect(screen.getByText('a').closest('[data-mine]')).toHaveAttribute('data-mine', 'true')
  expect(screen.getByText('b').closest('[data-mine]')).toHaveAttribute('data-mine', 'false')
  expect(screen.getByText('sam')).toBeInTheDocument()
})

test('GitHubThread marks the viewer own comments as mine', () => {
  render(<GitHubThread prRef={ref} viewer="me" comments={[comment(1, 'me'), comment(2, 'sam')]} />)
  const bubbles = screen.getAllByRole('article')
  expect(bubbles).toHaveLength(2)
  expect(bubbles[0]).toHaveAttribute('data-mine', 'true')
  expect(bubbles[1]).toHaveAttribute('data-mine', 'false')
  expect(screen.getByRole('button', { name: 'Make it a rule' })).toBeInTheDocument()
})
