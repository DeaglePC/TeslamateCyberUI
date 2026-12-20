import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { publish, releaseFiles, releaseNotes } from './release.mjs'

function staging(t, names) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of names) writeFileSync(join(dir, name), name)
  return dir
}

const apk = 'Watt-a-Drive.apk'
const ipa = 'Watt-a-Drive.ipa'
const mac = 'Watt-a-Drive-macOS-notarized.zip'
const windows = ['x64', 'arm64'].map(arch => 'Watt-a-Drive-Windows-' + arch + '-Setup.exe')
const unsigned = windows.map(name => name.replace('.exe', '-unsigned.exe'))
const repoUrl = 'https://github.com/example/dashboard'
const tag = 'v2.0.2'

test('include both Windows installers in SHA256SUMS and exclude unrelated files', t => {
  for (const installers of [windows, unsigned]) {
    const packages = [apk, ipa, mac, ...installers]
    const dir = staging(t, [...packages, 'Watt-a-Drive-dSYMs.zip', 'other.zip', 'unins000.exe'])
    const sums = releaseFiles(dir)
    assert.deepEqual([...sums.keys()], [...packages, 'SHA256SUMS'])
    assert.equal(readFileSync(join(dir, 'SHA256SUMS'), 'utf8'),
      packages.map(name => sums.get(name) + '  ' + name + '\n').join(''))
  }
})

test('the install table links each device to the exact files and guides for this tag', t => {
  for (const installers of [windows, unsigned]) {
    for (const zip of [mac, mac.replace('notarized', 'developer-id')]) {
      const sums = releaseFiles(staging(t, [apk, ipa, zip, ...installers]))
      const notes = releaseNotes(repoUrl, tag, sums)
      const rows = notes.split('\n').filter(line => line.startsWith('|'))
      assert.equal(rows[1], '| --- | --- | --- |')
      for (const row of rows) assert.equal(row.split('|').length, 5)
      const link = name => `[${name}](${repoUrl}/releases/download/${tag}/${name})`
      for (const [platform, name] of [
        ['Windows x64', installers[0]], ['Windows ARM64', installers[1]], ['macOS', zip], ['Android', apk],
      ]) {
        const row = rows.find(line => line.startsWith('| ' + platform))
        assert.ok(row?.includes(link(name)), `Missing ${name} for ${platform}`)
      }
      assert.ok(rows.some(line => /iPhone.*iPad.*TestFlight/.test(line)))
      assert.ok(rows.some(line => /Apple Watch.*TestFlight.*paired iPhone/.test(line)))
      assert.ok(rows.some(line => line.includes('Web / PWA')))
      assert.ok(rows.some(line => line.includes('Docker') && line.includes(`${repoUrl}/blob/${tag}/README.md#快速开始`)))
      assert.ok(notes.includes(link('SHA256SUMS')))
      assert.equal(notes.includes('Windows installers are unsigned'), installers === unsigned)
      assert.doesNotMatch(notes, /\/download\/[^\s)]+\.ipa|\/releases\/latest/)
    }
  }
})

test('missing, ambiguous or inconsistently signed Windows packages stop publication', t => {
  for (const installers of [[windows[0]], [unsigned[1]], [...windows, unsigned[0]], [windows[0], unsigned[1]]]) {
    assert.throws(() => releaseFiles(staging(t, [apk, ipa, mac, ...installers])), /Windows/)
  }
  const dir = staging(t, [apk, ipa, mac, ...windows])
  writeFileSync(join(dir, windows[1]), '')
  assert.throws(() => releaseFiles(dir), /Invalid release file/)
})

test('missing, ad hoc, empty or linked packages stop publication', t => {
  const dir = staging(t, [apk, ...windows, 'Watt-a-Drive-unsigned.xcarchive.zip', 'Watt-a-Drive-macOS-adhoc.zip'])
  assert.throws(() => releaseFiles(dir), /macOS/)
  writeFileSync(join(dir, mac), 'mac')
  assert.throws(() => releaseFiles(dir), /Watt-a-Drive.ipa/)
  writeFileSync(join(dir, ipa), '')
  assert.throws(() => releaseFiles(dir), /Invalid release file/)
  rmSync(join(dir, ipa))
  symlinkSync(join(dir, apk), join(dir, ipa))
  assert.throws(() => releaseFiles(dir), /Invalid release file/)
})

test('a new tag publishes once, retries only add missing assets, and conflicts stop the job', t => {
  const sums = releaseFiles(staging(t, [apk, ipa, mac, ...unsigned]))
  const writes = []
  let release
  const gh = (command, action, ref, ...args) => {
    if (command === 'api') return action.includes('/commits/') ? 'commit' : release ? tag : ''
    assert.equal(ref, tag)
    if (action === 'view') return JSON.stringify(release)
    writes.push(action)
    if (action === 'create') {
      assert.ok(args.includes('--verify-tag'))
      assert.ok(args.includes('--generate-notes'))
      assert.deepEqual(args.slice(-sums.size), [...sums.keys()])
      const notes = args[args.indexOf('--notes') + 1]
      assert.equal(notes, releaseNotes(repoUrl, tag, sums))
      assert.match(notes, /Windows installers are unsigned/)
      assert.match(notes, /Get-FileHash/)
      release = { name: 'Watt a Drive ' + tag, assets: [], url: 'link' }
    } else if (action === 'upload') {
      assert.deepEqual(args, [unsigned[1]])
    } else if (action === 'edit') {
      release.isDraft = false
      return
    } else assert.fail(action)
    for (const name of args.filter(arg => sums.has(arg))) {
      release.assets.push({ name, digest: 'sha256:' + sums.get(name), state: 'uploaded' })
    }
  }
  assert.equal(publish(gh, tag, 'commit', sums, repoUrl), 'link')
  assert.equal(publish(gh, tag, 'commit', sums, repoUrl), 'link')
  assert.deepEqual(writes, ['create'])
  release.isDraft = true
  release.assets = release.assets.filter(file => file.name !== unsigned[1])
  assert.equal(publish(gh, tag, 'commit', sums, repoUrl), 'link')
  release.assets[0].digest = 'sha256:other'
  assert.throws(() => publish(gh, tag, 'commit', sums, repoUrl), /Conflicting/)
  assert.throws(() => publish(gh, tag, 'moved', sums, repoUrl), /no longer points/)
  assert.throws(() => publish(gh, 'main', 'commit', sums, repoUrl), /Invalid release tag/)
  assert.deepEqual(writes, ['create', 'upload', 'edit'])
})

test('an API outage is never interpreted as an absent release', () => {
  const gh = (command, path) => {
    assert.equal(command, 'api')
    if (path.includes('/commits/')) return 'commit'
    throw Error('API unavailable')
  }
  assert.throws(() => publish(gh, tag, 'commit', new Map(), repoUrl), /API unavailable/)
})
