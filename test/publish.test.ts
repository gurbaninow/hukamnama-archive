import assert from 'node:assert/strict'
import test from 'node:test'
import { publishArchiveToGithub } from '../src/write-archive.ts'

const value = { date: new Date('2026-12-15T18:30:00Z'), ids: ['abc'], sttmIds: [123] }
const data = '{\n  "sttm2_ids": [\n    123\n  ],\n  "shabad_ids": [\n    "abc"\n  ]\n}\n'

test('creates only the dated file on main without an update SHA', async () => {
  const url =
    'https://api.github.com/repos/gurbaninow/hukamnama-archive/contents/archive/2026/12/16.json'
  const calls: string[] = []
  await publishArchiveToGithub(value, 'test', async (input, options) => {
    calls.push(String(input))
    if (!options?.method) return new Response(null, { status: 404 })
    assert.equal(options.method, 'PUT')
    assert.deepEqual(JSON.parse(String(options.body)), {
      message: 'feat: 2026-12-16',
      branch: 'main',
      content: Buffer.from(data).toString('base64'),
    })
    return new Response(null, { status: 201 })
  })
  assert.deepEqual(calls, [`${url}?ref=main`, url])
})

test('never writes on a match, conflict, or failed read', async () => {
  for (const [body, status] of [
    [data, 200],
    ['different', 200],
    ['', 403],
  ] as const) {
    let calls = 0
    const result = publishArchiveToGithub(value, 'test', async () => {
      calls++
      return new Response(body, { status })
    })
    if (body === data) await result
    else await assert.rejects(result, status === 403 ? /403/ : /does not match/)
    assert.equal(calls, 1)
  }
})

for (const status of [409, 422]) {
  test(`HTTP ${status} succeeds only if a concurrent writer stored identical data`, async () => {
    for (const body of [data, 'different', null]) {
      const methods: string[] = []
      const result = publishArchiveToGithub(value, 'test', async (_, options) => {
        methods.push(options?.method ?? 'GET')
        if (methods.length === 1) return new Response(null, { status: 404 })
        if (methods.length === 2) return new Response(null, { status })
        return new Response(body, { status: body === null ? 404 : 200 })
      })
      if (body === data) await result
      else
        await assert.rejects(
          result,
          body === null ? new RegExp(`HTTP ${status}`) : /does not match/,
        )
      assert.deepEqual(methods, ['GET', 'PUT', 'GET'])
    }
  })
}

test('reports a failed create without retrying the write', async () => {
  const methods: string[] = []
  await assert.rejects(
    publishArchiveToGithub(value, 'test', async (_, options) => {
      methods.push(options?.method ?? 'GET')
      return new Response(null, { status: options?.method === 'PUT' ? 403 : 404 })
    }),
    /Create .* failed: HTTP 403/,
  )
  assert.deepEqual(methods, ['GET', 'PUT'])
})
