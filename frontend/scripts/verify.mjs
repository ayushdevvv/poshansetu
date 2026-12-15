import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const read = (file) => readFileSync(file, 'utf8')
const catalog = JSON.parse(read('src/lib/catalog.json'))
const audio = JSON.parse(read('src/lib/voice.json'))
const clips = JSON.parse(read('src/lib/clips.json'))
for (const [key, values] of Object.entries({ ...catalog, ...audio })) {
  assert(values.length === 3 && values.every((s) => s.trim()), 'Missing translation for ' + key)
}
for (const lang of ['en', 'hi', 'mr']) {
  const mp3 = readFileSync('public/audio/' + lang + '.mp3')
  assert(mp3.length > 10000)
  for (const key of [...Object.keys(audio), ...Array.from({ length: 51 }, (_, i) => String(i))]) {
    assert(clips[lang][key]?.[1] > 0, 'Missing audio for ' + lang + ' ' + key)
  }
}
function check(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name)
    if (item.isDirectory()) {
      check(path)
      continue
    }
    if (!/\.tsx?$/.test(item.name)) continue
    const matches = read(path).matchAll(/\btr\(\s*(?:"([^"\n]+)"|'([^'\n]+)')\s*\)/g)
    for (const [, a, b] of matches) assert(Object.hasOwn(catalog, a || b), path + ' missing ' + (a || b))
  }
}
check('src')
console.log('Verified ' + Object.keys(catalog).length + ' UI keys and all three voice tracks.')
// Invalidate the offline public shell on every asset or voice revision.
if (process.argv.includes('--release')) {
  const hash = createHash('sha256')
  for (const path of [
    'dist/index.html',
    'dist/sw.js',
    ...['en', 'hi', 'mr'].map((l) => 'dist/audio/' + l + '.mp3'),
  ]) {
    hash.update(readFileSync(path))
  }
  writeFileSync('dist/sw.js', read('dist/sw.js').replace('care-5', hash.digest('hex').slice(0, 16)))
}
