export async function fetchProviderText(name: string, url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) {
    throw new Error(`${name} - HTTP ${response.status} ${response.statusText}`)
  }
  return response.text()
}
