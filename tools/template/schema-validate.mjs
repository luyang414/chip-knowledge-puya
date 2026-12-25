import { isDeepStrictEqual } from 'node:util'

function typeOf(value) {
  if (Array.isArray(value)) return 'array'
  if (value === null) return 'null'
  if (Number.isInteger(value)) return 'integer'
  return typeof value
}

function matchesType(value, type) {
  const actual = typeOf(value)
  if (type === 'number') return actual === 'number' || actual === 'integer'
  return actual === type
}

export function validateSchema(schema, value, path = '$') {
  const errors = []
  const check = (condition, message) => { if (!condition) errors.push(`${path}: ${message}`) }

  if (Object.hasOwn(schema, 'const')) check(isDeepStrictEqual(value, schema.const), `expected ${JSON.stringify(schema.const)}`)
  if (Array.isArray(schema.enum)) check(schema.enum.some((item) => isDeepStrictEqual(item, value)), 'value is not in enum')
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    check(types.some((type) => matchesType(value, type)), `expected type ${types.join('|')}, got ${typeOf(value)}`)
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined) check(value.length >= schema.minLength, `shorter than ${schema.minLength}`)
    if (schema.pattern !== undefined) check(new RegExp(schema.pattern, 'u').test(value), `does not match ${schema.pattern}`)
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined) check(value >= schema.minimum, `less than ${schema.minimum}`)
    if (schema.maximum !== undefined) check(value <= schema.maximum, `greater than ${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined) check(value.length >= schema.minItems, `fewer than ${schema.minItems} items`)
    if (schema.items !== undefined) value.forEach((item, index) => errors.push(...validateSchema(schema.items, item, `${path}[${index}]`)))
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    if (schema.minProperties !== undefined) check(Object.keys(value).length >= schema.minProperties, `fewer than ${schema.minProperties} properties`)
    for (const key of schema.required ?? []) check(Object.hasOwn(value, key), `missing required property ${key}`)
    const properties = schema.properties ?? {}
    const patterns = Object.entries(schema.patternProperties ?? {}).map(([pattern, sub]) => [new RegExp(pattern, 'u'), sub])
    for (const [key, child] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        errors.push(...validateSchema(properties[key], child, `${path}.${key}`))
        continue
      }
      const matched = patterns.filter(([pattern]) => pattern.test(key))
      if (matched.length) {
        for (const [, sub] of matched) errors.push(...validateSchema(sub, child, `${path}.${key}`))
        continue
      }
      if (schema.additionalProperties === false) errors.push(`${path}.${key}: additional property is not allowed`)
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errors.push(...validateSchema(schema.additionalProperties, child, `${path}.${key}`))
      }
    }
  }
  return errors
}
