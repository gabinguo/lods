#!/usr/bin/env node
// stands in for Claude Code while the README's pictures are taken, so they come out the same every time
import { readFileSync } from 'node:fs'
const input = readFileSync(0, 'utf8')
const say = (o) => console.log(JSON.stringify(o))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
if (input.includes('"initialize"')) {
  say({ type: 'control_response', response: { response: { models: [{ value: 'default', displayName: 'Default', description: '' }] } } })
  process.exit()
}
say({ type: 'system', subtype: 'init', session_id: '11111111-2222-3333-4444-555555555555' })
for (const file of ['src/station.ts', 'src/cache.ts']) {
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: `${process.cwd()}/${file}` } }] } })
  await wait(500)
}
say({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
const answer = 'Yes. `src/station.ts:15` throws for **every** status that is not OK, so a 404 is tried six times before the caller hears about it.\n\n- Retry only 429 and 5xx, where a second try can help.\n- `src/cache.ts:13` stores successes only, so nothing wrong is cached.\n'
for (const part of answer.match(/.{1,14}/gs)) {
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: part } } })
  await wait(35)
}
say({ type: 'result', is_error: false })
