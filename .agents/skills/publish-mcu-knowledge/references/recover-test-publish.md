# 超时对账与重试

- **版本列表 GET 超时。** 已知发布 ID 时查 `GET /studio-assets/releases/{releaseId}`。需要版本列表时，继续用 `GET /studio-assets/assets/{assetId}/releases`，允许一次更长的读取。若 GitCode 已有同名附件，先匿名核对文件大小和 SHA-256，发布脚本可复用字节一致的附件。
- **写请求超时。** 先查公开的固定版本详情，再按发布 ID 查询后台状态。已 `PUBLISHED` 且数据一致时直接验收。若 `POST /publish` 超时，后台确认同一记录仍为 `DRAFT`，并且先前已收到校验一致的附件回执，可对同一 ID 重试 `POST /studio-assets/releases/{releaseId}/publish`。请求体为 `{"preflightRef":"urn:sha256:<预检文件 SHA-256>"}`，已有明确发布记录时沿用其引用。状态仍不明确时，报告最后一个已确认的步骤。

## 测试后台版本列表慢时

以下调用保留现有上传脚本的鉴权、归档校验和发布逻辑。将 `$mcuTestApiBase` 设为已核对的 `TEST_BASEURL`，包括接口前缀。仅对该 API 的版本列表 GET 延长到 90 秒。适用于已经确认可执行的本次发布，预检时在末尾加 `--dry-run`。

```powershell
@'
import { resolve } from 'node:path'

const [, , apiBase, ...args] = process.argv
const base = new URL(apiBase)
const prefix = base.pathname.replace(/\/+$/u, '') + '/studio-assets/assets/'
const realFetch = globalThis.fetch

globalThis.fetch = (input, options) => {
  const url = new URL(input)
  const method = options?.method ?? 'GET'
  if (method === 'GET' && url.origin === base.origin &&
      url.pathname.startsWith(prefix) && url.pathname.endsWith('/releases')) {
    return realFetch(input, { ...options, signal: AbortSignal.timeout(90_000) })
  }
  return realFetch(input, options)
}
process.argv = [process.argv[0], resolve('tools/build/upload-studio-assets.mjs'), ...args]
await import('./tools/build/upload-studio-assets.mjs')
'@ | node --input-type=module - $mcuTestApiBase --env test --gitcode --kind knowledge --artifacts $mcuArtifacts
```
