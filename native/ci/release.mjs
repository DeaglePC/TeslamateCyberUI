import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Only distribute the signed packages. Keep debug symbols in the iOS Actions artifact.
export function releaseFiles(dir) {
  const files = ['Watt-a-Drive.apk', 'Watt-a-Drive.ipa']
  const mac = ['notarized', 'developer-id'].map(label => 'Watt-a-Drive-macOS-' + label + '.zip')
    .filter(name => lstatSync(join(dir, name), { throwIfNoEntry: false }))
  if (mac.length !== 1) throw new Error('Expected exactly one Developer ID or notarized macOS package')
  files.push(mac[0])
  const digest = name => {
    const path = join(dir, name)
    const info = lstatSync(path)
    if (!info.isFile() || !info.size) throw new Error('Invalid release file: ' + name)
    return createHash('sha256').update(readFileSync(path)).digest('hex')
  }
  const sums = new Map(files.map(name => [name, digest(name)]))
  const manifest = Array.from(sums, ([name, sha]) => sha + '  ' + name + '\n').join('')
  writeFileSync(join(dir, 'SHA256SUMS'), manifest, { flag: 'wx' })
  sums.set('SHA256SUMS', digest('SHA256SUMS'))
  return sums
}

// A retry may fill in missing files, but must never replace a distributed binary.
function missingAssets(sums, assets) {
  const missing = []
  for (const [name, sha] of sums) {
    const asset = assets.find(a => a.name === name)
    if (!asset) missing.push(name)
    else if (asset.state !== 'uploaded' || asset.digest !== 'sha256:' + sha) {
      throw new Error('Conflicting GitHub release asset: ' + name)
    }
  }
  return missing
}

export function publish(gh, tag, commit, sums) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('Invalid release tag')
  if (gh('api', 'repos/{owner}/{repo}/commits/refs/tags/' + tag, '--jq', '.sha') !== commit) {
    throw new Error('The tag no longer points to this build')
  }
  const title = 'Watt a Drive ' + tag
  const view = () => JSON.parse(gh('release', 'view', tag, '--json', 'name,isDraft,assets,url'))
  // Query drafts too, and never treat a CLI or API failure as permission to create.
  const existing = gh('api', 'repos/{owner}/{repo}/releases?per_page=100', '--paginate',
    '--jq', '.[] | select(.tag_name == "' + tag + '") | .tag_name')
  if (!existing) {
    const notes = [
      '- **Android** — Install the signed APK.',
      '- **macOS** — Unzip the universal app for Apple silicon or Intel.',
      '- **iPhone, iPad and Apple Watch** — Install via TestFlight. The IPA is signed for App Store distribution.',
      '',
      'To verify all three downloads, run `shasum -a 256 -c SHA256SUMS` in the download folder.',
    ].join('\n')
    gh('release', 'create', tag, '--verify-tag', '--title', title, '--generate-notes', '--notes', notes, ...sums.keys())
  }
  let release = view()
  if (release.isDraft && release.name !== title) throw new Error('An unrelated draft exists for this tag')
  const missing = missingAssets(sums, release.assets)
  if (missing.length) {
    gh('release', 'upload', tag, ...missing)
    release = view()
    if (missingAssets(sums, release.assets).length) throw new Error('Incomplete release upload')
  }
  if (release.isDraft) {
    gh('release', 'edit', tag, '--draft=false', '--verify-tag')
    release = view()
    if (release.isDraft) throw new Error('Release is still a draft')
  }
  return release.url
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve(process.argv[2])
  const gh = (...args) => execFileSync('gh', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim()
  const url = publish(gh, process.env.GITHUB_REF_NAME, process.env.GITHUB_SHA, releaseFiles(dir))
  console.log('Verified GitHub Release', url)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '[Watt a Drive ' + process.env.GITHUB_REF_NAME + '](' + url + ')\n')
}
