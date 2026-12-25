// 将解析后的 SDK 结构与例程模型编译为 V3 消费的 template-contract/1.1。
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {
  classifyLayer,
  deduplicateMacroFacts,
  enrichApiNodes,
  enrichValidValues,
  listDriverFiles,
  mergeSymbols,
  moduleOf,
  parseMacroDefinitionsAndFacts,
  parseStructFacts,
  scanCFunctions,
} from './sdk-c.mjs'
import { parseSdkExamples } from './sdk-examples.mjs'
import { buildCmsisIrqs, buildSdkIndex } from './sdk-cmsis.mjs'
import { HANDOFF_PARSER } from './spec.mjs'

const CONTRACT_VERSION = '1.1'
const SCHEMA_VERSION = '1.1'
const PARSER_VERSION = HANDOFF_PARSER.version
const EXAMPLE_ALIASES = {
  TIMER1: 'TIM', TIMER3: 'TIM', TIMER16: 'TIM', TIMER17: 'TIM',
  TIM1: 'TIM', TIM3: 'TIM', TIM16: 'TIM', TIM17: 'TIM',
}
const CAPABILITY_WORDS = new Set([
  'async', 'sync', 'half_duplex', 'lin', 'irda', 'smartcard',
  'multiprocessor', 'hwflow', 'rs485_de', 'spi', 'i2c', 'pwm',
  'encoder', 'input_capture', 'output_compare', 'oversampling', 'wakeup',
])

const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const sortedObject = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => compareText(a, b)))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const jsonBytes = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8')

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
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

function uniqueStrings(values) {
  return [...new Set(values)]
}

function readTextFile(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return fs.readFileSync(file, 'latin1')
  }
}

class EvidenceIndex {
  constructor(sourceId, sourceSha256) {
    this.sourceId = sourceId
    this.sourceSha256 = sourceSha256
    this.entries = {}
    this.keys = new Map()
  }

  addSource(source) {
    const cleaned = {
      kind: 'source',
      path: source.path,
      file: source.file,
      ...(source.decl_type ? { decl_type: source.decl_type } : {}),
      start_line: source.start_line,
      end_line: source.end_line,
    }
    return this.#add(cleaned, () => ({
      source_id: this.sourceId,
      ...(source.decl_type ? { decl_type: source.decl_type } : {}),
      path: source.path,
      file: source.file,
      start_line: source.start_line,
      end_line: source.end_line,
      status: 'observed',
      authority: 'sdk',
      source_sha256: this.sourceSha256,
    }))
  }

  addExample(examplePath) {
    const cleaned = { kind: 'example', path: examplePath }
    return this.#add(cleaned, () => ({
      source_id: this.sourceId,
      path: examplePath,
      file: 'example.json',
      status: 'observed',
      authority: 'sdk',
      source_sha256: this.sourceSha256,
    }))
  }

  #add(cleaned, buildEntry) {
    const key = canonical(cleaned)
    const known = this.keys.get(key)
    if (known) return known
    const id = `ev-${String(this.keys.size + 1).padStart(5, '0')}`
    this.entries[id] = buildEntry()
    this.keys.set(key, id)
    return id
  }
}

function addSourceRefs(sources, evidence) {
  return uniqueStrings((sources ?? []).map((source) => evidence.addSource(source)))
}

function parameterFacts(entry, evidence, validatorsByName) {
  const apiRefs = addSourceRefs(entry.sources, evidence)
  const parameters = []
  for (const parameter of entry.parameters ?? []) {
    const item = { ...parameter }
    if (Array.isArray(parameter.valid_values) && parameter.valid_values.length) {
      const values = parameter.valid_values.map((value) => {
        const resolved = { ...value }
        let refs = [...apiRefs]
        refs.push(...addSourceRefs(validatorsByName.get(String(value.validator)) ?? [], evidence))
        refs = uniqueStrings(refs)
        if (refs.length) resolved.evidence_refs = refs
        return resolved
      })
      item.valid_values = values
    }
    parameters.push(item)
  }
  return parameters
}

function apiFacts(functions, evidence, validatorsByName, module) {
  return functions.map((entry) => ({
    name: entry.name,
    kind: 'function',
    api_layer: entry.api_layer,
    module: entry.module || '',
    signature: entry.data.signature,
    brief: entry.brief,
    parameters: parameterFacts(
      {
        sources: entry.sources,
        parameters: entry.data.parameters,
      },
      evidence,
      validatorsByName,
    ),
    return: entry.data.return,
    validations: entry.data.validations ?? [],
    layer_confidence: entry.layer_confidence,
    evidence_refs: addSourceRefs(entry.sources, evidence),
    artifact: `template-contract/${module.toUpperCase()}.json`,
  }))
}

function validatorFacts(validators, evidence) {
  return validators.map((entry) => ({
    name: entry.name,
    kind: 'validator',
    api_layer: entry.api_layer,
    module: entry.module || '',
    parameters: [...(entry.parameters ?? [])],
    expression: entry.expression,
    allowed_symbols: [...(entry.allowed_symbols ?? [])],
    evidence_refs: addSourceRefs(entry.sources, evidence),
  }))
}

function macroFacts(macros, evidence) {
  return macros.map((entry) => {
    let refs = addSourceRefs(entry.sources, evidence)
    const item = {
      name: entry.name,
      kind: entry.kind,
      api_layer: entry.api_layer,
      module: entry.module || '',
      parameters: [...(entry.parameters ?? [])],
      value_expression: entry.value_expression,
      value_literal: entry.value_literal,
    }
    if (Array.isArray(entry.conflicting_definitions) && entry.conflicting_definitions.length) {
      item.conflicting_definitions = entry.conflicting_definitions.map((conflict) => ({
        value_expression: conflict.value_expression,
        sources: conflict.sources,
      }))
      for (const conflict of entry.conflicting_definitions) {
        refs = uniqueStrings([...refs, ...addSourceRefs(conflict.sources, evidence)])
      }
    }
    item.evidence_refs = refs
    return item
  })
}

function typeFacts(types, evidence) {
  return types.map((struct) => {
    const structRefs = addSourceRefs(struct.sources, evidence)
    const fields = struct.fields.map((field) => {
      const fieldSources = (struct.sources ?? []).map((source) => ({
        ...source,
        ...(field.line !== undefined && field.line !== null ? { start_line: field.line, end_line: field.line } : {}),
      }))
      const refs = addSourceRefs(fieldSources, evidence)
      return {
        ...field,
        status: 'observed',
        evidence_refs: refs.length ? refs : structRefs,
      }
    })
    return {
      name: struct.name,
      kind: struct.kind,
      status: 'observed',
      fields,
      evidence_refs: structRefs,
    }
  })
}

function exampleFacts(examples, evidence) {
  return examples.map((example) => ({
    id: example.id,
    name: example.name,
    api_layer: example.api_layer,
    board: example.board,
    peripheral: example.peripheral,
    description: example.description,
    entrypoints: [...(example.entrypoints ?? [])],
    api_symbols: [...(example.api_symbols ?? [])],
    features: [...(example.features ?? [])],
    path: example.path,
    evidence_refs: [evidence.addExample(example.path)],
  }))
}

function projectableFunctions(functions) {
  return functions.filter((item) => ['hal', 'll'].includes(String(item.api_layer || '').toLowerCase()))
}

function capabilitiesOf(functions, examples, module) {
  const names = functions.map((item) => String(item.name || '').toLowerCase()).join(' ')
  const featureValues = examples.flatMap((item) => item.features ?? []).map((feature) => String(feature).toLowerCase())
  const capabilities = new Set(featureValues.filter((feature) => CAPABILITY_WORDS.has(feature)))
  if (['UART', 'USART', 'SCI'].includes(module.toUpperCase()) &&
    /hal_(?:uart|usart).*?(?:transmit|receive)|hal_(?:uart|usart)/.test(names)) {
    capabilities.add('async')
  }
  return [...capabilities].sort(compareText)
}

function dependenciesOf(examples) {
  const symbols = unique(examples.flatMap((item) => item.api_symbols ?? []))
  const categories = {
    clock: { values: [], status: 'unavailable', reason: 'No clock dependency observed in official examples.' },
    irq_nvic: { values: [], status: 'unavailable', reason: 'No IRQ/NVIC relationship resolver has observed this module.' },
    dma: { values: [], status: 'unavailable', reason: 'No DMA request/channel resolver has observed this module.' },
    gpio_af: { values: [], status: 'unavailable', reason: 'No GPIO/AF signal resolver has observed this module.' },
  }
  const dependencies = []
  for (const symbol of symbols) {
    let kind = null
    let category = null
    if (symbol.startsWith('__HAL_RCC_') || /LL_.*CLOCK/.test(symbol)) {
      kind = 'clock'
      category = 'clock'
    } else if (symbol.includes('NVIC') || symbol.endsWith('IRQHandler')) {
      kind = 'nvic'
      category = 'irq_nvic'
    } else if (symbol.includes('DMA')) {
      kind = 'dma'
      category = 'dma'
    } else if (symbol.includes('GPIO')) {
      kind = 'gpio'
      category = 'gpio_af'
    }
    if (!kind) continue
    const evidenceRefs = uniqueStrings(examples
      .filter((item) => (item.api_symbols ?? []).includes(symbol))
      .flatMap((item) => item.evidence_refs ?? []))
    const item = { kind, symbol, status: 'observed', evidence_refs: evidenceRefs }
    dependencies.push(item)
    categories[category].values.push(item)
  }
  for (const category of Object.values(categories)) {
    if (category.values.length) {
      category.status = 'observed'
      delete category.reason
    }
  }
  return {
    values: dependencies,
    status: dependencies.length ? 'observed' : 'unavailable',
    categories,
  }
}

function configurationFieldsOf(typeFactsList, functions) {
  const result = new Map()
  const ensure = (field) => {
    if (!result.has(field)) {
      result.set(field, {
        name: field,
        options: [],
        validators: [],
        api_layers: [],
        evidence_refs: [],
        status: 'observed',
      })
    }
    return result.get(field)
  }
  for (const fn of functions) {
    for (const parameter of fn.parameters ?? []) {
      for (const valid of parameter.valid_values ?? []) {
        const field = valid.field
        if (!field) continue
        const item = ensure(field)
        item.options = uniqueStrings([...item.options, ...(valid.allowed_symbols ?? [])])
        if (valid.validator) item.validators = uniqueStrings([...item.validators, valid.validator])
        if (fn.api_layer) item.api_layers = uniqueStrings([...item.api_layers, fn.api_layer])
        item.evidence_refs = uniqueStrings([...item.evidence_refs, ...(valid.evidence_refs ?? [])])
      }
    }
  }
  for (const struct of typeFactsList) {
    if (struct.kind !== 'init') continue
    for (const field of struct.fields ?? []) {
      if (!field.name) continue
      const item = ensure(field.name)
      if (field.type !== undefined) item.type = field.type
      item.evidence_refs = uniqueStrings([...item.evidence_refs, ...(field.evidence_refs ?? [])])
    }
  }
  return [...result.values()].sort((a, b) => compareText(a.name, b.name))
}

function buildTemplateContract({
  module,
  functions,
  macros,
  validators,
  types,
  examples,
  meta,
  delivery,
}) {
  const evidence = new EvidenceIndex(meta.sourceId, meta.treeSha256)
  const validatorsByName = new Map(validators.map((item) => [item.name, item.sources ?? []]))
  const api = apiFacts(functions, evidence, validatorsByName, module)
  const macroRows = macroFacts(macros, evidence)
  const validatorRows = validatorFacts(validators, evidence)
  const exampleRows = exampleFacts(examples, evidence)
  const typeRows = typeFacts(types, evidence)
  const projectable = projectableFunctions(api)
  const capabilities = capabilitiesOf(projectable, exampleRows, module)
  const initFunctions = projectable.filter((item) => /_init$/i.test(String(item.name || '')))
  const resolvedCapabilities = {
    fact_type: `${module.toLowerCase()}.capabilities`,
    value: capabilities,
    authority: 'sdk',
    status: 'derived',
    resolution_rule_id: 'template-matcher-capabilities-v1',
    evidence_refs: uniqueStrings(projectable.flatMap((item) => item.evidence_refs ?? [])),
  }
  return {
    contract_version: CONTRACT_VERSION,
    schema_version: SCHEMA_VERSION,
    parser_version: PARSER_VERSION,
    identity: { module: module.toUpperCase(), sdk_version: meta.sdkVersion, source_id: meta.sourceId },
    delivery: { ...delivery },
    facts: {
      api,
      macros: macroRows,
      validators: validatorRows,
      types: typeRows,
      examples: exampleRows,
    },
    fact_resolution: {
      initialization: {
        fact_type: `${module.toLowerCase()}.initialization`,
        value: initFunctions.map((item) => item.name),
        authority: 'sdk',
        status: initFunctions.length ? 'observed' : 'unavailable',
        evidence_refs: uniqueStrings(initFunctions.flatMap((item) => item.evidence_refs ?? [])),
      },
      capabilities: resolvedCapabilities,
    },
    capabilities: { values: capabilities, status: 'derived' },
    template_projection: {
      configuration_fields: configurationFieldsOf(typeRows, projectable),
      signals: {
        values: [],
        status: 'unavailable',
        reason: 'No dedicated signal resolver in SDK parser output.',
      },
      dependencies: dependenciesOf(exampleRows),
    },
    evidence: evidence.entries,
    integrity: { source_sha256: meta.treeSha256, status: 'complete' },
  }
}

function loadSdkModel(ctx) {
  const root = path.join(ctx.sourcesRoot, ctx.sdkSource.path)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error('SDK 源目录不存在: ' + root)
  }
  const driverFiles = listDriverFiles(root, fs, path)
  if (!driverFiles.length) throw new Error('SDK 中未找到 Drivers 驱动文件: ' + root)
  const rawSymbols = []
  const macroFactsRaw = []
  const validatorDefinitions = []
  const typeFactsRaw = []
  for (const file of driverFiles) {
    const text = readTextFile(file.abs)
    rawSymbols.push(...scanCFunctions(text, file.rel))
    const macros = parseMacroDefinitionsAndFacts(text, file.rel)
    validatorDefinitions.push(...macros.validatorDefinitions)
    macroFactsRaw.push(...macros.macroFacts)
    typeFactsRaw.push(...parseStructFacts(text, file.rel))
  }
  const nodes = mergeSymbols(rawSymbols)
  enrichApiNodes(nodes)
  const usedValidators = enrichValidValues(nodes, validatorDefinitions)
  const validatorModules = {}
  for (const node of nodes) {
    if (!node.module) continue
    for (const validation of node.data.validations ?? []) {
      validatorModules[validation.validator] = node.module
    }
  }
  const validators = usedValidators.map((record) => {
    const sourceFile = record.sources[0]?.file ?? ''
    const [layer] = classifyLayer({ file: sourceFile })
    return {
      ...record,
      api_layer: layer,
      module: validatorModules[record.name] ?? null,
      sources: record.sources,
    }
  })
  const macros = macroFactsRaw.map((fact) => {
    const sourceFile = fact.sources[0]?.file ?? ''
    const [layer] = classifyLayer({ symbol: fact.name, file: sourceFile })
    return {
      ...fact,
      api_layer: layer,
      module: moduleOf(sourceFile),
      sources: fact.sources,
    }
  })
  const dedupedMacros = deduplicateMacroFacts(macros)
  const types = typeFactsRaw.map((item) => ({ ...item }))
  const examples = parseSdkExamples(root, fs, path)
  const moduleKeys = new Set()
  for (const item of [...nodes, ...dedupedMacros, ...validators, ...types]) {
    moduleKeys.add((item.module || '_UNKNOWN').toUpperCase())
  }
  for (const example of examples) {
    const owner = EXAMPLE_ALIASES[String(example.peripheral).toUpperCase()] || String(example.peripheral).toUpperCase()
    if (!moduleKeys.has(owner)) moduleKeys.add('_UNKNOWN')
  }
  const modules = {}
  for (const module of [...moduleKeys].sort(compareText)) {
    modules[module] = {
      functions: nodes.filter((item) => (item.module || '_UNKNOWN').toUpperCase() === module),
      macros: dedupedMacros.filter((item) => (item.module || '_UNKNOWN').toUpperCase() === module),
      validators: validators.filter((item) => (item.module || '_UNKNOWN').toUpperCase() === module),
      types: types.filter((item) => (item.module || '_UNKNOWN').toUpperCase() === module),
      examples: examples.filter((example) => {
        const rawOwner = String(example.peripheral || '').toUpperCase()
        const mapped = EXAMPLE_ALIASES[rawOwner] || rawOwner
        const owner = moduleKeys.has(mapped) ? mapped : '_UNKNOWN'
        return owner === module
      }),
    }
  }
  return { root, modules, allExamples: examples, driverFiles }
}

export function buildSdkBundle(ctx) {
  const version = ctx.profile.sdk.version
  const treeSha256 = ctx.verified[ctx.sdkSource.id].replace(/^sha256-tree:/, '')
  const distribution = ctx.module.skill.distribution
  const meta = {
    series: ctx.module.series,
    sdkVersion: version,
    sourceId: ctx.sdkSource.id,
    treeSha256,
    distribution,
  }
  const { root, modules } = loadSdkModel(ctx)
  const delivery = distribution === 'distributable'
    ? { source_mode: 'knowledge_contract', publish_state: 'published', review_required: false }
    : { source_mode: 'local_sdk_fallback', publish_state: 'ephemeral', review_required: true }
  const sdkDirRel = `sdk/${version}`
  const files = new Map()
  const contracts = {}
  for (const module of Object.keys(modules).sort(compareText)) {
    const contract = buildTemplateContract({
      module,
      ...modules[module],
      meta,
      delivery,
    })
    const rel = `${sdkDirRel}/template-contract/${module}.json`
    const bytes = jsonBytes(contract)
    files.set(rel, bytes)
    contracts[module] = {
      path: `template-contract/${module}.json`,
      sha256: sha256(bytes),
      bytes: bytes.length,
    }
  }
  const irqs = buildCmsisIrqs(root, meta.series, fs, path)
  const irqBytes = jsonBytes(irqs)
  const irqRel = `${sdkDirRel}/cmsis/irqs.json`
  files.set(irqRel, irqBytes)
  const index = buildSdkIndex(root, meta, irqs, fs, path)
  const indexBytes = jsonBytes(index)
  const indexRel = `${sdkDirRel}/indexes/sdk-index.json`
  files.set(indexRel, indexBytes)
  const semantic = {
    schemaVersion: 1,
    contractSchemaVersion: CONTRACT_VERSION,
    parser: { name: HANDOFF_PARSER.name, version: PARSER_VERSION },
    contracts: sortedObject(contracts),
    cmsis: {
      irqs: { path: 'cmsis/irqs.json', sha256: sha256(irqBytes), bytes: irqBytes.length },
    },
    indexes: {
      sdkIndex: { path: 'indexes/sdk-index.json', sha256: sha256(indexBytes), bytes: indexBytes.length },
    },
  }
  return { files, semantic }
}

export { CONTRACT_VERSION, SCHEMA_VERSION, PARSER_VERSION }
