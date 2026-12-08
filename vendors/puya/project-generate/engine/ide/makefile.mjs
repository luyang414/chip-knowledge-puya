import { posix } from 'node:path'
import { artifactName } from './artifact-name.mjs'

const list = (items) => items.map((item) => `  ${item}`).join(' \\\n')

export function makefileContent(model, base = '.') {
  const sources = model.files
    .filter((file) => file.kind === 'file' && file.includeInProject && /\.c$/iu.test(file.target))
    .map((file) => file.target)
  const assembly = model.files
    .filter((file) => file.kind === 'file' && file.includeInProject && /\.s$/iu.test(file.target))
    .map((file) => file.target)
  const linker = model.files.find((file) => file.role === 'linker')
  const includes = model.includes.map((path) => `-I${path}`).join(' ')
  const defines = model.defines.map((define) => `-D${define}`).join(' ')
  const target = artifactName(model.request.projectName)
  const sourceRoot = posix.relative(base, '.') || '.'
  const ldscript = linker === undefined ? '' : posix.relative(base, linker.target)
  return `TARGET = ${target}
BUILD_DIR = build
SOURCE_ROOT = ${sourceRoot}
C_SOURCES = \\
${list(sources)}
ASM_SOURCES = \\
${list(assembly)}
OBJECTS = $(addprefix $(BUILD_DIR)/,$(addsuffix .o,$(C_SOURCES) $(ASM_SOURCES)))
BUILD_FILE := $(lastword $(MAKEFILE_LIST))

CC = arm-none-eabi-gcc
AS = arm-none-eabi-gcc
OBJCOPY = arm-none-eabi-objcopy
MCU = -mcpu=${model.codegen.core} -mthumb
C_DEFS = ${defines}
C_INCLUDES = ${includes}
CFLAGS = $(MCU) $(C_DEFS) $(C_INCLUDES) -Wall -Wextra -std=c11 -g -O0
ASFLAGS = $(MCU) -x assembler-with-cpp -g
LDSCRIPT = ${ldscript}
LDFLAGS = $(MCU) -T$(LDSCRIPT) --specs=nosys.specs -Wl,--gc-sections -Wl,-Map=$(BUILD_DIR)/$(TARGET).map

# On case-insensitive filesystems the built-in .S-to-.s rule can overwrite startup sources.
.SUFFIXES:
.PHONY: all clean

all: $(BUILD_DIR)/$(TARGET).hex

$(BUILD_DIR)/$(TARGET).elf: $(OBJECTS) $(LDSCRIPT) $(BUILD_FILE)
\t$(CC) $(OBJECTS) $(LDFLAGS) -o $@

$(BUILD_DIR)/$(TARGET).hex: $(BUILD_DIR)/$(TARGET).elf
\t$(OBJCOPY) -O ihex $< $@

$(BUILD_DIR)/%.c.o: $(SOURCE_ROOT)/%.c $(BUILD_FILE)
\t@mkdir -p $(dir $@)
\t$(CC) $(CFLAGS) -MMD -MP -c $< -o $@

$(BUILD_DIR)/%.s.o: $(SOURCE_ROOT)/%.s $(BUILD_FILE)
\t@mkdir -p $(dir $@)
\t$(AS) $(ASFLAGS) -MMD -MP -c $< -o $@

-include $(OBJECTS:.o=.d)

clean:
\trm -rf $(BUILD_DIR)
`
}

export function createMakefileFiles(model) {
  return new Map([[model.ide.projectFile, makefileContent(model, '.')]])
}
