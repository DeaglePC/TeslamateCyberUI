import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function selectPackage(dir, names, label) {
  const matches = names.filter(name => lstatSync(join(dir, name), { throwIfNoEntry: false }))
  if (matches.length !== 1) throw new Error('Expected exactly one ' + label + ' package')
  return matches[0]
}

// Android and Apple require signing. Windows identifies unsigned installers explicitly.
export function releaseFiles(dir) {
  const files = ['Watt-a-Drive.apk', 'Watt-a-Drive.ipa']
  files.push(selectPackage(dir, ['notarized', 'developer-id'].map(
    label => 'Watt-a-Drive-macOS-' + label + '.zip'), 'Developer ID or notarized macOS'))
  const windows = ['x64', 'arm64'].map(arch => selectPackage(dir, ['', '-unsigned'].map(
    suffix => 'Watt-a-Drive-Windows-' + arch + '-Setup' + suffix + '.exe'), 'Windows ' + arch))
  if (new Set(windows.map(name => name.endsWith('-unsigned.exe'))).size !== 1) {
    throw new Error('Inconsistent Windows signing across architectures')
  }
  files.push(...windows)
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
      '- **Windows** — Run the x64 installer on Intel/AMD PCs or arm64 on Windows on Arm. Setup installs WebView2 if needed.',
      ...([...sums.keys()].some(name => name.endsWith('-unsigned.exe'))
        ? ['  These Windows installers are unsigned. Windows may show an unknown publisher warning.'] : []),
      '- **iPhone, iPad and Apple Watch** — Install via TestFlight. The IPA is signed for App Store distribution.',
      '',
      'Compare the SHA-256 of your download with `SHA256SUMS`. On Windows use `Get-FileHash .\\Watt-a-Drive-Windows-*.exe` in PowerShell.',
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
