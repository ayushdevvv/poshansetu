import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const read = (file) => readFileSync(file, 'utf8')
const catalog = JSON.parse(read('src/lib/catalog.json'))
const audio = JSON.parse(read('src/lib/voice.json'))
for (const [key, values] of Object.entries({ ...catalog, ...audio })) {
  assert(values.length === 3 && values.every((s) => s.trim()), 'Missing translation for ' + key)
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
assert(read('src/lib/language.tsx').includes("code: 'bn-IN'"), 'Missing Bengali speech option')
assert(read('src/lib/language.tsx').includes("code: 'te-IN'"), 'Missing Telugu speech option')
const languageSource = read('src/lib/language.tsx')
assert((languageSource.match(/code: '[a-z]{2,3}-IN'/g) || []).length === 23, 'Expected 23 dictation language options')
const mcpSource = read('src/pages/DigitalMCPCard.tsx')
const mcpOcrLanguages = [...mcpSource.matchAll(/\{ value: '([a-z]+)', label:/g)].map((m) => m[1]).filter((code) => code !== 'auto')
assert(new Set(mcpOcrLanguages).size === 23, 'Expected 23 MCP card language options')
assert(!JSON.stringify(catalog).toLowerCase().includes('illustrative'), 'Avoid user-facing illustrative labels')
assert(!JSON.stringify(catalog).includes('100%'), 'Avoid absolute percentage claims in UI copy')
console.log('Verified ' + Object.keys(catalog).length + ' UI keys and the regional speech language selector.')
// Invalidate the offline public shell on every asset or voice revision.
if (process.argv.includes('--release')) {
  const hash = createHash('sha256')
  for (const path of [
    'dist/index.html',
    'dist/sw.js',
  ]) {
    hash.update(readFileSync(path))
  }
  writeFileSync('dist/sw.js', read('dist/sw.js').replace(/care-[a-zA-Z0-9-]+/, hash.digest('hex').slice(0, 16)))
}
