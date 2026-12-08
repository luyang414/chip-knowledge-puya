#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs, parseEnv } from 'node:util'
import { createGitCodeRelease } from './lib/gitcode-release.mjs'
import { ARCHIVE_FORMATS, readArchiveManifest } from './lib/studio-archive.mjs'
import { contentFingerprint, sha256Bytes } from './lib/studio-assets.mjs'

const defaultArtifacts = fileURLToPath(new URL('../../build/release/puya-studio-assets/', import.meta.url))
const defaultEnvDir = fileURLToPath(new URL('../../env/', import.meta.url))
const adminPath = '/studio-assets'
const assetIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const versionPattern = /^[0-9][0-9A-Za-z._+-]{0,63}$/u
const sha256Pattern = /^sha256:[a-f0-9]{64}$/u
const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function loadAssets(root, kind, gitcode) {
  const catalog = readJson(join(root, 'catalog.json'))
  if (catalog.format !== 'studio-asset-catalog/1' || !Array.isArray(catalog.entries)) {
    throw new Error('catalog.json 必须是 studio-asset-catalog/1')
  }
  const entries = catalog.entries.filter(entry => kind === 'all' || entry.kind === kind)
  if (entries.length === 0) throw new Error('目录没有所选类型的资源')

  const identities = new Set()
  return entries.map(entry => {
    const { assetId, version, archive, distribution } = entry
    const template = entry.kind === 'project-template'
    const archiveId = template ? assetId : entry.skillId
    const identity = assetId + '@' + version
    if ((!template && entry.kind !== 'knowledge')
      || typeof assetId !== 'string' || !assetIdPattern.test(assetId)
      || typeof archiveId !== 'string' || !assetIdPattern.test(archiveId)
      || typeof version !== 'string' || !versionPattern.test(version)
      || !['local_only', 'distributable'].includes(distribution)
      || typeof entry.vendor !== 'string' || !entry.vendor
      || typeof entry.title !== 'string' || !entry.title
      || (template && !['starter', 'reference'].includes(entry.templateKind))
      || !ARCHIVE_FORMATS.has(archive?.archiveFormat) || !sha256Pattern.test(archive.sha256)
      || !Number.isSafeInteger(archive.bytes) || archive.bytes <= 0
      || !sha256Pattern.test(entry.contentFingerprint) || identities.has(identity)) {
      throw new Error('目录条目无效或重复：' + identity)
    }
    identities.add(identity)
    const { archiveFormat } = archive
    const formatLabel = archiveFormat.toUpperCase()
    const filename = archiveId + '-' + version + '.' + archiveFormat
    const path = join(root, template ? 'template' : 'knowledge', filename)
    const bytes = readFileSync(path)
    if (bytes.length !== archive.bytes || 'sha256:' + sha256Bytes(bytes) !== archive.sha256) {
      throw new Error(formatLabel + ' 大小或 SHA-256 与目录不一致：' + filename)
    }
    const manifestBytes = readArchiveManifest(archiveFormat, path, bytes)
    if (manifestBytes === undefined) {
      throw new Error(formatLabel + ' 根目录缺少 manifest.json，请用 pnpm assets:pack 重新打包：' + filename)
    }
    const manifest = JSON.parse(manifestBytes.toString('utf8'))
    const fingerprintField = template ? 'contentFingerprint' : 'content_fingerprint'
    const { [fingerprintField]: fingerprint, ...manifestBody } = manifest
    const manifestId = template ? manifest.templateId : manifest.package_id
    const manifestFormat = template ? 'template-manifest/1' : 'mcustudio-knowledge-skill/0.1'
    if (manifest.format !== manifestFormat || manifestId !== assetId || manifest.version !== version
      || manifest.vendor !== entry.vendor || fingerprint !== entry.contentFingerprint
      || (template ? manifest.templateKind !== entry.templateKind : manifest.skill_id !== archiveId)
      || (manifest.distribution !== undefined && manifest.distribution !== distribution)
      || (!template && distribution === 'distributable' && manifest.distribution !== distribution)
      || fingerprint !== contentFingerprint(manifestBody)) {
      throw new Error(formatLabel + ' 清单与目录身份、分发标记或指纹不一致：' + filename)
    }
    let contents
    if (gitcode) {
      if (distribution !== 'distributable') throw new Error('GitCode 只发布 distributable 资源：' + identity)
      if (!template) {
        const sourceManifest = readArchiveManifest(archiveFormat, path, bytes, 'references/sources/manifest.json')
        contents = sourceManifest === undefined ? undefined : JSON.parse(sourceManifest.toString('utf8')).contents
        if (!contents?.sdk || typeof contents.sdk !== 'object') {
          throw new Error('知识包归档缺少资料与 SDK 清单，请用 pnpm assets:pack 重新打包：' + filename)
        }
      }
    }
    const type = archiveFormat === '7z' ? 'application/x-7z-compressed' : 'application/zip'
    return { entry, identity, filename, manifest, contents, body: new Blob([bytes], { type }) }
  })
}

function validatePreflight(root, assets) {
  const path = join(root, 'preflight', 'preflight-summary.json')
  const preflight = readJson(path)
  if (preflight.format !== 'studio-asset-preflight/1'
    || preflight.plan?.status !== 'ok' || !sha256Pattern.test(preflight.plan.planHash)) {
    throw new Error('预检没有成功的 plan 回执')
  }
  for (const { entry, identity } of assets) {
    const template = entry.kind === 'project-template'
    const receipt = template ? preflight.template : preflight.knowledge
    if ((template ? receipt?.templateId : receipt?.packageId) !== entry.assetId
      || receipt.version !== entry.version || receipt.contentFingerprint !== entry.contentFingerprint
      || receipt.archive?.sha256 !== entry.archive.sha256
      || (receipt.archive?.archiveFormat ?? 'zip') !== entry.archive.archiveFormat) {
      throw new Error('预检回执与待发布归档不一致：' + identity)
    }
  }
  return path
}

function loadEnvironment(directory, target) {
  const prefix = target.toUpperCase()
  const values = {}
  const keys = [prefix + '_BASEURL', prefix + '_TOKEN', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SECRET',
    'GITCODE_REPOSITORY', 'GITCODE_RELEASE_TAG', 'GITCODE_TOKEN']
  const envDir = directory ?? defaultEnvDir
  const files = [resolve(envDir, '..', '.env'), resolve(envDir, '.env'), resolve(envDir, '.env.' + target)]
  const existing = files.filter(existsSync)
  if (directory !== undefined && existing.length === 0) throw new Error('--env-dir 中找不到环境文件')
  for (const file of existing) {
    const env = parseEnv(readFileSync(file, 'utf8'))
    for (const key of keys) {
      if (env[key] !== undefined) values[key] = env[key]
    }
  }
  for (const key of keys) {
    if (process.env[key] !== undefined) values[key] = process.env[key]
  }
  if (!values[keys[0]]) throw new Error('缺少 ' + keys[0] + '，请配置 env/.env.' + target + ' 或设置同名环境变量')
  const url = new URL(values[keys[0]])
  const local = loopback.has(url.hostname)
  const allowHttp = target === 'test' || local
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(keys[0] + ' 不能包含账号信息、查询参数或片段')
  }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    throw new Error(keys[0] + (allowHttp ? ' 必须使用 HTTP 或 HTTPS' : ' 必须使用 HTTPS，本机回环地址可用 HTTP'))
  }
  return {
    base: url.href.replace(/\/+$/u, ''),
    local,
    token: values[keys[1]],
    credentials: { username: values.ADMIN_USERNAME, password: values.ADMIN_PASSWORD, code: values.SECRET },
    gitcode: { repository: values.GITCODE_REPOSITORY, tag: values.GITCODE_RELEASE_TAG ?? 'V1', token: values.GITCODE_TOKEN },
  }
}

function createClient(environment) {
  let token = environment.token

  async function send(path, { method = 'GET', json, form, auth } = {}) {
    const headers = { Accept: 'application/json', 'Accept-Language': 'zh-CN' }
    if (json !== undefined) headers['Content-Type'] = 'application/json'
    if (auth) headers.Authorization = 'Bearer ' + auth
    const response = await fetch(environment.base + path, {
      method,
      headers,
      body: form ?? (json === undefined ? undefined : JSON.stringify(json)),
      redirect: 'error',
      signal: AbortSignal.timeout(form === undefined ? 30_000 : 300_000),
    })
    const body = await response.json().catch(() => null)
    return { response, body }
  }

  async function login() {
    const { credentials } = environment
    if (!credentials.username || !credentials.password || !credentials.code) {
      throw new Error('令牌缺失或已过期，需提供有效令牌，或设置 ADMIN_USERNAME、ADMIN_PASSWORD、SECRET')
    }
    const { response, body } = await send('/adminLogin', { method: 'POST', json: credentials })
    if (!response.ok || body?.code !== 200 || typeof body.token !== 'string' || !body.token) {
      throw new Error('后台登录失败，请检查账号、密码和 SECRET')
    }
    token = body.token
  }

  return async function request(path, options = {}) {
    if (!token) await login()
    let result = await send(path, { ...options, auth: token })
    if (result.response.status === 401 || result.body?.code === 401) {
      await login()
      result = await send(path, { ...options, auth: token })
    }
    const { response, body } = result
    if (options.allowMissingAsset && body?.msg === '资源不存在' && (body.code === 500 || response.status === 404)) {
      return null
    }
    if (!response.ok || body?.code !== 200) {
      throw new Error((options.method ?? 'GET') + ' ' + path + ' 失败（' + (body?.code ?? response.status) + '）'
        + (typeof body?.msg === 'string' ? '：' + body.msg : ''))
    }
    return body
  }
}

async function upload(request, asset, preflightRef, gitcode) {
  const { entry, identity, filename, body } = asset
  const assetPath = adminPath + '/assets/' + encodeURIComponent(entry.assetId)
  const releaseListPath = assetPath + '/releases'
  const existing = await request(assetPath, { allowMissingAsset: true })
  if (existing === null) {
    await request(adminPath + '/assets', { method: 'POST', json: {
      assetId: entry.assetId, kind: entry.kind, name: entry.title, vendor: entry.vendor, category: 'MCU', tags: entry.tags,
    } })
  } else if (existing.data?.kind !== entry.kind || existing.data?.vendor?.toLowerCase() !== entry.vendor.toLowerCase()) {
    throw new Error('后台资源条目与目录类型或厂商不一致：' + entry.assetId)
  }
  const list = await request(releaseListPath)
  if (!Array.isArray(list.data)) throw new Error('后台返回的版本列表无效：' + entry.assetId)
  const release = list.data.find(item => item.version === entry.version)
  if (release && (release.distribution !== entry.distribution
    || (release.contentFingerprint && release.contentFingerprint !== entry.contentFingerprint))) {
    throw new Error('同版本的内容或分发标记不同，请检查草稿或升版：' + identity)
  }
  if (release?.status === 'PUBLISHED') {
    if (release.contentFingerprint !== entry.contentFingerprint) throw new Error('已发布版本缺少匹配指纹：' + identity)
    const adminDetail = await request(adminPath + '/releases/' + encodeURIComponent(release.id))
    let publishedArchive
    const recordedFormat = adminDetail.data?.archiveFormat
    if (recordedFormat == null || gitcode) {
      const detailPath = '/app-api/studio-assets/v1/assets/' + encodeURIComponent(entry.assetId)
        + '/releases/' + encodeURIComponent(entry.version)
      publishedArchive = (await request(detailPath)).data?.archive
    }
    const existingFormat = recordedFormat ?? publishedArchive?.archiveFormat
    if (!ARCHIVE_FORMATS.has(existingFormat)) {
      throw new Error('已发布版本未返回附件格式，不能安全判断是否需要迁移：' + identity)
    }
    if (existingFormat !== entry.archive.archiveFormat) {
      throw new Error('同版本 ' + identity + ' 已发布为 ' + existingFormat.toUpperCase()
        + '，归档格式不可原地替换，请升版本后发布 ' + entry.archive.archiveFormat.toUpperCase())
    }
    if (gitcode && (publishedArchive?.url !== gitcode.archiveUrl(filename) || publishedArchive.sha256 !== entry.archive.sha256)) {
      throw new Error('同版本 ' + identity + ' 已使用其他附件，请升版本后切换至 GitCode')
    }
    console.log(identity + ' 已发布，沿用现有版本')
    return
  }
  if (release && release.status !== 'DRAFT') throw new Error('版本当前不能上传：' + identity)
  const externalUrl = gitcode && await gitcode.ensureArchive(asset)
  const id = release?.id ?? (await request(releaseListPath, { method: 'POST', json: {
    version: entry.version, distribution: entry.distribution, license: entry.license,
  } })).releaseId
  if (!/^[1-9][0-9]*$/u.test(String(id)) || (typeof id === 'number' && !Number.isSafeInteger(id))) {
    throw new Error('后台未返回有效的版本 ID：' + identity)
  }
  const releasePath = adminPath + '/releases/' + id
  let attachment
  if (externalUrl) {
    const { archiveFormat, bytes, sha256 } = entry.archive
    attachment = { json: { url: externalUrl, fileName: filename, archiveFormat, bytes, sha256,
      manifest: asset.manifest, contents: asset.contents } }
  } else {
    const form = new FormData()
    form.append('file', body, filename)
    attachment = { form }
  }
  const { data } = await request(releasePath + '/attachments', { method: 'POST', ...attachment })
  if (data?.archiveSha256 !== entry.archive.sha256 || Number(data?.bytes) !== entry.archive.bytes
    || (data.archiveFormat !== undefined && data.archiveFormat !== entry.archive.archiveFormat)) {
    throw new Error('后台返回的附件格式、大小或 SHA-256 不符：' + identity)
  }
  console.log(identity + (externalUrl ? ' 已校验 GitCode 下载并登记到草稿 ' : ' 已上传到草稿 ') + id)
  if (preflightRef !== undefined) {
    const published = await request(releasePath + '/publish', { method: 'POST', json: { preflightRef } })
    if (published.data?.status !== 'PUBLISHED' || published.data.contentFingerprint !== entry.contentFingerprint) {
      throw new Error('后台发布回执无效：' + identity)
    }
    console.log(identity + ' 已发布')
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    env: { type: 'string', default: 'local' },
    'env-dir': { type: 'string' },
    artifacts: { type: 'string', default: defaultArtifacts },
    kind: { type: 'string', default: 'all' },
    'dry-run': { type: 'boolean' },
    gitcode: { type: 'boolean' },
    draft: { type: 'boolean' },
    publish: { type: 'boolean' },
    'preflight-ref': { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) {
    console.log('用法：pnpm assets:upload [--env local|test|prod|puya] [--env-dir <配置目录>]\n'
      + '  [--artifacts <打包输出目录>] [--kind all|knowledge|project-template] [--dry-run] [--gitcode]\n'
      + '  [--draft | --preflight-ref <固定 CI 产物或发布记录>]\n'
      + '默认上传后发布，本机默认引用打包生成的预检回执。')
    return
  }
  if (!['local', 'test', 'prod', 'puya'].includes(values.env)) throw new Error('--env 不受支持')
  if (!['all', 'knowledge', 'project-template'].includes(values.kind)) throw new Error('--kind 不受支持')
  if (values.draft && (values.publish || values['preflight-ref'] !== undefined)) {
    throw new Error('--draft 不能和 --publish 或 --preflight-ref 同时使用')
  }
  const root = resolve(values.artifacts)
  const assets = loadAssets(root, values.kind, values.gitcode)
  const preflightPath = values.draft ? undefined : validatePreflight(root, assets)
  if (values['dry-run']) {
    for (const { entry, identity } of assets) {
      console.log(identity + ' ' + entry.distribution + ' ' + entry.archive.archiveFormat + ' ' + entry.archive.bytes + ' B ' + entry.archive.sha256)
    }
    return
  }
  const environment = loadEnvironment(values['env-dir'], values.env)
  if (!environment.local && assets.some(({ entry }) => entry.distribution === 'local_only')) {
    throw new Error('local_only 资源仅可上传到本机回环地址')
  }
  const gitcode = values.gitcode ? createGitCodeRelease(environment.gitcode) : undefined
  let preflightRef
  if (preflightPath !== undefined) {
    preflightRef = values['preflight-ref']
    if (preflightRef === undefined && gitcode) preflightRef = 'urn:sha256:' + sha256Bytes(readFileSync(preflightPath))
    if (preflightRef === undefined && environment.local) preflightRef = pathToFileURL(preflightPath).href
    if (!preflightRef?.trim() || preflightRef.length > 500) {
      throw new Error('发布需要不超过 500 字符的 --preflight-ref，指向固定的 CI 产物或发布记录')
    }
  }
  const request = createClient(environment)
  for (const asset of assets) await upload(request, asset, preflightRef, gitcode)
}

main().catch(error => {
  console.error('桌面资源上传失败：' + error.message)
  process.exitCode = 1
})
