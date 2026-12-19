import { spawnSync } from 'node:child_process'
import { createPrivateKey, sign } from 'node:crypto'
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

// Only read from the App Store Connect API. Apple's altool delivers the IPA.
function appleClient(key, keyID, issuer) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const privateKey = createPrivateKey(key)
  function token() {
    const now = Math.floor(Date.now() / 1000)
    const header = encode({ alg: 'ES256', kid: keyID, typ: 'JWT' })
    const claims = encode({ iss: issuer, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })
    const data = header + '.' + claims
    const signature = sign('sha256', Buffer.from(data), { key: privateKey, dsaEncoding: 'ieee-p1363' })
    return data + '.' + signature.toString('base64url')
  }
  return async (resource, query) => {
    const url = new URL('https://api.appstoreconnect.apple.com/v1/' + resource)
    url.search = new URLSearchParams(query)
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + token() },
        redirect: 'error', signal: AbortSignal.timeout(30000)
      })
      if (response.ok) return response.json()
      if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
        await sleep(5000 * 2 ** attempt)
        continue
      }
      const body = await response.json().catch(() => ({}))
      throw new Error('Apple GET ' + resource + ' HTTP ' + response.status + ' ' +
        (body.errors?.[0]?.code ?? response.statusText))
    }
  }
}

export async function lookupBuild(get, app, version, build) {
  const { data, included = [] } = await get('builds', {
    'filter[app]': app, 'filter[version]': build, 'filter[preReleaseVersion.version]': version,
    include: 'preReleaseVersion,buildBetaDetail'
  })
  const related = ref => included.find(item => item.type === ref?.type && item.id === ref?.id)?.attributes
  for (const row of data) {
    const release = related(row.relationships?.preReleaseVersion?.data)
    if (!release) throw new Error('Cannot verify the platform of the existing build')
    if (release.platform !== 'IOS' || release.version !== version || row.attributes.version !== build) continue
    const beta = related(row.relationships?.buildBetaDetail?.data)
    return { id: row.id, ...row.attributes, ...beta }
  }
}

// A rerun must never upload a second copy while Apple is processing the first.
export async function ensureBuild(lookup, upload, pause = sleep) {
  let current = await lookup()
  if (!current) {
    console.log('Sending the verified IPA to App Store Connect')
    await upload()
  } else {
    console.log('Build already exists. Skipping upload.')
  }
  for (let i = 0; i < 90; i++) {
    if (current?.expired) throw new Error('This TestFlight build has expired')
    if (current?.processingState === 'VALID') return current
    if (current && current.processingState !== 'PROCESSING') {
      throw new Error('Apple processing failed: ' + current.processingState)
    }
    if (i % 4 === 0) console.log('Waiting for Apple:', current?.processingState ?? 'not listed yet')
    await pause(15000)
    current = await lookup()
  }
  if (current?.processingState === 'VALID' && !current.expired) return current
  throw new Error('Apple processing not confirmed. Check TestFlight before retrying.')
}

function sendIPA(ipa, key, keyID, issuer) {
  const dir = mkdtempSync(join(process.env.RUNNER_TEMP, 'testflight-'))
  try {
    writeFileSync(join(dir, 'AuthKey_' + keyID + '.p8'), key, { mode: 0o600, flag: 'wx' })
    const result = spawnSync('xcrun', [
      'altool', '--upload-package', resolve(ipa), '--api-key', keyID, '--api-issuer', issuer
    ], { cwd: dir, env: { ...process.env, API_PRIVATE_KEYS_DIR: dir }, stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error('altool upload failed. Check the delivery log.')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function main() {
  const { ASC_KEY_ID: keyID, ASC_ISSUER_ID: issuer, ASC_KEY_BASE64: secret,
    IOS_BUNDLE_ID: bundle, RELEASE_VERSION: version, BUILD_NUMBER: build } = process.env
  const ipa = process.argv[2]
  if (!ipa || !bundle || !version || !build || !secret || !issuer || !/^[A-Z0-9]{10}$/.test(keyID ?? '')) {
    throw new Error('Missing TestFlight settings or invalid API key ID')
  }
  const key = Buffer.from(secret, 'base64')
  delete process.env.ASC_KEY_BASE64
  const get = appleClient(key, keyID, issuer)
  const { data } = await get('apps', { 'filter[bundleId]': bundle })
  if (data.length !== 1 || data[0].attributes.bundleId !== bundle) throw new Error('Unexpected app identity')
  const app = data[0].id
  console.log('Checking TestFlight for', bundle, version, '(' + build + ')')
  const result = await ensureBuild(
    () => lookupBuild(get, app, version, build),
    () => sendIPA(ipa, key, keyID, issuer)
  )
  const link = 'https://appstoreconnect.apple.com/apps/' + app + '/testflight/ios/' + result.id
  const status = result.internalBuildState ?? 'not reported'
  const summary = '[TestFlight ' + version + ' (' + build + ')](' + link + ') — ' +
    result.processingState + ', internal ' + status + ', external ' + (result.externalBuildState ?? 'not reported')
  console.log(summary)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n')
  if (status === 'MISSING_EXPORT_COMPLIANCE' || result.usesNonExemptEncryption == null) {
    console.log('::warning::Check export compliance in TestFlight. No declaration was submitted by CI.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
