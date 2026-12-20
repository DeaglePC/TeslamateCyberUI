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

// Link the exact artifacts selected for this tag, including their signing suffixes.
export function releaseNotes(repoUrl, tag, sums) {
  const files = [...sums.keys()]
  const download = prefix => {
    const name = files.find(file => file.startsWith(prefix))
    if (!name) throw new Error('Missing release asset: ' + prefix)
    return `[${name}](${repoUrl}/releases/download/${tag}/${name})`
  }
  const docs = `${repoUrl}/blob/${tag}`
  return [
    '## 选择安装包 / Downloads',
    '',
    '| 平台 / Platform | 设备 / Device | 下载或安装方式 / Get the app |',
    '| --- | --- | --- |',
    `| Windows x64 | Intel / AMD | ${download('Watt-a-Drive-Windows-x64-')} |`,
    `| Windows ARM64 | ARM64 · 骁龙 Snapdragon 等 | ${download('Watt-a-Drive-Windows-arm64-')} |`,
    `| macOS 14+ | Apple silicon / Intel | ${download('Watt-a-Drive-macOS-')} |`,
    `| Android 9+ | 手机或平板 / Phone or tablet | ${download('Watt-a-Drive.apk')} |`,
    '| iOS 18+ / iPadOS 18+ | iPhone / iPad | TestFlight · 通过邀请安装 / Use your invitation |',
    '| watchOS 11+ | Apple Watch | 通过配对的 iPhone 安装 / TestFlight on your paired iPhone |',
    '| Web / PWA | 浏览器 / Browser | 打开已部署的站点 / Open your dashboard URL |',
    `| Docker | amd64 / arm64 | [部署指南](${docs}/README.md#快速开始) · [Deployment guide](${docs}/README_EN.md#quick-start) |`,
    '',
    '- **Windows 10 (19041+) / 11** · 安装器会按需联网安装 WebView2。Setup downloads WebView2 if needed.',
    ...(files.some(name => name.endsWith('-unsigned.exe'))
      ? ['- **未签名 / Unsigned** · Windows 可能提示“未知发布者”。These Windows installers are unsigned. Windows may show an unknown publisher warning.'] : []),
    '- **IPA** · `Watt-a-Drive.ipa` 仅供 App Store 分发，无法直接安装。The IPA is for App Store distribution only.',
    `- **SHA-256** · 下载后请核对校验值。Verify your download against ${download('SHA256SUMS')}. Windows PowerShell · \`Get-FileHash .\\Watt-a-Drive-Windows-*.exe\``,
  ].join('\n')
}

export function publish(gh, tag, commit, sums, repoUrl) {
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
    const notes = releaseNotes(repoUrl, tag, sums)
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
  const repo = process.env.GH_REPO || process.env.GITHUB_REPOSITORY
  if (!repo) throw new Error('Missing GitHub repository')
  const repoUrl = (process.env.GITHUB_SERVER_URL || 'https://github.com') + '/' + repo
  const url = publish(gh, process.env.GITHUB_REF_NAME, process.env.GITHUB_SHA, releaseFiles(dir), repoUrl)
  console.log('Verified GitHub Release', url)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '[Watt a Drive ' + process.env.GITHUB_REF_NAME + '](' + url + ')\n')
}
