// SDK C 结构与语义解析：函数、宏、validator、结构体。
// 只读取 `--sources-root` 下的原厂 SDK 源文件；不依赖其他仓库的解析产物。

const CONTROL_KEYWORDS = new Set([
  'if', 'for', 'while', 'switch', 'return', 'else', 'do', 'sizeof', 'case', 'default',
  'goto', 'break', 'continue', 'typedef', 'struct', 'union', 'enum',
])

const PARSER_VERSION = '0.5.0-p6.1'

export function toPosix(value) {
  return String(value).replaceAll('\\', '/')
}

function blankPreserve(text) {
  return text.replace(/[^\r\n]/g, ' ')
}

function countLinesBefore(text, index) {
  let count = 0
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1
  }
  return count + 1
}

function stripCommentsOnly(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\r\n]*/g, ' ')
}

function collapseWhitespace(text) {
  return text.replace(/\s+/g, ' ').trim()
}

function blankMacroAndPreprocessorLines(text) {
  const lines = text.match(/[^\r\n]*(?:\r?\n|$)/g) ?? []
  const out = []
  let inDirective = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (line === '') continue
    const noNewline = line.replace(/\r?\n$/, '')
    if (!inDirective && /^[ \t]*#/.test(noNewline)) inDirective = true
    if (inDirective) {
      // 续行：反斜杠结尾或指令内的跨行块注释
      const opensBlock = /\/\*(?![\s\S]*?\*\/)/.test(noNewline)
      const continues = /\\[ \t]*$/.test(noNewline) || opensBlock
      out.push(line.replace(/[^\r\n]/g, ' '))
      if (!continues) inDirective = false
      continue
    }
    out.push(line)
  }
  return out.join('')
}

function maskCommentsAndStrings(text) {
  const chars = text.split('')
  let i = 0
  while (i < chars.length) {
    const c = chars[i]
    const next = chars[i + 1]
    if (c === '/' && next === '/') {
      let j = i + 2
      while (j < chars.length && chars[j] !== '\n' && chars[j] !== '\r') {
        chars[j] = ' '
        j += 1
      }
      i = j
      continue
    }
    if (c === '/' && next === '*') {
      let j = i + 2
      while (j < chars.length) {
        if (chars[j] === '*' && chars[j + 1] === '/') {
          chars[j] = ' '
          chars[j + 1] = ' '
          j += 2
          break
        }
        if (chars[j] !== '\n' && chars[j] !== '\r') chars[j] = ' '
        j += 1
      }
      chars[i] = ' '
      chars[i + 1] = ' '
      i = j
      continue
    }
    if (c === '"' || c === "'") {
      const quote = c
      chars[i] = ' '
      let j = i + 1
      while (j < chars.length) {
        if (chars[j] === '\\') {
          chars[j] = ' '
          if (j + 1 < chars.length && chars[j + 1] !== '\n' && chars[j + 1] !== '\r') chars[j + 1] = ' '
          j += 2
          continue
        }
        if (chars[j] === quote) {
          chars[j] = ' '
          j += 1
          break
        }
        if (chars[j] !== '\n' && chars[j] !== '\r') chars[j] = ' '
        j += 1
      }
      i = j
      continue
    }
    i += 1
  }
  return chars.join('')
}

export function preprocessForScan(text) {
  let current = text
  current = current.replace(
    /(^[ \t]*#ifdef[ \t]+__cplusplus[ \t]*\r?\n[ \t]*extern[ \t]+"C"[ \t]*\{[ \t]*\r?\n[ \t]*#endif[^\r\n]*)/gm,
    (match) => blankPreserve(match),
  )
  current = current.replace(
    /(^[ \t]*#ifdef[ \t]+__cplusplus[ \t]*\r?\n[ \t]*\}[ \t]*\r?\n[ \t]*#endif[^\r\n]*)/gm,
    (match) => blankPreserve(match),
  )
  current = current.replace(
    /(^[ \t]*#if[^\r\n]*__cplusplus[^\r\n]*\r?\n[ \t]*extern[ \t]+"C"[ \t]*\{[ \t]*\r?\n[ \t]*#endif[^\r\n]*)/gm,
    (match) => blankPreserve(match),
  )
  current = current.replace(
    /(^[ \t]*#if[^\r\n]*__cplusplus[^\r\n]*\r?\n[ \t]*\}[ \t]*\r?\n[ \t]*#endif[^\r\n]*)/gm,
    (match) => blankPreserve(match),
  )
  current = blankMacroAndPreprocessorLines(current)
  current = maskCommentsAndStrings(current)
  return current
}

export function classifyLayer({ symbol = null, file = null, path = null } = {}) {
  if (symbol) {
    if (String(symbol).startsWith('LL_')) return ['ll', 'symbol']
    if (String(symbol).startsWith('HAL_') || String(symbol).startsWith('__HAL_')) return ['hal', 'symbol']
  }
  if (file) {
    const base = toPosix(file).split('/').at(-1) ?? ''
    const stem = base.replace(/\.[^.]+$/, '').toLowerCase()
    if (/(?:^|_)ll(?:_|$)/.test(stem)) return ['ll', 'file']
    if (/(?:^|_)hal(?:_|$)/.test(stem)) return ['hal', 'file']
  }
  if (path) {
    const parts = toPosix(path).toLowerCase().split('/').filter(Boolean)
    if (parts.includes('example_ll') || parts.includes('ll')) return ['ll', 'path']
    if (parts.includes('example') || parts.includes('hal')) return ['hal', 'path']
  }
  return ['unknown', 'unknown']
}

const MODULE_RE = /py32\w*?_(?:hal|ll)_([a-z0-9_]+)\.(?:h|c)$/i

export function moduleOf(file) {
  const base = toPosix(file).split('/').at(-1) ?? ''
  const match = MODULE_RE.exec(base)
  return match ? match[1].toUpperCase() : null
}

export function stripDoxygen(comment) {
  let body = String(comment).trim().replace(/^\/\*\*/, '').replace(/\*\/$/, '')
  body = body.replace(/^\s*\*\s?/gm, '')
  return body.replace(/\n{3,}/g, '\n\n').trim()
}

function briefOf(comment) {
  if (!comment) return null
  const match = /@brief\s+(.+)/.exec(comment)
  if (match) return match[1].trim()
  const sentence = comment.trim().split(/(?<=[.。])\s/)[0]
  return sentence || null
}

function isDocAdjacent(gap) {
  let rest = gap.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
  rest = rest.replace(/^[ \t]*#[^\r\n]*$/gm, '')
  return rest.trim() === ''
}

function findMatchingParen(text, openIndex) {
  let depth = 0
  for (let i = openIndex; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1
    else if (text[i] === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function findMatchingBrace(text, openIndex) {
  let depth = 0
  for (let i = openIndex; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1
    else if (text[i] === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function splitTopLevel(text, separator = ',') {
  const parts = []
  let start = 0
  let depth = 0
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (c === '(' || c === '[' || c === '{') depth += 1
    else if (c === ')' || c === ']' || c === '}') depth -= 1
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  const tail = text.slice(start)
  if (tail.trim()) parts.push(tail)
  return parts.map((part) => part.trim()).filter(Boolean)
}

function parseParameterList(paramsText) {
  const cleaned = stripCommentsOnly(paramsText).replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned === 'void') return []
  const rawParams = splitTopLevel(cleaned)
  const result = []
  for (const raw of rawParams) {
    if (raw === '...') {
      result.push({ name: '...', type: '...' })
      continue
    }
    const fnPtr = /\(\s*\*\s*([A-Za-z_]\w*)\s*\)/.exec(raw)
    if (fnPtr) {
      const name = fnPtr[1]
      const start = fnPtr.index + fnPtr[0].indexOf(name)
      const type = collapseWhitespace(raw.slice(0, start) + raw.slice(start + name.length))
      result.push({ name, type: type || raw })
      continue
    }
    const idMatch = /([A-Za-z_]\w*)\s*((?:\[[^\]]*\]\s*)*)$/.exec(raw)
    if (!idMatch) {
      result.push({ name: null, type: raw })
      continue
    }
    const name = idMatch[1]
    const nameStart = idMatch.index
    const type = collapseWhitespace(raw.slice(0, nameStart))
    if (!type) {
      result.push({ name: null, type: raw })
      continue
    }
    result.push({ name, type })
  }
  return result
}

export function extractValidatorCalls(text) {
  const calls = []
  const regex = /\b(IS_[A-Za-z0-9_]+)\s*\(/g
  let match
  while ((match = regex.exec(text)) !== null) {
    const openIndex = text.indexOf('(', match.index + match[0].length - 1)
    const closeIndex = findMatchingParen(text, openIndex)
    if (closeIndex < 0) continue
    const args = splitTopLevel(text.slice(openIndex + 1, closeIndex))
    calls.push({ name: match[1], arguments: args })
  }
  return calls
}

function collectDocComments(text) {
  const comments = []
  const regex = /\/\*[\s\S]*?\*\//g
  let match
  while ((match = regex.exec(text)) !== null) {
    comments.push({ start: match.index, end: match.index + match[0].length, raw: match[0] })
  }
  return comments
}

function nearestDoxygen(comments, startIndex, originalText) {
  for (let i = comments.length - 1; i >= 0; i -= 1) {
    const comment = comments[i]
    if (comment.end > startIndex) continue
    if (!comment.raw.trimStart().startsWith('/**')) continue
    const gap = originalText.slice(comment.end, startIndex)
    if (isDocAdjacent(gap)) return stripDoxygen(comment.raw)
  }
  return null
}

function parseFunctionHeader(masked, stmtStart, endIndex) {
  let end = endIndex - 1
  while (end > stmtStart && /\s/.test(masked[end])) end -= 1
  if (masked[end] !== ')') return null
  let depth = 0
  let open = -1
  for (let i = end; i >= stmtStart; i -= 1) {
    if (masked[i] === ')') depth += 1
    else if (masked[i] === '(') {
      depth -= 1
      if (depth === 0) {
        open = i
        break
      }
    }
  }
  if (open < 0) return null
  let nameEnd = open - 1
  while (nameEnd > stmtStart && /\s/.test(masked[nameEnd])) nameEnd -= 1
  let nameStart = nameEnd
  while (nameStart >= stmtStart && /[A-Za-z0-9_]/.test(masked[nameStart])) nameStart -= 1
  nameStart += 1
  if (nameStart > nameEnd) return null
  const name = masked.slice(nameStart, nameEnd + 1)
  if (!/^[A-Za-z_]\w*$/.test(name) || CONTROL_KEYWORDS.has(name)) return null
  let nodeStart = stmtStart
  while (nodeStart < nameStart && /\s/.test(masked[nodeStart])) nodeStart += 1
  const prefix = masked.slice(nodeStart, nameStart).trim()
  if (!prefix || /[=();{},]/.test(prefix) || /(?:^|\s)typedef(?:\s|$)/.test(prefix)) return null
  if (prefix.includes('->') || prefix.endsWith('.')) return null
  return { name, prefix, nodeStart, nameStart, nameEnd, paramsOpen: open, paramsClose: end }
}

export function scanCFunctions(text, relativePath, { includeDeclarations = true, returnBody = false } = {}) {
  const sourceFile = toPosix(relativePath).split('/').at(-1)
  const masked = preprocessForScan(text)
  const comments = collectDocComments(text)
  const symbols = []
  const buildRecord = (header, isDefinition, bodyStart = -1, bodyEnd = -1) => {
    const signature = collapseWhitespace(text.slice(header.nodeStart, header.paramsClose + 1))
    const paramsText = text.slice(header.paramsOpen + 1, header.paramsClose)
    const parameters = parseParameterList(paramsText)
    const comment = nearestDoxygen(comments, header.nodeStart, text)
    const startLine = countLinesBefore(text, header.nodeStart)
    const endLine = isDefinition ? countLinesBefore(text, bodyStart) : countLinesBefore(text, header.paramsClose)
    let validationCalls = []
    if (isDefinition && bodyStart >= 0) {
      const bodyText = masked.slice(bodyStart, bodyEnd + 1)
      validationCalls = extractValidatorCalls(bodyText)
    }
    const declType = isDefinition
      ? (relativePath.toLowerCase().endsWith('.c') ? 'definition' : 'inline_definition')
      : 'declaration'
    const record = {
      name: header.name,
      decl_type: declType,
      source_file: sourceFile,
      signature,
      comment,
      start_line: startLine,
      end_line: endLine,
      source_path: toPosix(relativePath),
      parameters,
      validation_calls: validationCalls,
    }
    if (returnBody && isDefinition && bodyStart >= 0) {
      record.body_text = masked.slice(bodyStart, bodyEnd + 1)
    }
    return record
  }
  let stmtStart = 0
  let i = 0
  while (i < masked.length) {
    const ch = masked[i]
    if (ch === ';') {
      if (includeDeclarations) {
        const header = parseFunctionHeader(masked, stmtStart, i)
        if (header && header.name) symbols.push(buildRecord(header, false))
      }
      stmtStart = i + 1
      i += 1
      continue
    }
    if (ch === '{') {
      const header = parseFunctionHeader(masked, stmtStart, i)
      if (header) {
        const close = findMatchingBrace(masked, i)
        const bodyEnd = close < 0 ? masked.length - 1 : close
        symbols.push(buildRecord(header, true, i, bodyEnd))
        i = bodyEnd + 1
        stmtStart = i
        continue
      }
      const close = findMatchingBrace(masked, i)
      const end = close < 0 ? masked.length - 1 : close
      const trimmed = collapseWhitespace(masked.slice(stmtStart, i))
      if (/^extern\s*"C"$/.test(trimmed)) {
        i += 1
        stmtStart = i
        continue
      }
      let next = end + 1
      const rest = masked.slice(next)
      const semi = /^\s*;/.exec(rest)
      if (semi) {
        next += semi[0].length
      } else {
        const looksLikeDeclaration = /^(?:typedef\b|(?:static\s+)?(?:const\s+)?(?:struct|union|enum)\b)/.test(trimmed)
          || trimmed.includes('=')
          || /\w+\s*\[[^\]]*\]\s*$/.test(trimmed)
        if (looksLikeDeclaration) {
          const nextSemi = masked.indexOf(';', end + 1)
          next = nextSemi >= 0 ? nextSemi + 1 : masked.length
        }
      }
      i = next
      stmtStart = i
      continue
    }
    if (ch === '}') {
      i += 1
      stmtStart = i
      continue
    }
    i += 1
  }
  return symbols
}

export function mergeSymbols(rawSymbols, apiLayer = null) {
  const grouped = new Map()
  for (const symbol of rawSymbols) {
    let [layer] = classifyLayer({ symbol: symbol.name, file: symbol.source_file, path: symbol.source_path })
    if (layer === 'unknown' && apiLayer) layer = apiLayer
    const key = `${symbol.name}\u0000${layer}`
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(symbol)
  }
  const rank = { declaration: 0, inline_definition: 1, definition: 2 }
  const confidenceRank = { symbol: 0, file: 1, path: 2, unknown: 3 }
  const nodes = []
  for (const [key, group] of grouped) {
    const [name, layer] = key.split('\u0000')
    const ordered = group.slice().sort((a, b) => (rank[a.decl_type] ?? 3) - (rank[b.decl_type] ?? 3))
    const declaration = ordered.find((item) => item.signature)
    const definition = group.find((item) => item.decl_type === 'definition' || item.decl_type === 'inline_definition')
    const commentSource = (definition && definition.comment ? definition : null) || group.find((item) => item.comment)
    const confidences = group.map((item) => classifyLayer({ symbol: item.name, file: item.source_file, path: item.source_path })[1])
    const confidence = confidences.reduce((best, current) =>
      (confidenceRank[current] < confidenceRank[best] ? current : best), 'unknown')
    const preferred = declaration || definition
    const seen = new Set()
    const nodeSources = []
    for (const item of group) {
      const sourceKey = `${item.source_file}|${item.decl_type}|${item.start_line}|${item.end_line}`
      if (seen.has(sourceKey)) continue
      seen.add(sourceKey)
      nodeSources.push({
        file: item.source_file,
        path: item.source_path,
        decl_type: item.decl_type,
        start_line: item.start_line,
        end_line: item.end_line,
      })
    }
    const module = nodeSources.map((source) => moduleOf(source.file)).find(Boolean) ?? null
    nodes.push({
      name,
      api_layer: layer,
      module,
      kind: 'function',
      brief: commentSource ? briefOf(commentSource.comment) : null,
      description: commentSource ? commentSource.comment : null,
      data: {
        signature: preferred ? preferred.signature : null,
        parameters: preferred ? preferred.parameters.map((item) => ({ ...item })) : [],
        validation_calls: mergeValidationCalls(group),
      },
      sources: nodeSources,
      layer_confidence: confidence,
    })
  }
  return nodes
}

function mergeValidationCalls(group) {
  const result = []
  for (const symbol of group) {
    for (const call of symbol.validation_calls ?? []) {
      if (!result.some((item) => item.name === call.name && canonical(item.arguments) === canonical(call.arguments))) {
        result.push({ name: call.name, arguments: [...call.arguments] })
      }
    }
  }
  return result
}

function unique(values) {
  const result = []
  const seen = new Set()
  for (const value of values) {
    const key = canonical(value)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function parseDoxygenComment(comment) {
  const body = String(comment ?? '').trim().replace(/^\/\*\*/, '').replace(/\*\/$/, '')
  const lines = body.split(/\r?\n/).map((line) => line.replace(/^\s*\*\s?/, '').replace(/\s+$/, ''))
  const parsed = {
    brief: null,
    description: null,
    parameters: new Map(),
    returnDescription: null,
    returnValues: [],
    returnValueDescriptions: new Map(),
  }
  const tagRe = /^@(param|retval|return|brief|note|warning)\b(?:\s*(.*))?$/i
  const paramRe = /^\[([^\]]+)\]\s+(\S+)(?:\s+(.*))?$/
  let current = null
  for (const line of lines) {
    const stripped = line.trim()
    const match = stripped ? tagRe.exec(stripped) : null
    if (match) {
      const tag = match[1].toLowerCase()
      const rest = (match[2] ?? '').trim()
      if (tag === 'note' || tag === 'warning') {
        current = null
      } else if (tag === 'brief') {
        parsed.brief = rest || null
        current = ['brief', null]
      } else if (tag === 'param') {
        const paramMatch = paramRe.exec(rest)
        let direction = null
        let name = ''
        let description = null
        if (paramMatch) {
          direction = paramMatch[1].trim().toLowerCase()
          name = paramMatch[2]
          description = paramMatch[3] || null
        } else {
          const parts = rest.split(/\s+/, 2)
          if (!parts.length || !parts[0]) {
            current = null
            continue
          }
          name = parts[0]
          description = parts.slice(1).join(' ').trim() || null
        }
        parsed.parameters.set(name, { description, direction })
        current = ['param', name]
      } else if (tag === 'retval') {
        const parts = rest.split(/\s+/, 2)
        if (parts.length && parts[0]) {
          const value = parts[0]
          parsed.returnValues.push(value)
          if (parts.length > 1) parsed.returnValueDescriptions.set(value, parts.slice(1).join(' ').trim())
          current = ['retval', value]
        } else {
          current = null
        }
      } else {
        parsed.returnDescription = rest || null
        current = ['return', null]
      }
      continue
    }
    if (!stripped || !current) continue
    const append = (existing, value) => (existing ? `${existing} ${value}` : value)
    if (current[0] === 'brief') parsed.brief = append(parsed.brief, stripped)
    else if (current[0] === 'param' && parsed.parameters.has(current[1])) {
      const item = parsed.parameters.get(current[1])
      item.description = append(item.description, stripped)
    } else if (current[0] === 'retval' && current[1] !== null) {
      const prev = parsed.returnValueDescriptions.get(current[1])
      parsed.returnValueDescriptions.set(current[1], append(prev, stripped))
    } else if (current[0] === 'return') {
      parsed.returnDescription = append(parsed.returnDescription, stripped)
    }
  }
  return parsed
}

function returnTypeOf(signature, name) {
  const index = String(signature).indexOf(name)
  let prefix = index >= 0 ? signature.slice(0, index) : ''
  prefix = prefix.replace(/\b(?:static|extern|inline|__STATIC_INLINE)\b/g, '')
  return collapseWhitespace(prefix) || 'unknown'
}

export function enrichApiNodes(nodes) {
  for (const node of nodes) {
    const parsed = node.description ? parseDoxygenComment(node.description) : parseDoxygenComment('')
    if (parsed.brief) node.brief = parsed.brief
    const syntaxParameters = node.data.parameters ?? []
    const documented = []
    for (const parameter of syntaxParameters) {
      const doc = parsed.parameters.get(parameter.name)
      const item = {
        name: parameter.name,
        type: parameter.type ?? '',
        description: doc ? doc.description : null,
      }
      if (doc && doc.direction) item.direction = doc.direction
      documented.push(item)
    }
    node.data.parameters = documented
    const documentedNames = new Set(parsed.parameters.keys())
    const signatureNames = new Set(syntaxParameters.map((item) => item.name))
    const unmatched = [...documentedNames].filter((name) => !signatureNames.has(name)).sort()
    if (unmatched.length) {
      node.data.documentation_warnings = unmatched.map((name) => ({ type: 'unmatched_parameter', name }))
    }
    const returnInfo = {
      type: returnTypeOf(node.data.signature ?? '', node.name),
      description: parsed.returnDescription,
      values: parsed.returnValues.length ? parsed.returnValues : null,
    }
    if (parsed.returnValueDescriptions.size) {
      returnInfo.value_descriptions = Object.fromEntries(parsed.returnValueDescriptions)
    }
    node.data.return = returnInfo
  }
  return nodes
}

function directAllowedSymbols(definition) {
  const params = new Set(definition.parameters)
  const expression = definition.expression.replace(/[()]/g, ' ')
  const symbols = []
  const regex = /\b([A-Za-z_]\w*)\b\s*==\s*\b([A-Za-z_]\w*)\b/g
  let match
  while ((match = regex.exec(expression)) !== null) {
    const [, left, right] = match
    if (params.has(left) && !params.has(right)) symbols.push(right)
    else if (params.has(right) && !params.has(left)) symbols.push(left)
  }
  return unique(symbols)
}

function valueParameterIndices(definition) {
  const expression = definition.expression.replace(/[()]/g, ' ')
  const indices = []
  definition.parameters.forEach((parameter, index) => {
    const escaped = parameter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\b${escaped}\\b\\s*==|==\\s*\\b${escaped}\\b`).test(expression)) indices.push(index)
  })
  return indices
}

function resolvedAllowedSymbols(definition, definitions, trail = []) {
  if (trail.includes(definition.name)) return []
  const symbols = [...directAllowedSymbols(definition)]
  const regex = /\b(IS_[A-Za-z0-9_]+)\s*\(/g
  let match
  while ((match = regex.exec(definition.expression)) !== null) {
    const target = definitions.get(match[1])
    if (target) symbols.push(...resolvedAllowedSymbols(target, definitions, [...trail, definition.name]))
  }
  return unique(symbols)
}

function bindArgument(argument, parameterNames) {
  const cleaned = String(argument).replace(/\s+/g, '')
  const root = /^([A-Za-z_]\w*)/.exec(cleaned)
  if (!root || !parameterNames.has(root[1])) return null
  const parameterName = root[1]
  let fieldName = null
  if (cleaned.includes('->') || cleaned.includes('.')) {
    const tail = cleaned.split(/->|\./).at(-1)
    fieldName = tail.replace(/\[.*\]$/, '') || null
  }
  return [parameterName, fieldName]
}

function validatorRecord(definition, definitions) {
  return {
    name: definition.name,
    kind: 'validator',
    parameters: [...definition.parameters],
    expression: definition.expression,
    allowed_symbols: resolvedAllowedSymbols(definition, definitions),
    sources: [{ ...definition.sources }],
  }
}

export function enrichValidValues(nodes, definitionsList) {
  const definitions = new Map(definitionsList.map((item) => [item.name, item]))
  const used = new Map()
  for (const node of nodes) {
    const parameters = node.data.parameters ?? []
    const parameterNames = new Set(parameters.map((item) => item.name))
    const validations = []
    const valuesByParameter = new Map()
    for (const call of node.data.validation_calls ?? []) {
      const definition = definitions.get(call.name)
      if (!definition) continue
      used.set(definition.name, definition)
      const allowedSymbols = resolvedAllowedSymbols(definition, definitions)
      const explicit = valueParameterIndices(definition)
      const indices = explicit.length ? explicit : call.arguments.map((_, index) => index)
      for (const index of indices) {
        if (index >= call.arguments.length) continue
        const argument = call.arguments[index]
        const binding = bindArgument(argument, parameterNames)
        if (!binding) continue
        const [parameterName, fieldName] = binding
        const validation = {
          validator: definition.name,
          parameter: parameterName,
          argument,
          allowed_symbols: [...allowedSymbols],
        }
        if (fieldName) validation.field = fieldName
        validations.push(validation)
        if (allowedSymbols.length) {
          const validValue = { validator: definition.name, allowed_symbols: [...allowedSymbols] }
          if (fieldName) validValue.field = fieldName
          if (!valuesByParameter.has(parameterName)) valuesByParameter.set(parameterName, [])
          valuesByParameter.get(parameterName).push(validValue)
        }
      }
    }
    for (const parameter of parameters) {
      const values = valuesByParameter.get(parameter.name)
      if (values && values.length) parameter.valid_values = unique(values)
    }
    node.data.validations = unique(validations)
  }
  return [...used.values()].map((definition) => validatorRecord(definition, definitions))
}

export function parseMacroDefinitionsAndFacts(text, relativePath) {
  const sourceFile = toPosix(relativePath).split('/').at(-1)
  const lines = text.split(/\r?\n/)
  const validatorDefinitions = []
  const macroFacts = []
  let index = 0
  while (index < lines.length) {
    const match = /^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)(?:\(([^)]*)\))?[ \t]*(.*)$/.exec(lines[index])
    if (!match) {
      index += 1
      continue
    }
    const name = match[1]
    const hasParams = match[2] !== undefined
    const startLine = index + 1
    const bodyParts = [(match[3] ?? '').replace(/\s+$/, '')]
    while (/\\\s*$/.test(bodyParts.at(-1)) && index + 1 < lines.length) {
      bodyParts[bodyParts.length - 1] = bodyParts.at(-1).replace(/\\\s*$/, '').replace(/\s+$/, '')
      index += 1
      bodyParts.push(lines[index].trim())
    }
    const expression = bodyParts.filter(Boolean).join(' ')
    const parameters = hasParams ? (match[2] ?? '').split(',').map((item) => item.trim()).filter(Boolean) : []
    const endLine = index + 1
    const sources = [{ file: sourceFile, path: toPosix(relativePath), start_line: startLine, end_line: endLine }]
    if (name.startsWith('IS_')) {
      validatorDefinitions.push({ name, parameters, expression, sources })
    } else {
      const literal = ((value) => {
        const trimmed = value.trim()
        if (/^\(?\s*(?:0[xX][0-9A-Fa-f]+|\d+|"[^"]*"|'[^']*')\s*[uUlL]*\)?$/.test(trimmed)) {
          return trimmed.replace(/^\(|\)$/g, '').trim()
        }
        return null
      })(expression)
      macroFacts.push({
        name,
        kind: hasParams ? 'macro_function' : 'macro_constant',
        api_layer: null,
        module: null,
        parameters,
        value_expression: expression,
        value_literal: literal,
        sources,
      })
    }
    index += 1
  }
  return { validatorDefinitions, macroFacts }
}

export function deduplicateMacroFacts(facts) {
  const result = []
  const byKey = new Map()
  for (const fact of facts) {
    const key = canonical([fact.name, fact.kind, fact.api_layer, fact.module])
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, fact)
      result.push(fact)
      continue
    }
    if (existing.value_expression === fact.value_expression) {
      existing.sources.push(...fact.sources)
      continue
    }
    const conflict = { value_expression: fact.value_expression, sources: fact.sources }
    if (!existing.conflicting_definitions) existing.conflicting_definitions = []
    if (!existing.conflicting_definitions.some((item) => canonical(item) === canonical(conflict))) {
      existing.conflicting_definitions.push(conflict)
    }
  }
  return result
}

const STRUCT_RE = /typedef\s+struct(?:\s+[A-Za-z_][A-Za-z0-9_]*)?\s*\{([\s\S]*?)\}\s*([A-Za-z_][A-Za-z0-9_]*TypeDef)\s*;/g
const FIELD_RE = /^\s*([A-Za-z_][A-Za-z0-9_\s*]+?)\s+([A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?)\s*;/

export function parseStructFacts(text, relativePath) {
  const sourceFile = toPosix(relativePath).split('/').at(-1)
  const facts = []
  STRUCT_RE.lastIndex = 0
  let match
  while ((match = STRUCT_RE.exec(text)) !== null) {
    const name = match[2]
    if (!name.endsWith('_InitTypeDef') && !name.endsWith('_HandleTypeDef')) continue
    const startLine = countLinesBefore(text, match.index)
    const endLine = countLinesBefore(text, match.index + match[0].length)
    const fields = []
    match[1].split(/\r?\n/).forEach((rawLine, offset) => {
      const line = rawLine.replace(/\/\*[\s\S]*?\*\//g, '').split('//')[0]
      const field = FIELD_RE.exec(line)
      if (field && !field[2].includes('(')) {
        fields.push({
          name: field[2],
          type: collapseWhitespace(field[1]),
          line: startLine + offset,
        })
      }
    })
    facts.push({
      name,
      kind: name.endsWith('_InitTypeDef') ? 'init' : 'handle',
      fields,
      module: moduleOf(sourceFile),
      sources: [{
        file: sourceFile,
        path: toPosix(relativePath),
        start_line: startLine,
        end_line: endLine,
      }],
    })
  }
  return facts
}

export function listDriverFiles(sdkRoot, fs, path) {
  const files = []
  const driverRoots = []
  const visitForDrivers = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const full = path.join(dir, entry.name)
      if (entry.name === 'Drivers') driverRoots.push(full)
      visitForDrivers(full)
    }
  }
  visitForDrivers(sdkRoot)
  for (const driversDir of driverRoots.sort()) {
    for (const driverEntry of fs.readdirSync(driversDir, { withFileTypes: true })) {
      if (!driverEntry.isDirectory()) continue
      const driverDir = path.join(driversDir, driverEntry.name)
      for (const [subdir, pattern] of [['Inc', /\.h$/i], ['Src', /\.c$/i]]) {
        const directory = path.join(driverDir, subdir)
        if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) continue
        const collect = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) collect(full)
            else if (entry.isFile() && pattern.test(entry.name)) {
              files.push({
                abs: full,
                rel: toPosix(path.relative(sdkRoot, full)),
                file: entry.name,
              })
            }
          }
        }
        collect(directory)
      }
    }
  }
  const uniqueFiles = new Map(files.map((item) => [item.rel, item]))
  return [...uniqueFiles.values()].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
}

export { PARSER_VERSION }
