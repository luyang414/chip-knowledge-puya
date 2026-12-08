import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scripts = dirname(fileURLToPath(import.meta.url))
const run = (name, ...args) => execFileSync(process.execPath, [join(scripts, name), ...args], { stdio: 'inherit' })

export function buildCandidate({ stage, bundle, sourcesRoot, templateRoot, module }) {
  const sources = JSON.parse(readFileSync(join(sourcesRoot, 'manifest.json'), 'utf8'))
  assert.equal(sources.series, module.series,
    'source series mismatch: expected ' + module.series + ', got ' + sources.series)
  const data = join(stage, 'data')
  cpSync(join(scripts, '..', 'data'), data, { recursive: true })
  const core = module.inputs.coreJson.slice('raw:'.length)
  const ide = module.inputs.ideCjs.slice('v3:'.length)
  run('export.cjs', templateRoot, data)
  run('export-clock.cjs', '--template-root', templateRoot, '--core', join(sourcesRoot, core), '--output', join(data, 'clock.json'))
  run('export-project-profile.cjs', join(templateRoot, ide), join(data, 'project/profile.json'))
  run('bundle-skill.cjs', stage, sourcesRoot, basename(bundle), data)
}
