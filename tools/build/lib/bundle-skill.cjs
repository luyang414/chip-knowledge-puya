const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

function finalizeKnowledgeManifest(root) {
  const manifestPath = path.join(root, 'manifest.json')
  const manifest = readJson(manifestPath)
  const files = []
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        visit(full)
      } else {
        const relative = path.relative(root, full).replace(/\\/g, '/')
        if (relative !== 'manifest.json') {
          files.push({ path: relative, sha256: sha256(full), bytes: fs.statSync(full).size })
        }
      }
    }
  }
  visit(root)
  files.sort((a, b) => a.path.localeCompare(b.path))
  manifest.formatVersion = manifest.formatVersion || 'mcu-template-pack-sample/2'
  manifest.files = files
  manifest.content_fingerprint = 'sha256:' + createHash('sha256')
    .update(JSON.stringify({ ...manifest, files })).digest('hex')
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
}

function copySources(prepared, target, knowledge, profile, skill) {
  const sourceManifest = readJson(path.join(prepared, 'manifest.json'))
  const { series, sources, retrieval } = sourceManifest
  const { distribution, license } = skill
  assert.equal(series, knowledge.series)
  const sdk = Object.values(sources).find(({ kind }) => kind === 'sdk')
  assert.equal(sdk?.version, knowledge.codeReference.sdkVersion, 'SDK version does not match the code reference')

  function copy(relativePath, destinationPath = relativePath) {
    for (const value of [relativePath, destinationPath]) {
      assert.ok(value.split('/').every((part) => part && part !== '.' && part !== '..' && !/[:\\]/.test(part)),
        'Invalid source path: ' + value)
    }
    const destination = path.join(target, destinationPath)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.cpSync(path.join(prepared, relativePath), destination, { recursive: true })
    return destination
  }

  const bundled = {}
  for (const [id, entry] of Object.entries(sources)) {
    const { original, sections, document, sectionCount, ...metadata } = entry
    const destination = entry.kind === 'sdk'
      ? path.posix.join('sdk', path.basename(original))
      : path.posix.join('originals', path.basename(original))
    const copied = copy(original, destination)
    if (entry.kind !== 'sdk') {
      assert.equal('sha256:' + sha256(copied), entry.fingerprint, original)
    }
    bundled[id] = { ...metadata, distribution, license, original: destination }
  }

  const chunks = copy(retrieval.path, 'chunks.jsonl')
  assert.equal(sha256(chunks), retrieval.sha256, retrieval.path)
  const manifest = {
    series,
    distribution,
    sources: bundled,
    contents: buildSourceContents({ manifest: { sources: bundled }, sourcesRoot: target, series, profile }),
    retrieval: { path: retrieval.path, sha256: retrieval.sha256, count: retrieval.count }
  }
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
}

const [parent, preparedArg, nameArg, dataArg, moduleRootArg] = process.argv.slice(2)
assert.ok(parent && moduleRootArg,
  'Usage: node tools/build/lib/bundle-skill.cjs <output-parent> <prepared-sources-root> [output-name] [staged-data-root] <series-module-root>')
const moduleRoot = path.resolve(moduleRootArg)
const repoRoot = path.resolve(moduleRoot, '..', '..', '..', '..')
const { buildSourceContents } = require(path.join(repoRoot, 'tools/build/lib/source-contents.cjs'))
const { bundleQuery } = require(path.join(repoRoot, 'tools/query/bundle.cjs'))
const { skill } = require(path.join(moduleRoot, 'module.json'))

const dataRoot = dataArg ? path.resolve(dataArg) : path.join(moduleRoot, 'data')
const prepared = preparedArg
  ? path.resolve(preparedArg)
  : process.env.RAW_ROOT
assert.ok(prepared, 'prepared sources root or RAW_ROOT is required')
const outputName = nameArg || process.env.SKILL_OUT_NAME || 'skill-bundle'
const destination = fs.realpathSync(parent)
const output = path.join(destination, outputName)
assert.ok(!fs.existsSync(output), 'Output already exists: ' + output)

const staging = fs.mkdtempSync(path.join(destination, '.' + outputName + '-'))
try {
  fs.cpSync(path.join(moduleRoot, 'skill'), staging, { recursive: true })
  fs.writeFileSync(path.join(staging, 'query.cjs'), bundleQuery())
  const bundledKnowledge = path.join(staging, 'references', 'knowledge')
  // v3-aliases.json 只服务模板交接导出，不进入知识包分发内容。
  const excludedKnowledgeFiles = new Set(['v3-aliases.json'])
  fs.cpSync(dataRoot, bundledKnowledge, {
    recursive: true,
    filter: (source) => !excludedKnowledgeFiles.has(path.relative(dataRoot, source).replace(/\\/g, '/')),
  })
  const knowledge = readJson(path.join(dataRoot, 'manifest.json'))
  const profile = readJson(path.join(dataRoot, 'project', 'profiles', knowledge.series + '.json'))
  copySources(prepared, path.join(staging, 'references', 'sources'), knowledge, profile, skill)
  finalizeKnowledgeManifest(bundledKnowledge)
  fs.renameSync(staging, output)
  console.log(output)
} finally {
  if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true })
}
