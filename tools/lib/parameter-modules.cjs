const assert = require('node:assert/strict')

function integer(value) {
  if (!['number', 'string'].includes(typeof value) || !/^(?:-?\d+|0x[\da-f]+)$/i.test(String(value))) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function setOverride(object, keys, value, { allowNewField = false } = {}) {
  const [key, ...rest] = keys
  assert.ok(Object.hasOwn(object, key) || (allowNewField && !rest.length), 'Unknown V3 override segment: ' + key)
  const updated = { ...object }
  if (rest.length) updated[key] = setOverride(object[key], rest, value, { allowNewField })
  else if (value === '$DEL') delete updated[key]
  else updated[key] = value
  return updated
}

function flattenParameterModules(profile) {
  if (profile.parameters) return { ...profile.parameters }
  const output = {}
  const add = (items) => {
    for (const [field, definition] of Object.entries(items ?? {})) {
      assert.equal(Object.hasOwn(output, field), false, 'Duplicate parameter ' + field)
      output[field] = definition
    }
  }
  const addGroup = (group) => {
    add(group.parameters)
    for (const nested of Object.values(group.groups ?? {})) addGroup(nested)
  }
  for (const module of Object.values(profile.modules ?? {})) {
    add(module.parameters)
    for (const group of Object.values(module.groups ?? {})) addGroup(group)
  }
  return output
}

const resourceModules = () => ({
  GPIO: { label: 'GPIO', kind: 'resource' },
  NVIC: { label: 'NVIC', kind: 'resource' },
  DMA: { label: 'DMA', kind: 'resource' }
})

function exportCheckbox(parameter, field) {
  assert.equal(parameter.type, 'checkbox', field)
  assert.equal(typeof parameter.value, 'boolean', field)
  return { type: 'boolean', label: parameter.label, templateInitial: parameter.value }
}

module.exports = { flattenParameterModules, resourceModules, exportCheckbox, integer, setOverride }
