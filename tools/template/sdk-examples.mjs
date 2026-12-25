// SDK 官方例程发现与语义提取：入口函数、调用符号、特性与说明。
import { scanCFunctions, toPosix } from './sdk-c.mjs'

function readText(file, fs) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return fs.readFileSync(file, 'latin1')
  }
}

function sortedEntries(fs, dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .slice()
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

function isBoilerplateFile(file) {
  return /^startup_.*\.c$/i.test(file)
}

function collectExampleDirs(sdkRoot, fs, path) {
  const examples = []
  const visit = (dir) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (!entry.isDirectory()) continue
      const full = path.join(dir, entry.name)
      if (entry.name === 'Projects') {
        for (const boardEntry of sortedEntries(fs, full)) {
          if (!boardEntry.isDirectory()) continue
          const boardDir = path.join(full, boardEntry.name)
          for (const [rootName, apiLayer] of [['Example', 'hal'], ['Example_LL', 'll']]) {
            const exampleRoot = path.join(boardDir, rootName)
            if (!fs.existsSync(exampleRoot) || !fs.statSync(exampleRoot).isDirectory()) continue
            for (const peripheralEntry of sortedEntries(fs, exampleRoot)) {
              if (!peripheralEntry.isDirectory()) continue
              const peripheralDir = path.join(exampleRoot, peripheralEntry.name)
              for (const exampleEntry of sortedEntries(fs, peripheralDir)) {
                if (!exampleEntry.isDirectory()) continue
                const exampleDir = path.join(peripheralDir, exampleEntry.name)
                const hasC = hasSourceFiles(exampleDir, fs, path)
                if (hasC) {
                  examples.push({
                    dir: exampleDir,
                    apiLayer,
                    board: boardEntry.name,
                    peripheral: peripheralEntry.name,
                    name: exampleEntry.name,
                  })
                }
              }
            }
          }
        }
      }
      visit(full)
    }
  }
  visit(sdkRoot)
  return examples
}

function hasSourceFiles(dir, fs, path) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (hasSourceFiles(full, fs, path)) return true
    } else if (entry.isFile() && /\.c$/i.test(entry.name) && !isBoilerplateFile(entry.name)) {
      const normalized = toPosix(full).toLowerCase().split('/')
      if (!normalized.some((part) => ['output', 'debug', 'release', 'rte'].includes(part))) return true
    }
  }
  return false
}

function collectSourceFiles(dir, sdkRoot, fs, path, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).slice()
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const relParts = toPosix(path.relative(sdkRoot, full)).toLowerCase().split('/')
      if (relParts.some((part) => ['output', 'debug', 'release', 'rte'].includes(part))) continue
      collectSourceFiles(full, sdkRoot, fs, path, out)
    } else if (entry.isFile() && /\.c$/i.test(entry.name) && !isBoilerplateFile(entry.name)) {
      const relParts = toPosix(path.relative(sdkRoot, full)).toLowerCase().split('/')
      if (relParts.some((part) => ['output', 'debug', 'release', 'rte'].includes(part))) continue
      out.push(full)
    }
  }
  return out
}

function unique(values) {
  return [...new Set(values)]
}

function apiCallsFromBody(body) {
  const calls = []
  const regex = /\b((?:__)?(?:HAL|LL)_[A-Za-z0-9_]+)\s*\(/g
  let match
  while ((match = regex.exec(body)) !== null) calls.push(match[1])
  return unique(calls)
}

function parseReadme(text) {
  const normalized = String(text).replace(/\r\n/g, '\n')
  const section = (starts, stops) => {
    let start = -1
    let marker = ''
    for (const candidate of starts) {
      const found = normalized.indexOf(candidate)
      if (found >= 0) {
        start = found
        marker = candidate
        break
      }
    }
    if (start < 0) return null
    let content = normalized.slice(start + marker.length)
    const stopPositions = stops.map((item) => content.indexOf(item)).filter((value) => value >= 0)
    if (stopPositions.length) content = content.slice(0, Math.min(...stopPositions))
    content = content.replace(/^[=\-\s]+/, '').replace(/[=\-\s]+$/, '')
    const joined = content.split('\n').map((line) => line.trim()).filter(Boolean).join(' ')
    return joined || null
  }
  return {
    zh: section(['功能描述：', '功能描述:'], ['Function descriptions:', '测试环境：', 'Test environment:']),
    en: section(['Function descriptions:'], ['测试环境：', 'Test environment:', '使用步骤：', 'Example execution steps:']),
    raw: normalized.trim() || null,
  }
}

function findReadme(dir, fs, path) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .find((entry) => entry.isFile() && entry.name.toLowerCase() === 'readme.txt')
  } catch {
    return null
  }
}

function featuresOf(apiSymbols, exampleName, relativePath) {
  const upperSymbols = apiSymbols.join(' ').toUpperCase()
  const upperContext = `${exampleName} ${relativePath}`.toUpperCase()
  const features = []
  if (apiSymbols.some((symbol) => symbol.includes('DMA'))) features.push('dma')
  if (upperSymbols.includes('_IT') || upperSymbols.includes('INTERRUPT')) features.push('interrupt')
  if (upperSymbols.includes('POLL') || upperContext.includes('POLL')) features.push('polling')
  return features
}

function entrypointsOf(names) {
  const selected = []
  if (names.includes('main')) selected.push('main')
  for (const name of names) {
    if (name.startsWith('APP_') || name.startsWith('MX_')) {
      if (!selected.includes(name)) selected.push(name)
    }
  }
  return selected.length ? selected : names.slice(0, 1)
}

export function parseSdkExamples(sdkRoot, fs, path) {
  const discovered = collectExampleDirs(sdkRoot, fs, path)
  const records = []
  for (const example of discovered) {
    const sourceFiles = collectSourceFiles(example.dir, sdkRoot, fs, path)
    const byName = new Map()
    for (const file of sourceFiles) {
      const rel = toPosix(path.relative(sdkRoot, file))
      const text = readText(file, fs)
      const functions = scanCFunctions(text, rel, { includeDeclarations: false, returnBody: true })
      for (const fn of functions) {
        if (!fn.body_text) continue
        const calls = apiCallsFromBody(fn.body_text)
        const existing = byName.get(fn.name)
        if (existing) existing.calls = unique([...existing.calls, ...calls])
        else byName.set(fn.name, { name: fn.name, calls })
      }
    }
    const orderedFunctions = [...byName.values()]
    const apiSymbols = unique(orderedFunctions.flatMap((fn) => fn.calls)).sort()
    const functionNames = orderedFunctions.map((fn) => fn.name)
    const relativePath = toPosix(path.relative(sdkRoot, example.dir))
    const readmeEntry = findReadme(example.dir, fs, path)
    const readmeText = readmeEntry ? readText(path.join(example.dir, readmeEntry.name), fs) : ''
    const description = parseReadme(readmeText)
    const features = featuresOf(apiSymbols, example.name, relativePath)
    const entrypoints = entrypointsOf(functionNames)
    const contractPath = `examples/${example.apiLayer}/${example.peripheral.toLowerCase()}/${example.name}/example.json`
    records.push({
      id: `${example.board}:${example.apiLayer}:${example.peripheral}:${example.name}`,
      api_layer: example.apiLayer,
      board: example.board,
      peripheral: example.peripheral,
      name: example.name,
      path: contractPath,
      description,
      entrypoints,
      api_symbols: apiSymbols,
      features,
      source_files: sourceFiles.map((file) => toPosix(path.relative(sdkRoot, file))),
    })
  }
  return records.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
