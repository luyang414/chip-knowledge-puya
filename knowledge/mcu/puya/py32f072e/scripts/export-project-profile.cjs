const fs = require('node:fs')
const path = require('node:path')

const [sourceArg, outputArg] = process.argv.slice(2)
if (!sourceArg) {
  console.error('Usage: node scripts/export-project-profile.cjs <chip-ide.cjs> [output.json]')
  process.exitCode = 1
  return
}

const source = path.resolve(sourceArg)
const output = outputArg
  ? path.resolve(outputArg)
  : path.join(__dirname, '..', 'data', 'project', 'profile.json')
const profile = require(source)
const moduleJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'module.json'), 'utf8'))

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
