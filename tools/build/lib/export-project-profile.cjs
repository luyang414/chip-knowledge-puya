const fs = require('node:fs')
const path = require('node:path')

const [sourceArg, outputArg, moduleRootArg] = process.argv.slice(2)
if (!sourceArg || !outputArg || !moduleRootArg) {
  console.error('Usage: node tools/build/lib/export-project-profile.cjs <chip-ide.cjs> <comparison-output.json> <series-module-root>')
  process.exitCode = 1
  return
}

const moduleRoot = path.resolve(moduleRootArg)
const source = path.resolve(sourceArg)
const output = path.resolve(outputArg)
const profile = require(source)
const moduleJson = JSON.parse(fs.readFileSync(path.join(moduleRoot, 'module.json'), 'utf8'))

const data = {
  format: 'mcu-project-profile-sample/1',
  series: moduleJson.series,
  driver_path: profile.driver_path,
  driver_src_path: profile.driver_src_path,
  driver_inc_path: profile.driver_inc_path,
  common_firmware: profile.common_firmware,
  ip_firmware: profile.ip_firmware,
  ide_platform: profile.ide_platform
}

fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, JSON.stringify(data, null, 2) + '\n')
console.log(output)
