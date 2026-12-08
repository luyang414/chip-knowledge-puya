import { artifactName } from './artifact-name.mjs'

const list = (items, indent = '  ') => items.map((item) => `${indent}${item}`).join('\n')

export function cmakeContent(model) {
  const sources = model.files
    .filter((file) => file.kind === 'file' && file.includeInProject && /\.(?:c|s)$/iu.test(file.target))
    .map((file) => file.target)
  const linker = model.files.find((file) => file.role === 'linker')
  const defines = model.defines.map((define) => `    ${define}`).join('\n')
  const includes = model.includes.map((path) => `    ${path}`).join('\n')
  const linkerScript = `\${CMAKE_CURRENT_SOURCE_DIR}/${linker.target}`
  return `cmake_minimum_required(VERSION 3.20)
project(${artifactName(model.request.projectName)} LANGUAGES C ASM)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_EXECUTABLE_SUFFIX ".elf")

add_executable(mcu_firmware
${list(sources, '  ')}
)
set_target_properties(mcu_firmware PROPERTIES OUTPUT_NAME "\${PROJECT_NAME}")

target_include_directories(mcu_firmware PRIVATE
${includes}
)

target_compile_definitions(mcu_firmware PRIVATE
${defines}
)

target_compile_options(mcu_firmware PRIVATE
    -mcpu=${model.codegen.core}
    -mthumb
    -Wall
    -Wextra
    -g
    -O0
    "$<$<COMPILE_LANGUAGE:ASM>:-x;assembler-with-cpp>"
)

target_link_options(mcu_firmware PRIVATE
    -mcpu=${model.codegen.core}
    -mthumb
    --specs=nosys.specs
    -Wl,--gc-sections
    "-Wl,-Map,\${CMAKE_CURRENT_BINARY_DIR}/\${PROJECT_NAME}.map"
    "-T${linkerScript}"
)
set_property(TARGET mcu_firmware APPEND PROPERTY LINK_DEPENDS "${linkerScript}")

add_custom_command(OUTPUT "\${PROJECT_NAME}.hex"
    COMMAND "\${CMAKE_OBJCOPY}" -O ihex "$<TARGET_FILE_NAME:mcu_firmware>" "\${PROJECT_NAME}.hex"
    DEPENDS mcu_firmware
    VERBATIM
)
add_custom_target(firmware_hex ALL DEPENDS "\${PROJECT_NAME}.hex")
set_property(DIRECTORY APPEND PROPERTY ADDITIONAL_CLEAN_FILES "\${PROJECT_NAME}.map")
`
}

export function cmakePresets(model) {
  return `${JSON.stringify({
    version: 2,
    configurePresets: [{
      name: 'default',
      displayName: `${model.request.projectName} default`,
      generator: 'Ninja',
      binaryDir: '${sourceDir}/build',
      cacheVariables: {
        CMAKE_TOOLCHAIN_FILE: '${sourceDir}/cmake/arm-none-eabi.cmake',
      },
    }],
    buildPresets: [{ name: 'default', configurePreset: 'default' }],
  }, null, 2)}\n`
}

export function cmakeToolchain() {
  return `set(CMAKE_SYSTEM_NAME Generic)
set(CMAKE_SYSTEM_PROCESSOR arm)
set(CMAKE_C_COMPILER arm-none-eabi-gcc)
set(CMAKE_ASM_COMPILER arm-none-eabi-gcc)
find_program(CMAKE_OBJCOPY NAMES arm-none-eabi-objcopy REQUIRED)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)
`
}

export function createCmakeFiles(model) {
  return new Map([
    [model.ide.projectFile, cmakeContent(model)],
    [model.ide.projectOptions, cmakePresets(model)],
    ['cmake/arm-none-eabi.cmake', cmakeToolchain()],
  ])
}
