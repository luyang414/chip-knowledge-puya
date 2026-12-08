import { relativeFrom } from '../../contract/model.mjs'
import { artifactName } from './artifact-name.mjs'

const xmlEscape = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;')

const toIarPath = (value) => `$PROJ_DIR$\\${String(value).replaceAll('/', '\\')}`

function settings(name, archiveVersion, version, options, optionVersions = {}) {
  const entries = Object.entries(options).map(([option, value]) => {
    const version = optionVersions[option]
    const versionTag = version === undefined ? '' : `<version>${version}</version>`
    const states = [value].flat().map(state => `<state>${xmlEscape(state)}</state>`).join('')
    return `        <option><name>${option}</name>${versionTag}${states}</option>`
  }).join('\n')
  return `    <settings>
      <name>${name}</name>
      <archiveVersion>${archiveVersion}</archiveVersion>
      <data>
        <version>${version}</version>
        <wantNonLocal>1</wantNonLocal>
        <debug>1</debug>
${entries}
      </data>
    </settings>`
}

export function iarProject(model) {
  const groups = model.groups.map((group) => [
    '  <group>',
    `    <name>${xmlEscape(group.name)}</name>`,
    ...group.files.map((file) => [
      '    <file>',
      `      <name>${xmlEscape(toIarPath(file))}</name>`,
      '    </file>',
    ].join('\n')),
    '  </group>',
  ].join('\n')).join('\n')
  const linker = model.files.find((file) => file.role === 'linker')
  // EWARM uses CoreVariant 35 for Cortex-M0+ and 39 for Cortex-M4.
  const core = model.codegen.core === 'cortex-m4' ? 39 : 35
  const output = artifactName(model.request.projectName)
  const debuggerFile = model.files.find((file) => file.role === 'ide-companion' && file.target.endsWith('.ewd'))
  const device = `${model.target.device}\tPuya ${model.target.device}`
  const configuration = [
    settings('General', 3, 34, {
      BrowseInfoPath: 'Debug\\BrowseInfo', ExePath: 'Debug\\Exe', ObjPath: 'Debug\\Obj', ListPath: 'Debug\\List',
      GEndianMode: 0, OGCoreOrChip: debuggerFile ? 1 : 0,
      ...(debuggerFile ? { OGChipSelectEditMenu: device, GFPUDeviceSlave: device } : {}),
      GRuntimeLibSelect: 1, GRuntimeLibSelectSlave: 1, GEndianModeBE: 1,
      RTConfigPath2: '$TOOLKIT_DIR$\\inc\\c\\DLib_Config_Normal.h',
      GBECoreSlave: core, CoreVariant: core, FPU2: model.codegen.mdk.fpu ? 4 : 0, GFPUCoreSlave2: core,
      BuildFilesPath: 'Debug',
    }, {
      // These values are indexes in the versioned EWARM core and runtime option lists.
      GRuntimeLibSelect: 0, GRuntimeLibSelectSlave: 0, GBECoreSlave: 33, CoreVariant: 33, FPU2: 0, GFPUCoreSlave2: 33,
    }),
    settings('ICCARM', 2, 37, {
      CCDefines: model.defines, CCIncludePath2: model.includes.map(toIarPath),
      IEndianMode: 1, IProcessor: 1, IProcessorMode2: 1, IFpuProcessor: 1,
      CCDebugInfo: 1, CCOptLevel: 0, CCOptLevelSlave: 0, IccCDialect: 1, CCLibConfigHeader: 1,
    }),
    settings('AARM', 2, 11, { AEndian: 1, AProcessor: 1, AFpuProcessor: 1, ADebug: 1 }),
    settings('ILINK', 0, 26, {
      IlinkIcfOverride: 1, IlinkIcfFile: toIarPath(relativeFrom(model.ide.referenceBase, linker.target)),
      IlinkOutputFile: `${output}.out`, IlinkDebugInfoEnable: 1, IlinkAutoLibEnable: 1, IlinkMapFile: 1,
    }),
    settings('OBJCOPY', 0, 1, {
      OOCOutputFormat: 1, OCOutputOverride: 1, OOCOutputFile: `${output}.hex`, OOCObjCopyEnable: 1,
    }),
  ].join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<project>
  <fileVersion>3</fileVersion>
  <configuration>
    <name>Debug</name>
    <toolchain><name>ARM</name></toolchain>
    <debug>1</debug>
${configuration}
  </configuration>
${groups}
</project>
`
}

export function iarWorkspace(model) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<workspace>
  <project>
    <path>$WS_DIR$\\${xmlEscape(model.request.projectName)}.ewp</path>
  </project>
</workspace>
`
}

function iarDebugger(device) {
  const cspy = settings('C-SPY', 2, 32, {
    CInput: 1, CEndian: 1, CProcessor: 1, CFpuProcessor: 1, CDevice: 1,
    MemOverride: 0, MemFile: `$TOOLKIT_DIR$\\config\\debugger\\Puya\\${device}.ddf`,
    RunToEnable: 1, RunToName: 'main', OCDynDriverList: 'CMSISDAP_ID',
    OCDownloadSuppressDownload: 0, UseFlashLoader: 1, OverrideDefFlashBoard: 0,
    FlashLoadersV3: `$TOOLKIT_DIR$\\config\\flashloader\\Puya\\Flash${device}.board`,
    MassEraseBeforeFlashing: 0,
  })
  const probe = settings('CMSISDAP_ID', 2, 4, {
    OCDriverInfo: 1, CMSISDAPInterfaceRadio: 1, CMSISDAPInterfaceCmdLine: 0,
    CMSISDAPResetList: 4, CMSISDAPJtagSpeedList: 12,
  }, { CMSISDAPResetList: 1, CMSISDAPJtagSpeedList: 0 })
  return `<?xml version="1.0" encoding="UTF-8"?>
<project>
  <fileVersion>3</fileVersion>
  <configuration>
    <name>Debug</name>
    <toolchain><name>ARM</name></toolchain>
    <debug>1</debug>
${cspy}
${probe}
  </configuration>
</project>
`
}

export function createIarFiles(model) {
  const output = new Map([
    [model.ide.projectFile, iarProject(model)],
    [model.ide.projectOptions, iarWorkspace(model)],
  ])
  const debuggerFile = model.files.find((file) => file.role === 'ide-companion' && file.target.endsWith('.ewd'))
  if (debuggerFile) output.set(debuggerFile.target, iarDebugger(model.target.device))
  return output
}
