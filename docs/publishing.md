# 发布到远程

本页说明把 `build/release/puya-studio-assets/` 中的知识包和工程模板发布到 GitHub、GitCode 或 Gitee，并生成仓库根 `vendor-catalog.json`。打包见[打包与产物](packaging.md)。

## 前置条件

- 已完成[打包与产物](packaging.md)中的构建和 `pnpm assets:pack`
- 工作区是干净的，`git status` 没有除发布目录外的未提交改动
- 目标平台已有仓库，当前 GitHub 仓库是 `luyang414/chip-knowledge-puya`
- 首次发布使用 `--allow-new`；之后目录由 `publish-release` 合并维护

## 1. 先 dry-run

dry-run 只检查本地归档和目录，不上传文件：

```powershell
pnpm assets:publish --dry-run --allow-new `
  --release-base-url https://github.com/luyang414/chip-knowledge-puya/releases/download `
  --artifacts build/release/puya-studio-assets `
  --catalog-out build/release/puya-studio-assets/dry-run-catalog.json
```

输出应包含知识包和工程模板两条 entry，并给出对应的 Release 下载地址模板。`dry-run-catalog.json` 只用于检查，不提交。

## 2. 设置平台令牌

令牌只放在当前进程环境或外部环境文件，不写入仓库。

```powershell
$env:GITHUB_TOKEN = '<GitHub Token>'
```

| 平台 | 令牌变量 | 发布参数 |
|---|---|---|
| GitHub | `GITHUB_TOKEN` | `--platform github` |
| GitCode | `GITCODE_TOKEN` | `--platform gitcode` |
| Gitee | `GITEE_TOKEN` | `--platform gitee` |

Token 需要目标仓库的 Release / 附件上传权限。不要把 token 写进命令回执、脚本或文档。

## 3. 发布到 GitHub

首次发布：

```powershell
pnpm assets:publish --platform github `
  --repository luyang414/chip-knowledge-puya `
  --artifacts build/release/puya-studio-assets `
  --allow-new
```

执行后会：

1. 为知识包创建或复用 `assets-v<版本>-r<修订>` Release
2. 为工程模板创建或复用对应 Release
3. 上传两个 `.7z` 归档
4. 在仓库根目录写入或更新 `vendor-catalog.json`

之后同一版本线的更新不要再次加 `--allow-new`：

```powershell
pnpm assets:publish --platform github `
  --repository luyang414/chip-knowledge-puya `
  --artifacts build/release/puya-studio-assets
```

同版本同内容会幂等成功；同版本不同内容会拒绝，必须先运行 `pnpm assets:rev` 或 `pnpm assets:rev:template`。

## 4. 提交目录

发布成功后，仓库根的 `vendor-catalog.json` 是客户端读取的权威目录，需要提交并推送：

```powershell
git add vendor-catalog.json
git commit -m "release(puya): publish studio asset catalog"
git push origin main
```

`vendor.json` 已声明：

```json
"publish": { "catalog": "vendor-catalog.json" }
```

推送后客户端才会从仓库读取目录；归档本身已经上传到平台 Release，不需要提交 `build/`。

## 5. 发布后验收

```powershell
# 确认仓库根目录存在且格式正确
Get-Content vendor-catalog.json -Raw

# 从目录中选择一个 archive.url，匿名下载后核对
# 文件大小和 SHA-256 应与 vendor-catalog.json 的 archive.bytes / archive.sha256 一致
```

同时检查：

- 目录中的 `kind` 同时包含 `knowledge` 和 `project-template`
- `archive.url` 为 HTTPS 且能匿名访问
- `contentFingerprint` 与构建回执/归档清单一致
- GitHub Release 中实际的 Tag 和文件名与目录一致

## 6. 其他平台

把平台和 token 换掉即可，`--repository` 使用对应平台的 `owner/repo`：

```powershell
pnpm assets:publish --platform gitcode --repository <owner/repo> --artifacts build/release/puya-studio-assets --allow-new
pnpm assets:publish --platform gitee --repository <owner/repo> --artifacts build/release/puya-studio-assets --allow-new
```

## 故障处理

- `缺少当前厂商目录`：先执行 `pnpm assets:pack`
- `仓库根 vendor-catalog.json 不存在`：首次发布加 `--allow-new`
- `同版本内容冲突`：先提升知识包或模板版本，再重新打包
- `401/403`：检查对应平台 token 和仓库权限
- `归档大小或 SHA-256 与目录不符`：重新执行 `pnpm assets:pack`，不要手工复制归档
