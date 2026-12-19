import assert from 'node:assert/strict'
import test from 'node:test'
import { ensureBuild, lookupBuild } from './testflight.mjs'

const ready = { processingState: 'VALID', id: 'ios' }
const processing = { processingState: 'PROCESSING' }
const unexpected = () => assert.fail('Unexpected upload or wait')

test('a new build is sent once while awaiting processing', async () => {
  const responses = [undefined, undefined, processing, ready]
  let uploads = 0
  const result = await ensureBuild(() => responses.shift(), () => uploads++, () => {})
  assert.equal(uploads, 1)
  assert.equal(result, ready)
})

test('rerunning either an accepted or processing build does not upload again', async () => {
  assert.equal(await ensureBuild(() => ready, unexpected, unexpected), ready)
  const responses = [processing, ready]
  assert.equal(await ensureBuild(() => responses.shift(), unexpected, () => {}), ready)
})

test('failed queries, expired builds and processing failures stop the job', async () => {
  await assert.rejects(ensureBuild(() => { throw Error('API unavailable') }, unexpected), /API unavailable/)
  await assert.rejects(ensureBuild(() => ({ ...ready, expired: true }), unexpected), /expired/)
  const responses = [undefined, { processingState: 'INVALID' }]
  await assert.rejects(ensureBuild(() => responses.shift(), () => {}, () => {}), /INVALID/)
  await assert.rejects(ensureBuild(() => processing, unexpected, () => {}), /not confirmed/)
})

test('the same build number on another platform or release does not suppress iOS', async () => {
  const row = id => ({
    id, attributes: { version: '10', processingState: 'VALID' },
    relationships: { preReleaseVersion: { data: { id, type: 'preReleaseVersions' } } }
  })
  const release = (id, platform, version) => ({ id, type: 'preReleaseVersions', attributes: { version, platform } })
  const data = [row('mac'), row('old')]
  const get = async (path, query) => {
    assert.equal(path, 'builds')
    assert.equal(query['filter[app]'], 'app')
    assert.equal(query['filter[version]'], '10')
    return { data, included: [release('mac', 'MAC_OS', '2.0.1'), release('old', 'IOS', '2.0'), release('ios', 'IOS', '2.0.1')] }
  }
  assert.equal(await lookupBuild(get, 'app', '2.0.1', '10'), undefined)
  data.push(row('ios'))
  assert.equal((await lookupBuild(get, 'app', '2.0.1', '10')).id, 'ios')
  data.unshift(row('missing'))
  await assert.rejects(lookupBuild(get, 'app', '2.0.1', '10'), /platform/)
})
