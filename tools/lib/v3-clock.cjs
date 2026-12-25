function factorOf(label) {
  const match = /^(?:\/(\d+(?:\.\d+)?)|[x×](\d+))$/i.exec(String(label ?? ''))
  return match ? Number(match[1] ?? match[2]) : undefined
}

function canvasNodes(canvas, config, adapter) {
  const mapId = id => config.rename[id] ?? id
  const optionOf = (data, option, field) => {
    const { value } = option
    if (data.type === 'mux') {
      const bit = adapter.encodeBits && (option.bit ?? adapter.encodeBits(field, value))
      return { value, label: option.label ?? String(value), source: adapter.muxInput(option.inid), ...(bit !== undefined && { bit }) }
    }
    if (config.sources.includes(data.id)) {
      const hz = Number(value)
      const numeric = Number.isFinite(hz)
      const bit = adapter.encodeBits?.(field, hz)
      return { value: adapter.numericSourceValues && numeric ? hz : value, label: option.label ?? String(hz),
        ...(numeric && { hz }), ...(bit !== undefined && { bit }) }
    }
    const factor = factorOf(option.label)
    const bit = factor === undefined ? undefined : adapter.encodeBits?.(field, factor)
    return { value, label: option.label ?? String(value), ...(factor !== undefined && { factor }), ...(bit !== undefined && { bit }) }
  }

  const nodes = new Map()
  for (const { _data: data } of canvas.cells) {
    if (!data?.id || data.type === 'label') continue
    const rawId = data.id
    const kind = config.sources.includes(rawId) ? 'source'
      : data.type === 'mux' ? 'mux'
        : data.type === 'select' ? (config.multipliers.includes(rawId) ? 'multiplier' : 'divider') : 'output'
    const node = { id: mapId(rawId), kind, label: config.labels[rawId] ?? data.label ?? rawId }
    const field = config.fields?.[rawId]
    const setOptions = () => {
      if (field) node.field = field
      node.options = (data.options ?? []).map(option => optionOf(data, option, field))
    }
    if (kind === 'source') {
      const fixedHz = config.fixedHz?.[rawId] ?? adapter.nominalHz?.(rawId)
      if (fixedHz !== undefined) node.fixedHz = fixedHz
      if (data.options?.length) setOptions()
    } else if (data.type === 'mux') {
      setOptions()
    } else if (data.type === 'select') {
      const fixedFactor = config.fixedFactors?.[rawId]
      const timer = config.timerDivs?.[rawId]
      if (fixedFactor !== undefined) {
        node.fixedFactor = fixedFactor
      } else if (timer) {
        node.control = timer.control
        node.mode = 'doubleUnlessDiv1'
        node.inid = timer.inid
      } else {
        setOptions()
      }
    }
    if (data.inid !== undefined && node.inid === undefined) node.inid = adapter.nodeInput(data.inid)
    nodes.set(node.id, node)
  }
  for (const node of config.synthetic) nodes.set(node.id, structuredClone(node))
  for (const [rawId, inid] of Object.entries(config.rewire)) {
    const node = nodes.get(mapId(rawId))
    if (node) node.inid = inid
  }
  return nodes
}

function clockGraph(nodeById, order) {
  const orderIndex = new Map(order.map((id, index) => [id, index]))
  const nodes = [...nodeById.values()].sort((left, right) =>
    (orderIndex.get(left.id) ?? 10000) - (orderIndex.get(right.id) ?? 10000) || left.id.localeCompare(right.id))
  const consumerPaths = {}
  for (const output of nodes) {
    if (output.kind !== 'output') continue
    const chain = []
    const seen = new Set()
    let node = output
    while (node && !seen.has(node.id)) {
      seen.add(node.id)
      chain.unshift(node.id)
      if (node.kind === 'mux' || node.kind === 'source') break
      node = nodeById.get(node.inid)
    }
    consumerPaths[output.id.replace(/_CLK$/, '')] = chain
  }
  return { nodes, consumerPaths }
}

module.exports = { canvasNodes, clockGraph }
