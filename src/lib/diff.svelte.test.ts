import { describe, expect, it } from 'vitest'
import { counts } from './diff'
import type { ToolCall } from './stream'

describe('counts on reactive calls', () => {
  it('reuses the count of the same proxied result and recounts a new one', () => {
    const call = $state<ToolCall>({ id: '1', name: 'Edit', input: { file_path: '/p/a' } })
    call.result = { text: '', error: false, data: { structuredPatch: [{ oldStart: 1, newStart: 1, lines: ['-y', '+z'] }] } }
    const first = counts(call)
    expect(counts(call)).toBe(first)
    call.result = { text: '', error: false, data: { type: 'create', content: 'a\nb\nc\n' } }
    expect(counts(call)).toEqual({ add: 3, del: 0 })
  })
})
