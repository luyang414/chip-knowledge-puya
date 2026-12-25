const app = document.querySelector('#app')
const state = { review: undefined, tab: 'overview', pinQuery: '', pinSelection: '', error: undefined, record: undefined, status: '', reviewer: '', note: '' }
let batchRequest = 0
let clockPart = ''
let clockConsumer = ''

function resetReview() {
  state.review = undefined
  state.error = undefined
  state.record = undefined
  state.status = ''
  state.reviewer = ''
  state.note = ''
  state.tab = 'overview'
  state.pinQuery = ''
  state.pinSelection = ''
  clockPart = ''
  clockConsumer = ''
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key === 'onClick') node.addEventListener('click', value)
    else if (key === 'onInput') node.addEventListener('input', value)
    else if (key === 'onChange') node.addEventListener('change', value)
    else if (key === 'value') node.value = value
    else if (key === 'checked') node.checked = Boolean(value)
    else if (key === 'disabled') node.disabled = Boolean(value)
    else node.setAttribute(key, value)
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}

function fieldValue(value) {
  if (value === undefined || value === null || value === '') return '—'
  return String(value)
}

function refText(ref) {
  const source = ref.sourceId ?? ref.source_id ?? '?'
  const location = [
    ref.page === undefined ? undefined : `第 ${ref.page} 页`,
    ref.path ?? ref.sdk_path,
    ref.line === undefined ? undefined : `第 ${ref.line} 行`,
    ref.locator,
  ].filter(Boolean).join(' · ')
  return `${source}${location ? ` · ${location}` : ''}${ref.match ? `\n${ref.match}` : ''}`
}

function evidence(refs) {
  if (!Array.isArray(refs) || refs.length === 0) return h('span', { class: 'muted' }, '无定位')
  return h('details', { class: 'evidence' },
    h('summary', {}, `依据 ${refs.length}`),
    ...refs.map(ref => h('pre', {}, refText(ref))),
  )
}

function tableEvidence(refs) {
  const locations = [...new Set(refs.map(({ match, ...ref }) => refText(ref)))].filter(Boolean)
  if (!locations.length) return h('p', { class: 'table-evidence muted' }, '原厂表格依据待补')
  return h('details', { class: 'evidence table-evidence' },
    h('summary', {}, '原厂表格依据'),
    h('ul', {}, ...locations.map(location => h('li', {}, location))))
}

function sourceKind(kind) {
  return ({ datasheet: '数据手册', reference: '参考手册', sdk: 'SDK', netlist: '板卡网表' })[kind] ?? kind
}

function status(message) {
  state.status = message
  render()
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function batchDigestFromHash() {
  const hash = window.location.hash
  if (!hash.startsWith('#candidate-review')) return undefined
  const query = hash.split('?', 2)[1] ?? ''
  return new URLSearchParams(query).get('batch') ?? undefined
}

async function verifyReview(document, expectedBatch) {
  if (!['mcu-vendor-review/1', 'mcu-vendor-review/2'].includes(document?.format) || typeof document.reviewDigest !== 'string'
    || !/^[a-f0-9]{64}$/.test(document.reviewDigest) || document.payload === undefined) {
    throw new Error('review.json 格式无效')
  }
  const actual = await sha256Hex(JSON.stringify(document.payload))
  if (actual !== document.reviewDigest) throw new Error('复核摘要与当前内容不一致，请重新选择 review.json')
  if (expectedBatch !== undefined && expectedBatch !== document.reviewDigest) {
    throw new Error('当前链接与文件记录的复核摘要不一致')
  }
  return document
}

async function loadBatch() {
  const digest = batchDigestFromHash()
  const request = ++batchRequest
  resetReview()
  render()
  if (digest === undefined) return
  try {
    const response = await fetch(`/candidate-reviews/${digest}.json`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`批次读取失败：HTTP ${response.status}`)
    const review = await verifyReview(JSON.parse(await response.text()), digest)
    if (request !== batchRequest) return
    state.review = review
  } catch (error) {
    if (request !== batchRequest) return
    state.error = error instanceof Error ? error.message : String(error)
  }
  render()
}

function toolHeader() {
  return h('header', { class: 'bar' },
    h('div', { class: 'brand' }, h('span', { class: 'chip-mark', 'aria-hidden': 'true' }),
      h('h1', {}, '候选批次复核')),
    state.review ? tabs() : undefined,
    h('label', { class: 'file' }, '打开复核文件',
      h('input', { type: 'file', accept: '.json,application/json', onChange: async event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file === undefined) return
        const request = ++batchRequest
        try {
          const review = await verifyReview(JSON.parse(await file.text()), undefined)
          if (request !== batchRequest) return
          resetReview()
          state.review = review
        } catch (error) {
          if (request !== batchRequest) return
          resetReview()
          state.error = error instanceof Error ? error.message : String(error)
        }
        render()
      } }),
    ),
  )
}

function tabs() {
  const payload = state.review?.payload
  const names = [['overview', '概览'], ['products', '芯片信息'], ['pins', '引脚'], ['clock', '时钟']]
  return h('nav', { class: 'tabs', 'aria-label': '复核视图' },
    ...names.filter(([id]) => id !== 'products' || payload?.inventory !== undefined)
      .map(([id, label]) => h('button', {
        'aria-pressed': state.tab === id ? 'true' : 'false',
        onClick: event => {
          state.tab = id
          const restoreFocus = event.detail === 0
          render()
          window.scrollTo(0, 0)
          if (restoreFocus) app.querySelector('nav [aria-pressed="true"]')?.focus({ preventScroll: true })
        },
      }, label)),
    h('button', { class: 'jump-to-review', onClick: () => app.querySelector('#review-opinion')?.focus() }, '复核意见'),
  )
}

function overview(payload) {
  const { candidate, sources, issues, sdk, target } = payload
  const task = payload.task
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-heading' }, h('h2', {}, '批次概览'),
      h('span', { class: issues.length ? 'review-state needs-attention' : 'review-state' },
        issues.length ? `${issues.length} 项待处理` : '校验无待处理项')),
    h('dl', { class: 'review-target' }, [
      ...(payload.scope ? [['系列', target.series], ['料号', payload.scope.parts.length + ' 个']]
        : [['料号', target.part], ['封装', target.package], ['外设', task.instance], ['任务', task.id]]),
    ].map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, h('code', {}, value))))),
    issues.length > 0 ? h('div', { class: 'alert' }, h('b', {}, '待处理项'),
      h('ul', { class: 'list' }, ...issues.map(issue => h('li', {}, issue)))) : undefined,
    h('div', { class: 'overview-grid' },
      h('section', { class: 'overview-column' },
        h('h3', {}, '候选包'),
        candidate
          ? h('div', { class: 'candidate' }, h('code', {}, candidate.skillId), h('span', { class: 'tag' }, candidate.version))
          : h('p', { class: 'muted' }, '转换未完成'),
        payload.preview ? h('p', { class: 'muted' }, '本地预览 · 等待维护者确认覆盖基准') : undefined,
        task.purpose ? h('p', { class: 'muted' }, task.purpose) : undefined,
        payload.scope ? undefined : h('h3', {}, 'SDK 依据'),
        payload.scope ? undefined : h('div', { class: 'sdk-list' },
          h('div', {}, h('b', {}, '初始化'), evidence(sdk.initialization)),
          h('div', {}, h('b', {}, '参数'), evidence(sdk.parameters)),
          payload.boardEvidence?.length ? h('div', {}, h('b', {}, '板卡接线'), evidence(payload.boardEvidence)) : undefined),
      ),
      h('section', { class: 'overview-column' },
        h('h3', {}, '资料版本'),
        h('ul', { class: 'source-list' }, ...sources.map(source =>
          h('li', {}, h('span', {}, sourceKind(source.kind)), h('code', {}, source.version)))),
      ),
    ),
    h('details', { class: 'evidence summary-digests' },
      h('summary', {}, '批次与来源摘要'),
      h('dl', { class: 'digest-list' }, [
        ['批次', state.review.reviewDigest],
        ['请求', payload.requestDigest],
        ['结果', payload.resultDigest],
        ...(candidate ? [['候选包', candidate.contentFingerprint]] : []),
        ...(payload.basePackage ? [['基础包 ' + payload.basePackage.version, payload.basePackage.contentFingerprint]] : []),
        ...sources.map(source => [sourceKind(source.kind), source.digest]),
      ].map(([label, digest]) => h('div', {}, h('dt', {}, label), h('dd', {}, h('code', {}, digest))))),
    ),
  )
}

function products(payload) {
  const inventory = payload.inventory
  if (inventory === undefined) return h('p', { class: 'muted' }, '本次批次没有芯片信息整表。')
  const rows = new Map()
  for (const [column, product] of inventory.products.entries()) {
    const occurrences = new Map()
    for (const { field, value } of product.fields) {
      const occurrence = (occurrences.get(field) ?? 0) + 1
      occurrences.set(field, occurrence)
      const key = JSON.stringify([field, occurrence])
      if (!rows.has(key)) rows.set(key, { field, cells: [] })
      rows.get(key).cells[column] = value
    }
  }
  const body = Array.from(rows.values(), ({ field, cells }) => h('tr', {},
    h('th', { scope: 'row' }, field),
    ...inventory.products.map((_, column) => h('td', {}, fieldValue(cells[column]))),
  ))
  const refs = inventory.evidence?.products ?? inventory.products.flatMap(product =>
    product.evidence?.length ? product.evidence : product.fields.flatMap(field => field.evidence ?? []))
  return h('section', { class: 'panel table-panel' },
    h('div', { class: 'panel-heading' }, h('h2', {}, '芯片信息'),
      h('span', { class: 'count' }, `${inventory.products.length} 个料号`)),
    tableEvidence(refs),
    h('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': '芯片规格对照表' },
      h('table', { class: 'products-table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '规格'), ...inventory.products.map(product =>
          h('th', { scope: 'col' }, h('code', {}, product.part), h('div', { class: 'muted' }, product.package))))),
        h('tbody', {}, body))))
}

function pinFunctions(functions) {
  if (functions.length === 0) return '—'
  return h('div', { class: 'pin-functions' }, functions.map(({ signal, af }) =>
    h('span', { class: 'pin-function' }, h('code', {}, signal),
      af == null ? undefined : h('span', { class: 'af' }, 'AF' + String(af).replace(/^AF/i, '')))))
}

function pinTable(pins, label, refs = pins.flatMap(pin => [
  ...(pin.evidence ?? []), ...(pin.routes ?? []).flatMap(route => route.evidence ?? []),
]), selector) {
  const body = h('tbody')
  const count = h('span', { class: 'count', role: 'status' })
  const updateRows = value => {
    state.pinQuery = value
    const query = value.trim().toLowerCase()
    const filtered = query === '' ? pins : pins.filter(pin =>
      [pin.number, pin.name, pin.pad, pin.kind, pin.additional, pin.note,
        ...(pin.routes ?? []).flatMap(route => [route.instance, route.signal, route.af, route.value])]
        .some(field => String(field ?? '').toLowerCase().includes(query)))
    count.textContent = `${filtered.length} / ${pins.length} 个引脚`
    body.replaceChildren(...(filtered.length ? filtered.map(pin => {
      const additional = String(pin.additional ?? '').split(/[,，]/u)
        .map(signal => signal.trim()).filter(Boolean).map(signal => ({ signal }))
      return h('tr', {},
        h('th', { scope: 'row' }, fieldValue(pin.number)),
        h('td', {}, h('code', {}, fieldValue(pin.pad ?? pin.name)), h('div', { class: 'muted' }, fieldValue(pin.kind))),
        h('td', {}, pinFunctions(pin.routes ?? [])),
        h('td', {}, pinFunctions(additional), pin.note ? h('div', { class: 'pin-note muted' }, pin.note) : undefined),
      )
    }) : [h('tr', {}, h('td', { colspan: 4, class: 'empty-row' }, '没有符合条件的引脚。'))]))
  }
  updateRows(state.pinQuery)
  return h('section', { class: 'panel table-panel' },
    h('div', { class: 'panel-heading' }, h('h2', {}, '封装引脚'), count),
    tableEvidence(refs),
    h('div', { class: 'pin-toolbar' }, selector,
      h('label', {}, '查找引脚',
        h('input', { type: 'search', placeholder: '脚号、引脚名或信号', value: state.pinQuery,
          onInput: event => updateRows(event.currentTarget.value) }))),
    h('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': `引脚表 ${label}` },
      h('table', { class: 'pins-table' }, h('thead', {}, h('tr', {},
        ['脚号', '引脚', '复用功能', '附加功能'].map(name => h('th', { scope: 'col' }, name)))), body)),
  )
}

function pins(payload) {
  const inventory = payload.inventory
  if (inventory === undefined) {
    return pinTable(payload.pins.map(pin => ({
      number: pin.number, name: pin.pad, pad: pin.pad, kind: pin.signal,
      routes: [{ instance: payload.task.instance, signal: pin.signal, af: pin.af, value: pin.value }],
      evidence: [...pin.pinEvidence, ...pin.routeEvidence],
    })), `${payload.target.part} · ${payload.target.package}`)
  }
  const options = [
    ...(payload.scope ? [] : [{ value: 'target', label: payload.target.part + ' · ' + payload.target.package, pins: inventory.pins }]),
    ...(inventory.pinouts ?? []).map((pinout, index) => ({
      value: String(index), label: `${pinout.parts.join(' / ')} · ${pinout.package}`, pins: pinout.pins,
    })),
  ]
  const selected = options.find(option => option.value === state.pinSelection) ?? options[0]
  if (!selected) return h('p', { class: 'muted' }, '本批次未提供封装引脚表。')
  const selector = h('label', {}, '料号与封装', h('select', { onChange: event => {
    state.pinSelection = event.currentTarget.value
    state.pinQuery = ''
    render()
    app.querySelector('.pin-toolbar select')?.focus()
  } }, ...options.map(option => h('option', { value: option.value, selected: option.value === selected.value }, option.label))))
  return pinTable(selected.pins, selected.label, inventory.evidence && [...inventory.evidence.pins, ...inventory.evidence.af], selector)
}

function clock(payload) {
  const clock = payload.clock
  if (payload.scope) return seriesClock(clock)
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-heading' }, h('h2', {}, '时钟路径')),
    h('div', { class: 'clock-layout' },
      clock.path.length ? h('ol', { class: 'clock-path' }, ...clock.path.map(node => h('li', {},
        h('b', {}, node.label ?? node.id),
        node.label && node.label !== node.id ? h('code', { class: 'muted' }, node.id) : undefined,
        node.field ? h('code', { class: 'muted' }, node.field) : undefined,
        node.options?.length ? h('div', { class: 'clock-options' }, node.options.map(option =>
          h('span', { class: 'tag' }, option.label ?? option.value))) : undefined,
      ))) : h('p', { class: 'muted' }, '本次批次没有时钟路径。'),
      h('div', { class: 'clock-evidence' },
        h('section', {}, h('h3', {}, '时钟来源'), h('code', {}, fieldValue(clock.source)), evidence(clock.sourceEvidence)),
        h('section', {}, h('h3', {}, '外设时钟使能'), h('code', {}, fieldValue(clock.enable)),
          clock.halEnable ? h('code', {}, clock.halEnable) : undefined, evidence(clock.enableEvidence)),
        h('section', {}, h('h3', {}, 'GPIO 时钟使能'), evidence(clock.gpioEvidence)),
      ),
    ),
  )
}

function seriesClock(clock) {
  const { model, parts } = clock
  if (!model || !parts) return h('p', { class: 'muted' }, '候选尚无时钟模型。')
  const part = parts[clockPart] ?? Object.values(parts)[0]
  const consumers = Object.keys(model.consumerPaths).filter(id => part.instances[id]
    || !Object.values(parts).some(device => device.instances[id]))
  const selected = consumers.includes(clockConsumer) ? clockConsumer : ''
  const path = new Set(model.consumerPaths[selected] ?? [])
  const rcc = part.instances[selected]?.rcc
  const picker = (label, className, options, value, change) => h('label', {}, label,
    h('select', { class: className, onChange: event => {
      change(event.currentTarget.value)
      render()
      app.querySelector('.' + className)?.focus({ preventScroll: true })
    } }, ...options.map(([id, text]) => h('option', { value: id, selected: id === value }, text))))
  const graph = h('table', {},
    h('thead', {}, h('tr', {}, ...['节点', '输入与连线', '寄存器字段与档位'].map(label => h('th', { scope: 'col' }, label)))),
    h('tbody', {}, ...model.nodes.map(node => {
      const inputs = [...new Set([node.inid, ...((node.options ?? []).map(option => option.source))].filter(Boolean))]
      return h('tr', { class: path.has(node.id) ? 'clock-selected' : undefined },
        h('th', { scope: 'row' }, node.label, h('code', { class: 'muted' }, node.id)),
        h('td', {}, inputs.join(' → '), node.control ? h('small', {}, '控制 ' + node.control) : undefined),
        h('td', {}, node.field ? h('code', {}, node.field) : undefined,
          node.fixedHz ? h('span', { class: 'tag' }, node.fixedHz.toLocaleString() + ' Hz') : undefined,
          node.options?.length ? h('div', { class: 'clock-options' }, ...node.options.map(option =>
            h('span', { class: 'tag' }, (option.label ?? option.value) + (option.bit === undefined ? '' : ' · ' + option.bit),
              option.source ? h('small', {}, ' ← ' + option.source) : undefined))) : undefined,
          node.limits ? h('small', {}, Object.entries(node.limits).map(([key, hz]) => key + ' ' + hz).join(' · ')) : undefined))
    })))
  return h('section', { class: 'panel table-panel series-clock' },
    h('div', { class: 'panel-heading' }, h('h2', {}, '系列时钟树'),
      h('span', { class: 'muted' }, model.nodes.length + ' 个节点 · ' + consumers.length + ' 条消费路径')),
    tableEvidence(clock.evidence ?? []),
    h('div', { class: 'pin-toolbar' },
      picker('料号', 'clock-part', Object.entries(parts).map(([id, value]) => [id, id + ' · ' + value.package]), clockPart,
        value => { clockPart = value }),
      picker('消费实例', 'clock-consumer', [['', '全部时钟节点'], ...consumers.map(id => [id, id])], selected,
        value => { clockConsumer = value })),
    selected ? h('div', { class: 'clock-selection' },
      h('code', {}, [...path].join(' → ')),
      rcc ? h('p', {}, rcc.source, rcc.enableBit ? ' · ' + rcc.enableRegister + '.' + rcc.enableBit : '',
        rcc.halEnable ? ' · ' + rcc.halEnable : '') : undefined,
      clock.gates?.[selected]?.length ? evidence(clock.gates[selected]) : undefined) : undefined,
    h('div', { class: 'table-wrap', tabindex: 0 }, graph),
    payload.resources?.parts[clockPart] ? sharedResources(payload.resources, clockPart) : undefined,
    model.gaps?.length ? h('details', { class: 'table-evidence' }, h('summary', {}, '时钟模型范围'),
      h('ul', {}, ...model.gaps.map(gap => h('li', {}, gap)))) : undefined,
  )
}

function sharedResources(resources, part) {
  const { nvic, dma } = resources.parts[part]
  const profile = resources.profile?.parts?.[part]
  const table = (headers, rows) => h('div', { class: 'table-wrap', tabindex: 0 }, h('table', {},
    h('thead', {}, h('tr', {}, ...headers.map(label => h('th', { scope: 'col' }, label)))),
    h('tbody', {}, ...rows.map(row => h('tr', {}, ...row.map(value => h('td', {}, String(value))))))))
  const detail = (title, body) => h('details', { class: 'table-evidence' }, h('summary', {}, title), body)
  return h('section', { class: 'shared-resources' }, h('h3', {}, '共享资源与器件 profile'),
    detail('NVIC 向量', table(['向量', 'IRQn', '实例'], Object.entries(nvic.vectors)
      .map(([name, vector]) => [name, vector.number, vector.instances.join(' / ')]))),
    detail('DMA 通道与请求', h('div', {}, tableEvidence(resources.evidence?.dma ?? []),
      table(['通道', '中断'], dma.channels.map(({ name, irq }) => [name, irq])),
      table(['请求', '编号', '方向或事件', 'HAL'], Object.values(dma.requests).flat()
        .map(row => [row.request, row.code, row.direction, row.hal])))),
    detail('器件 profile', profile ? h('div', {}, tableEvidence(resources.evidence?.profile ?? []),
      table(['器件', 'Flash', 'RAM', '启动文件', '器件 Pack'], [[profile.device,
        profile.memory?.flashBytes, profile.memory?.ramBytes, profile.startup['MDK-ARM']?.source,
        resources.profile.codegen?.mdk?.packId]])) : h('p', {}, '此料号暂无已证实的工具链 profile。')))
}

function decision(payload) {
  const reviewer = h('input', {
    value: state.reviewer,
    onInput: event => { state.reviewer = event.currentTarget.value },
  })
  const note = h('textarea', {
    value: state.note,
    onInput: event => { state.note = event.currentTarget.value },
  })
  const recordText = state.record?.reviewDigest === state.review.reviewDigest ? JSON.stringify(state.record, null, 2) : ''
  const recordBox = h('textarea', { readonly: true, rows: 10, value: recordText })
  const canConfirm = Boolean(!payload.preview && payload.candidate && payload.issues.length === 0
    && (payload.inventory?.pins?.length || payload.inventory?.pinouts?.some(pinout => pinout.pins.length) || payload.pins.length)
    && (payload.clock.model?.nodes.length || payload.clock.path?.length))
  const scope = payload.scope ?? {
    series: payload.target.series, part: payload.target.part, package: payload.target.package,
    taskId: payload.task.id, instance: payload.task.instance,
    ...(payload.inventory === undefined ? {} : { sections: ['products', 'package-pins', 'peripheral'] }),
    ...(payload.basePackage && { basePackage: payload.basePackage }),
  }
  const make = verdict => {
    if (state.reviewer.trim() === '' || state.note.trim() === '') {
      status('请填写维护者和采信依据或需修正项。')
      return undefined
    }
    if (verdict === 'confirmed' && !canConfirm) {
      status('当前批次仍有待处理项或缺少引脚/时钟数据，不能确认。')
      return undefined
    }
    return {
      format: payload.scope ? 'mcu-vendor-review-confirmation/2' : 'mcu-vendor-review-confirmation/1', reviewDigest: state.review.reviewDigest, scope,
      verdict, reviewer: state.reviewer.trim(), reviewedAt: new Date().toISOString(), note: state.note.trim(),
    }
  }
  const show = verdict => {
    const record = make(verdict)
    if (record === undefined) return
    state.record = record
    state.status = '复核记录已生成，可复制回制作会话。'
    render()
    app.querySelector('#review-opinion textarea[readonly]')?.focus()
  }
  const copy = async () => {
    if (recordText === '') {
      status('先生成确认 JSON。')
      return
    }
    try {
      await navigator.clipboard.writeText(recordText)
      status('确认 JSON 已复制。')
    } catch {
      recordBox.focus()
      recordBox.select()
      status(document.execCommand('copy') ? '确认 JSON 已复制。' : '复制失败，请手动选择文本。')
    }
  }
  return h('section', { class: 'panel', id: 'review-opinion', tabindex: -1 },
    h('div', { class: 'panel-heading' }, h('h2', {}, '复核意见')),
    h('div', { class: 'form' },
      h('label', {}, '维护者', reviewer),
      h('label', {}, '采信依据或需修正项', note),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', disabled: !canConfirm, onClick: () => show('confirmed') }, '生成确认 JSON'),
        h('button', { onClick: () => show('changes-requested') }, '生成修正 JSON'),
        h('button', { disabled: recordText === '', onClick: () => void copy() }, '复制 JSON'),
      ),
      recordText ? h('label', {}, '复核记录', recordBox) : undefined,
      state.status ? h('p', { class: 'status', role: 'status' }, state.status) : undefined,
    ),
  )
}

function render() {
  app.replaceChildren()
  app.append(toolHeader())
  if (state.error !== undefined) {
    app.append(h('div', { class: 'alert', role: 'alert' }, state.error))
    return
  }
  if (state.review === undefined) {
    app.append(h('section', { class: 'panel start-panel', role: 'status' },
      h('h2', {}, batchDigestFromHash() === undefined ? '打开复核批次' : '正在读取批次…'),
      batchDigestFromHash() === undefined ? h('p', { class: 'muted' }, '使用批次链接，或选择本次的 review.json。') : undefined))
    return
  }
  const payload = state.review.payload
  const view = state.tab === 'products' ? products(payload)
    : state.tab === 'pins' ? pins(payload)
      : state.tab === 'clock' ? clock(payload)
        : overview(payload)
  app.append(h('div', { class: 'view' }, view, decision(payload)))
}

window.addEventListener('hashchange', () => { state.tab = 'overview'; void loadBatch() })
render()
void loadBatch()
