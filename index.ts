import { parseArgs } from 'node:util'
import { knex } from '@gurbaninow/database'
import { formatArchiveDate } from './src/date.ts'
import { getAppToken } from './src/github-auth.ts'
import { getSGPC } from './src/sgpc.ts'
import { getSikhNet } from './src/sikhnet.ts'
import { publishArchiveToGithub, writeArchive } from './src/write-archive.ts'

const providers = {
  sgpc: { name: 'SGPC', fetchHukamnama: getSGPC },
  sikhnet: { name: 'SikhNet', fetchHukamnama: getSikhNet },
}

async function fetchLatestHukamnama(source: keyof typeof providers | undefined, force: boolean) {
  const today = formatArchiveDate(new Date())
  const sources = source ? [providers[source]] : [providers.sgpc, providers.sikhnet]

  for (const [index, { name, fetchHukamnama }] of sources.entries()) {
    console.info(`Fetching Hukamnama from ${name}${index > 0 ? ' (fallback)' : ''}...`)
    try {
      const hukamnama = await fetchHukamnama()
      const date = formatArchiveDate(hukamnama.date)
      if (!force && date !== today) {
        throw new Error(`${name} - Hukamnama not available for this day.`)
      }
      if (hukamnama.ids.length === 0 && hukamnama.sttmIds.length === 0) {
        throw new Error(`${name} - No Shabad or STTM IDs found for ${date}.`)
      }
      return hukamnama
    } catch (error) {
      console.error(error)
    }
  }

  throw new Error('Failed to fetch Hukamnama.')
}

try {
  const {
    values: { source, force, publish },
  } = parseArgs({
    options: {
      source: { type: 'string' },
      publish: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
    },
  })
  if (source !== undefined && source !== 'sgpc' && source !== 'sikhnet') {
    throw new Error('--source must be sgpc or sikhnet.')
  }

  if (publish && force) {
    throw new Error('--publish cannot be combined with --force.')
  }

  const token = publish ? await getAppToken() : undefined
  const hukamnama = await fetchLatestHukamnama(source, force)
  if (token) {
    await publishArchiveToGithub(hukamnama, token)
  } else {
    writeArchive(hukamnama, force)
  }
  console.info('Exiting...')
} finally {
  await knex.destroy()
}
