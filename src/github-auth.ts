import { readFileSync } from 'node:fs'
import { createAppAuth } from '@octokit/auth-app'

export async function getAppToken() {
  const {
    GITHUB_APP_ID: appId,
    GITHUB_INSTALLATION_ID: installationId,
    GITHUB_PRIVATE_KEY_FILE: keyFile,
  } = process.env
  if (!appId || !installationId || !keyFile) {
    throw new Error(
      'Publishing requires GITHUB_APP_ID, GITHUB_INSTALLATION_ID and GITHUB_PRIVATE_KEY_FILE.',
    )
  }

  const auth = createAppAuth({ appId, installationId, privateKey: readFileSync(keyFile, 'utf8') })
  const { token } = await auth({
    type: 'installation',
    repositoryNames: ['hukamnama-archive'],
    permissions: { contents: 'write' },
  })
  return token
}
