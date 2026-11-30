import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('the concert sign lists all README venues with key-free Google Maps links', async () => {
  const { kpopPlaces } = await import('../src/components/sg/kpopPlaces.js')
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
  const section = readme.split('### K-POP 구역과 연결할 실제 장소 후보')[1].split('\n## ')[0]
  const rows = [...section.matchAll(/^\| (.*?) \| \[(.*?)\]\(/gm)]
  assert.equal(rows.length, 5)
  assert.deepEqual(kpopPlaces.map(({ scene, name }) => [scene, name]), rows.map(([, scene, name]) => [scene, name]))

  for (const { name, address, href } of kpopPlaces) {
    const url = new URL(href)
    assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/')
    const params = [['api', '1'], ['query', `${name} ${address}`]]
    if (name === '노들섬') params.push(['query_place_id', 'ChIJ0bUOvQehfDURl2bPSamUqaE'])
    assert.deepEqual([...url.searchParams], params)
    assert.match(address, /^서울 .+ \d+$/)
  }
})
