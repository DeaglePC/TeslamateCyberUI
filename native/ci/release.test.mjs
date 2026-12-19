import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { publish, releaseFiles } from './release.mjs'

function staging(t, names) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of names) writeFileSync(join(dir, name), name)
  return dir
}

const apk = 'Watt-a-Drive.apk'
const ipa = 'Watt-a-Drive.ipa'
const mac = 'Watt-a-Drive-macOS-notarized.zip'
const tag = 'v2.0.2'

test('only signed packages and their checksum file reach the release', t => {
  const dir = staging(t, [apk, ipa, mac, 'Watt-a-Drive-dSYMs.zip', 'other.zip'])
  const sums = releaseFiles(dir)
  assert.deepEqual([...sums.keys()], [apk, ipa, mac, 'SHA256SUMS'])
  assert.equal(readFileSync(join(dir, 'SHA256SUMS'), 'utf8'),
    [apk, ipa, mac].map(name => sums.get(name) + '  ' + name + '\n').join(''))
})

test('missing, ad hoc, empty or linked packages stop publication', t => {
  const dir = staging(t, [apk, 'Watt-a-Drive-unsigned.xcarchive.zip', 'Watt-a-Drive-macOS-adhoc.zip'])
  assert.throws(() => releaseFiles(dir), /macOS/)
  writeFileSync(join(dir, mac), 'mac')
  assert.throws(() => releaseFiles(dir), /Watt-a-Drive.ipa/)
  writeFileSync(join(dir, ipa), '')
  assert.throws(() => releaseFiles(dir), /Invalid release file/)
  rmSync(join(dir, ipa))
  symlinkSync(join(dir, apk), join(dir, ipa))
  assert.throws(() => releaseFiles(dir), /Invalid release file/)
})

test('a new tag publishes once, retries only add missing assets, and conflicts stop the job', () => {
  const sums = new Map([[apk, '123'], [ipa, '456']])
  const writes = []
  let release
  const gh = (command, action, ref, ...args) => {
    if (command === 'api') return action.includes('/commits/') ? 'commit' : release ? tag : ''
    assert.equal(ref, tag)
    if (action === 'view') return JSON.stringify(release)
    writes.push(action)
    if (action === 'create') {
      assert.ok(args.includes('--verify-tag'))
      assert.deepEqual(args.slice(-2), [apk, ipa])
      release = { name: 'Watt a Drive ' + tag, assets: [], url: 'link' }
    } else if (action === 'upload') {
      assert.deepEqual(args, [ipa])
    } else if (action === 'edit') {
      release.isDraft = false
      return
    } else assert.fail(action)
    for (const name of args.filter(arg => sums.has(arg))) {
      release.assets.push({ name, digest: 'sha256:' + sums.get(name), state: 'uploaded' })
    }
  }
  assert.equal(publish(gh, tag, 'commit', sums), 'link')
  assert.equal(publish(gh, tag, 'commit', sums), 'link')
  assert.deepEqual(writes, ['create'])
  release.isDraft = true
  release.assets.pop()
  assert.equal(publish(gh, tag, 'commit', sums), 'link')
  release.assets[0].digest = 'sha256:other'
  assert.throws(() => publish(gh, tag, 'commit', sums), /Conflicting/)
  assert.throws(() => publish(gh, tag, 'moved', sums), /no longer points/)
  assert.throws(() => publish(gh, 'main', 'commit', sums), /Invalid release tag/)
  assert.deepEqual(writes, ['create', 'upload', 'edit'])
})

test('an API outage is never interpreted as an absent release', () => {
  const gh = (command, path) => {
    assert.equal(command, 'api')
    if (path.includes('/commits/')) return 'commit'
    throw Error('API unavailable')
  }
  assert.throws(() => publish(gh, tag, 'commit', new Map()), /API unavailable/)
})
