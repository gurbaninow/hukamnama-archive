import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatArchiveDate } from './date.ts'
import type { Hukamnama } from './types.ts'

const GITHUB_TIMEOUT_MS = 30_000

function prepareArchive({ date, ids, sttmIds }: Hukamnama) {
  const formattedDate = formatArchiveDate(date)
  return {
    date: formattedDate,
    path: `archive/${formattedDate.replaceAll('-', '/')}.json`,
    data: `${JSON.stringify({ sttm2_ids: sttmIds, shabad_ids: ids }, null, 2)}\n`,
  }
}

function verifyArchive(existing: string, expected: string, path: string) {
  if (existing !== expected) throw new Error(`Fetched data does not match ${path}.`)
  console.info(`${path} already matches.`)
}

export function writeArchive(hukamnama: Hukamnama, force = false) {
  const { path, data } = prepareArchive(hukamnama)
  const file = new URL(`../${path}`, import.meta.url)
  const folder = new URL('.', file)
  mkdirSync(folder, { recursive: true })

  if (force) {
    // Write alongside the archive so the rename can replace it atomically.
    const temporaryFolder = mkdtempSync(fileURLToPath(new URL('.fetch-', folder)))
    try {
      const temporaryFile = join(temporaryFolder, 'hukamnama.json')
      writeFileSync(temporaryFile, data)
      renameSync(temporaryFile, file)
    } finally {
      rmSync(temporaryFolder, { recursive: true, force: true })
    }
    return
  }

  try {
    writeFileSync(file, data, { flag: 'wx' })
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') {
      throw error
    }
    verifyArchive(readFileSync(file, 'utf8'), data, path)
  }
}

export async function publishArchiveToGithub(hukamnama: Hukamnama, token: string, request = fetch) {
  const { date, path, data } = prepareArchive(hukamnama)
  const url = `https://api.github.com/repos/gurbaninow/hukamnama-archive/contents/${path}`
  const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'hukamnama-archive' }
  const read = () =>
    request(`${url}?ref=main`, {
      headers: { ...headers, Accept: 'application/vnd.github.raw+json' },
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    })
  const existing = await read()
  if (existing.ok) {
    return verifyArchive(await existing.text(), data, path)
  }
  if (existing.status !== 404) throw new Error(`Read ${path} failed: HTTP ${existing.status}`)
  // Omit sha so GitHub rejects updates, including a concurrent writer winning the race.
  const created = await request(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      branch: 'main',
      message: `feat: ${date}`,
      content: Buffer.from(data).toString('base64'),
    }),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  })
  if (created.status === 409 || created.status === 422) {
    const concurrent = await read()
    if (concurrent.ok) return verifyArchive(await concurrent.text(), data, path)
  }
  if (created.status !== 201) throw new Error(`Create ${path} failed: HTTP ${created.status}`)
  console.info(`Committed ${path}.`)
}
