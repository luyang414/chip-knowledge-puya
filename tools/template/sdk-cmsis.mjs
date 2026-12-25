// CMSIS 设备头 IRQ 提取与 SDK 薄索引生成。
import { toPosix } from './sdk-c.mjs'

function readText(file, fs) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return fs.readFileSync(file, 'latin1')
  }
}

function walkDirs(dir, fs, path, name, out = []) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (!entry.isDirectory()) continue
    const full = path.join(dir, entry.name)
    if (entry.name === name) out.push(full)
    walkDirs(full, fs, path, name, out)
  }
  return out
}

function discoverDeviceHeaders(sdkRoot, fs, path) {
  const headers = []
  for (const deviceDir of walkDirs(sdkRoot, fs, path, 'Device')) {
    const collect = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) collect(full)
        else if (entry.isFile() && entry.name.toLowerCase().endsWith('.h') && path.basename(dir).toLowerCase() === 'include') {
          headers.push(full)
        }
      }
    }
    collect(deviceDir)
  }
  const unique = [...new Set(headers)]
  return unique.sort((a, b) => {
    const left = toPosix(path.relative(sdkRoot, a))
    const right = toPosix(path.relative(sdkRoot, b))
    return left < right ? -1 : left > right ? 1 : 0
  })
}

function cleanComment(comment) {
  let value = String(comment ?? '').trim()
  if (!value) return null
  value = value.replace(/^\/\*[!<]*\s*/, '').replace(/\s*\*\/$/, '')
  return value.split(/\s+/).filter(Boolean).join(' ') || null
}

function parseIrqLines(text, relativePath, fileName) {
  const enumMatch = /typedef\s+enum\s*\{([\s\S]*?)\}\s*IRQn_Type\s*;/.exec(text)
  if (!enumMatch) return []
  const bodyStartLine = text.slice(0, enumMatch.index + enumMatch[0].indexOf('{') + 1).split('\n').length
  const result = []
  const itemPattern = /^\s*([A-Za-z_]\w*)\s*=\s*(-?\d+)\s*,?\s*(\/\*![\s\S]*?\*\/)?/
  const lines = enumMatch[1].split(/\r?\n/)
  for (let offset = 0; offset < lines.length; offset += 1) {
    const match = itemPattern.exec(lines[offset])
    if (!match) continue
    const value = Number(match[2])
    if (value < 0) continue
    result.push({
      name: match[1],
      value,
      comment: cleanComment(match[3] ?? ''),
      sources: [{
        file: fileName,
        path: relativePath,
        start_line: bodyStartLine + offset,
        end_line: bodyStartLine + offset,
      }],
    })
  }
  return result
}

const IRQ_ORDER = (a, b) => Number(a.value) - Number(b.value) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)

export function buildCmsisIrqs(sdkRoot, series, fs, path) {
  const headers = discoverDeviceHeaders(sdkRoot, fs, path)
  const byKey = new Map()
  for (const header of headers) {
    const relativePath = toPosix(path.relative(sdkRoot, header))
    const fileName = path.basename(header)
    const text = readText(header, fs)
    for (const irq of parseIrqLines(text, relativePath, fileName)) {
      const key = `${irq.name}\u0000${irq.value}`
      const existing = byKey.get(key)
      if (existing) existing.sources.push(...irq.sources)
      else byKey.set(key, { ...irq, sources: [...irq.sources] })
    }
  }
  const irqs = [...byKey.values()].sort(IRQ_ORDER)
  return { schema_version: 1, series, irqs }
}

function stripCommentsForIndex(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
}

function joinContinuations(lines) {
  const result = []
  let current = ''
  let startLine = 0
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!current) startLine = i + 1
    if (/\\\s*$/.test(line)) {
      current += `${line.replace(/\\\s*$/, '')} `
    } else {
      current += line
      result.push({ text: current, line: startLine })
      current = ''
    }
  }
  if (current) result.push({ text: current, line: startLine })
  return result
}

function scanIndexMacros(source) {
  const macros = []
  for (const { text, line } of joinContinuations(source.split(/\r?\n/))) {
    const match = text.match(/^\s*#\s*define\s+([A-Za-z_]\w*)([\s\S]*)$/)
    if (!match) continue
    macros.push({
      name: match[1],
      value: match[2].replace(/\/\*[\s\S]*?\*\//g, ' ').trim(),
      line,
    })
  }
  return macros
}

function scanEnumMembers(source) {
  const members = []
  const cleaned = stripCommentsForIndex(source)
  const regex = /(?:typedef\s+)?enum\s*(?:[A-Za-z_]\w*)?\s*\{([\s\S]*?)\}\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)?\s*;/g
  let match
  while ((match = regex.exec(cleaned)) !== null) {
    const enumName = match[2] ? match[2].split(',')[0].trim() : '(anonymous)'
    for (const part of match[1].split(',')) {
      const name = part.split('=')[0].trim()
      if (/^[A-Za-z_]\w*$/.test(name)) members.push({ name, enum: enumName })
    }
  }
  return members
}

function scanInlineFunctions(source) {
  const result = []
  for (const match of source.matchAll(/__STATIC_INLINE\s+\w+\s+(LL_\w+)\s*\(/g)) result.push(match[1])
  return result
}

function collectFiles(dir, fs, path, predicate, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectFiles(full, fs, path, predicate, out)
    else if (predicate(full)) out.push(full)
  }
  return out
}

export function buildSdkIndex(sdkRoot, meta, cmsisIrqs, fs, path) {
  const drivers = path.join(sdkRoot, 'Drivers')
  const scanRoot = fs.existsSync(drivers) ? drivers : sdkRoot
  const files = collectFiles(scanRoot, fs, path, (file) => /\.(h|s|c)$/i.test(file))
  files.sort((a, b) => {
    const left = toPosix(path.relative(scanRoot, a))
    const right = toPosix(path.relative(scanRoot, b))
    return left < right ? -1 : left > right ? 1 : 0
  })
  const headers = []
  const macros = {}
  const enumMembers = {}
  const inlineFunctions = {}
  let sourceCount = 0
  for (const file of files) {
    const relative = toPosix(path.relative(sdkRoot, file))
    if (!/\.h$/i.test(file)) {
      sourceCount += 1
      continue
    }
    headers.push(relative)
    const text = readText(file, fs)
    for (const macro of scanIndexMacros(text)) {
      if (!macros[macro.name]) {
        macros[macro.name] = { value: macro.value, file: relative, line: macro.line }
      } else if (macros[macro.name].file !== relative) {
        if (!macros[macro.name].redefinitions) macros[macro.name].redefinitions = []
        if (macros[macro.name].redefinitions.length < 20) {
          macros[macro.name].redefinitions.push({ file: relative, line: macro.line })
        }
      }
    }
    for (const member of scanEnumMembers(text)) {
      if (!enumMembers[member.name]) enumMembers[member.name] = { enum: member.enum, file: relative }
    }
    for (const fn of scanInlineFunctions(text)) {
      if (!inlineFunctions[fn]) inlineFunctions[fn] = { file: relative }
    }
  }
  const sortedObject = (object) => Object.fromEntries(Object.entries(object)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  const irqs = cmsisIrqs.irqs.map((irq) => irq.name).sort()
  return {
    schemaVersion: 1,
    series: meta.series,
    sdkVersion: meta.sdkVersion,
    treeSha256: meta.treeSha256,
    summary: {
      headers: headers.length,
      sources: sourceCount,
      macros: Object.keys(macros).length,
      enumMembers: Object.keys(enumMembers).length,
      inlineFunctions: Object.keys(inlineFunctions).length,
      irqs: irqs.length,
    },
    irqs,
    headers,
    macros: sortedObject(macros),
    enumMembers: sortedObject(enumMembers),
    inlineFunctions: sortedObject(inlineFunctions),
  }
}
