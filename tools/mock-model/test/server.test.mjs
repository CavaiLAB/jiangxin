// 假模型的测试：起一个真进程（随机端口），按 OpenAI 和 Anthropic 两种协议发请求。
// 原有的触发规则（读文件、工具结果之后的总结、会话标题、固定回复）和 MOCK_CALL 都在这里核。
// 跑法：node --test tools/mock-model/test/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs')
const scratch = mkdtempSync(join(tmpdir(), 'jx-mock-model-'))
const LOG = join(scratch, 'requests.jsonl')
let child
let base

before(async () => {
  child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, MOCK_MODEL_PORT: '0', MOCK_MODEL_LOG: LOG, MOCK_MODEL_CHUNK_DELAY_MS: '0', MOCK_MODEL_ARGS_DIR: scratch },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  base = await new Promise((resolve, reject) => {
    let out = ''
    child.stdout.on('data', (chunk) => {
      out += chunk
      const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out)
      if (match) resolve(`http://127.0.0.1:${match[1]}`)
    })
    child.on('exit', (code) => reject(new Error(`假模型提前退出：${code}`)))
  })
})

after(() => {
  child?.kill('SIGTERM')
  rmSync(scratch, { recursive: true, force: true })
})

const tool = (name) => ({ type: 'function', function: { name, description: name, parameters: { type: 'object' } } })

async function openai(messages, tools = [], extra = {}) {
  const response = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'jx-mock-1', messages, tools, ...extra }),
  })
  assert.equal(response.status, 200)
  return extra.stream ? response.text() : (await response.json()).choices[0]
}

const lastLog = () => {
  const lines = readFileSync(LOG, 'utf8').trim().split('\n')
  return JSON.parse(lines[lines.length - 1])
}

test('原有规则：读文件 → read 工具调用；工具结果之后回总结', async () => {
  const first = await openai([{ role: 'user', content: '请读文件 notes/a.txt' }], [tool('read'), tool('bash')])
  assert.equal(first.finish_reason, 'tool_calls')
  assert.equal(first.message.tool_calls[0].function.name, 'read')
  assert.deepEqual(JSON.parse(first.message.tool_calls[0].function.arguments), { file_path: 'notes/a.txt' })

  const second = await openai([
    { role: 'user', content: '请读文件 notes/a.txt' },
    { role: 'assistant', content: null, tool_calls: first.message.tool_calls },
    { role: 'tool', tool_call_id: first.message.tool_calls[0].id, content: '<path>notes/a.txt</path>\n1\t第一行内容' },
  ], [tool('read')])
  assert.match(second.message.content, /^工具调用已完成，下面是根据工具结果给出的回复。读到的内容开头是：「第一行内容」/)
  assert.equal(lastLog().decision.reason, 'after-tool-result')
})

test('原有规则：没有 read 时退到 bash；会话标题；普通问题', async () => {
  const bash = await openai([{ role: 'user', content: 'MOCK_TOOL x.txt' }], [tool('bash')])
  assert.equal(bash.message.tool_calls[0].function.name, 'bash')

  const title = await openai([{ role: 'system', content: 'Generate a short title.' }, { role: 'user', content: 'MOCK_CALL skill {"name":"x"}' }])
  assert.equal(title.message.content, '假模型测试会话')

  const plain = await openai([{ role: 'user', content: '你好' }], [tool('read')])
  assert.match(plain.message.content, /^你好，我是匠心工业智能体平台演示用的本机假模型/)
})

test('MOCK_CALL：按行依次调用，工具结果回来再调下一个，最后回总结', async () => {
  const prompt = 'MOCK_CALL skill {"name":"excalidraw-diagram"}\nMOCK_CALL mcp__excalidraw__read_me'
  const tools = [tool('skill'), tool('mcp__excalidraw__read_me')]
  const step1 = await openai([{ role: 'user', content: prompt }, { role: 'user', content: 'Time sampled while preparing this request: …' }], tools)
  assert.equal(step1.message.tool_calls[0].function.name, 'skill')
  assert.deepEqual(JSON.parse(step1.message.tool_calls[0].function.arguments), { name: 'excalidraw-diagram' })
  assert.equal(lastLog().decision.reason, 'mock-call')

  const history = [
    { role: 'user', content: prompt },
    { role: 'assistant', content: null, tool_calls: step1.message.tool_calls },
    { role: 'tool', tool_call_id: 'a', content: '<skill_content name="excalidraw-diagram">\n<skill_instructions>\n先调 read_me\n</skill_instructions>' },
  ]
  const step2 = await openai(history, tools)
  assert.equal(step2.message.tool_calls[0].function.name, 'mcp__excalidraw__read_me')
  assert.deepEqual(JSON.parse(step2.message.tool_calls[0].function.arguments), {})
  assert.equal(lastLog().decision.reason, 'mock-call-next')

  const step3 = await openai([
    ...history,
    { role: 'assistant', content: null, tool_calls: step2.message.tool_calls },
    { role: 'tool', tool_call_id: 'b', content: '# Excalidraw Element Format' },
  ], tools)
  assert.equal(step3.finish_reason, 'stop')
  assert.match(step3.message.content, /共 2 次/)
  assert.match(step3.message.content, /1\. skill：「先调 read_me」/)
  assert.match(step3.message.content, /2\. mcp__excalidraw__read_me：「# Excalidraw Element Format」/)
  assert.equal(lastLog().decision.reason, 'mock-call-done')

  // 上一轮的 MOCK_CALL 不会带到下一轮：上一轮以不带工具调用的回答结束，下一轮是普通问题。
  const next = await openai([
    ...history,
    { role: 'assistant', content: null, tool_calls: step2.message.tool_calls },
    { role: 'tool', tool_call_id: 'b', content: '# Excalidraw Element Format' },
    { role: 'assistant', content: step3.message.content },
    { role: 'user', content: '你好' },
  ], tools)
  assert.match(next.message.content, /^你好，我是/)
})

test('MOCK_CALL：工具不在列表里、参数不是 JSON 对象，都不调用', async () => {
  const unknown = await openai([{ role: 'user', content: 'MOCK_CALL mcp__nope__x {}' }], [tool('read')])
  assert.equal(unknown.finish_reason, 'stop')
  assert.match(unknown.message.content, /请求里没有工具 mcp__nope__x/)
  assert.equal(lastLog().decision.reason, 'mock-call-unknown-tool')

  const bad = await openai([{ role: 'user', content: 'MOCK_CALL read {not json}' }], [tool('read')])
  assert.match(bad.message.content, /参数不是合法的 JSON 对象/)
  assert.equal(lastLog().decision.reason, 'mock-call-bad-args')
})

test('MOCK_CALL：流式回复里带 tool_calls 增量；Anthropic 协议回 tool_use', async () => {
  const sse = await openai([{ role: 'user', content: 'MOCK_CALL mcp__mock-connector__whoami' }], [tool('mcp__mock-connector__whoami')], { stream: true })
  assert.match(sse, /"name":"mcp__mock-connector__whoami"/)
  assert.match(sse, /"finish_reason":"tool_calls"/)

  const response = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'jx-mock-1',
      max_tokens: 100,
      messages: [{ role: 'user', content: 'MOCK_CALL echo {"text":"你好"}' }],
      tools: [{ name: 'echo', input_schema: { type: 'object' } }],
    }),
  })
  const message = await response.json()
  assert.equal(message.stop_reason, 'tool_use')
  assert.deepEqual(message.content[0], { type: 'tool_use', id: message.content[0].id, name: 'echo', input: { text: '你好' } })
})

test('日志：记下给模型的技能目录', async () => {
  const catalog = [
    '<system-reminder>',
    'A skill is a reusable set of task-specific instructions. The following skills are available in this session:',
    '',
    '<available_skills>',
    '- `excalidraw-diagram`: 画图',
    '- `github-issue-from-report`: 整理 issue',
    '</available_skills>',
    '</system-reminder>',
  ].join('\n')
  await openai([{ role: 'user', content: '你好' }, { role: 'user', content: catalog }], [tool('skill')])
  assert.deepEqual(lastLog().skillCatalog, ['excalidraw-diagram', 'github-issue-from-report'])
  assert.equal(lastLog().body, undefined, '不设 MOCK_MODEL_LOG_BODY 时不记请求体')
})

/** 流式回复里工具入参的每一块。 */
const argumentDeltas = (sse) => sse.split('\n')
  .filter((line) => line.startsWith('data: {'))
  .map((line) => JSON.parse(line.slice(6)).choices?.[0]?.delta?.tool_calls?.[0]?.function?.arguments)
  .filter((piece) => typeof piece === 'string' && piece !== '')

test('MOCK_CALL !<工具名>：不管工具列表里有没有都照调', async () => {
  const forced = await openai([{ role: 'user', content: 'MOCK_CALL !mcp__x__hidden {"a":1}' }], [tool('read')])
  assert.equal(forced.finish_reason, 'tool_calls')
  assert.equal(forced.message.tool_calls[0].function.name, 'mcp__x__hidden')
  assert.deepEqual(JSON.parse(forced.message.tool_calls[0].function.arguments), { a: 1 })
  assert.equal(lastLog().decision.reason, 'mock-call-forced')
})

test('MOCK_CALL <工具名> @<名字>：参数从 MOCK_MODEL_ARGS_DIR 下的文件读', async () => {
  writeFileSync(join(scratch, 'order.json'), JSON.stringify({ elements: '[{"type":"text","text":"订单服务"}]' }))
  const call = await openai([{ role: 'user', content: 'MOCK_CALL draw @order' }], [tool('draw')])
  assert.deepEqual(JSON.parse(call.message.tool_calls[0].function.arguments), { elements: '[{"type":"text","text":"订单服务"}]' })
  const escape = await openai([{ role: 'user', content: 'MOCK_CALL draw @../order' }], [tool('draw')])
  assert.match(escape.message.content, /参数文件名 \.\.\/order 不合格/)
  const missing = await openai([{ role: 'user', content: 'MOCK_CALL draw @nope' }], [tool('draw')])
  assert.equal(missing.finish_reason, 'stop')
  assert.equal(lastLog().decision.reason, 'mock-call-bad-args')
})

test('流式工具调用：入参缺省每块 8 个字符；MOCK_MODEL_ARG_CHUNK_SIZE 改块的大小', async () => {
  const input = { text: 'x'.repeat(100) }
  const text = JSON.stringify(input)
  const sse = await openai([{ role: 'user', content: `MOCK_CALL echo ${text}` }], [tool('echo')], { stream: true })
  const pieces = argumentDeltas(sse)
  assert.equal(pieces.join(''), text)
  assert.equal(pieces.length, Math.ceil(text.length / 8))

  const other = spawn(process.execPath, [SERVER], {
    env: { ...process.env, MOCK_MODEL_PORT: '0', MOCK_MODEL_LOG: join(scratch, 'chunks.jsonl'), MOCK_MODEL_CHUNK_DELAY_MS: '0', MOCK_MODEL_ARG_CHUNK_SIZE: '50', MOCK_MODEL_ARG_CHUNK_DELAY_MS: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const otherBase = await new Promise((resolve, reject) => {
      let out = ''
      other.stdout.on('data', (chunk) => {
        out += chunk
        const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out)
        if (match) resolve(`http://127.0.0.1:${match[1]}`)
      })
      other.on('exit', (code) => reject(new Error(`假模型提前退出：${code}`)))
    })
    const response = await fetch(`${otherBase}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'jx-mock-1', stream: true, messages: [{ role: 'user', content: `MOCK_CALL echo ${text}` }], tools: [tool('echo')] }),
    })
    const bigPieces = argumentDeltas(await response.text())
    assert.equal(bigPieces.join(''), text)
    assert.equal(bigPieces.length, Math.ceil(text.length / 50))
  } finally {
    other.kill('SIGTERM')
  }
})
