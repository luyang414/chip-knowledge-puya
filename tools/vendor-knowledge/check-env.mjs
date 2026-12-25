#!/usr/bin/env node
import { execFileSync, execSync } from 'node:child_process'

const checks = []

function check(label, run) {
  try {
    const value = run()
    checks.push({ label, ok: true, detail: value })
  } catch (error) {
    checks.push({ label, ok: false, detail: error.message.split(/\r?\n/)[0] })
  }
}

const command = (executable, args) => execFileSync(executable, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

check('Node.js >= 20', () => {
  const [major] = process.versions.node.split('.').map(Number)
  if (major < 20) throw new Error('当前版本 ' + process.version)
  return process.version
})

check('Python 3', () => {
  const value = command('python', ['--version'])
  const [, major] = /^Python\s+(\d+)\.(\d+)/.exec(value) ?? []
  if (major === undefined || Number(major) < 3) throw new Error(value || '无法识别 Python 版本')
  return value
})

check('PyMuPDF', () => {
  const value = command('python', ['-c', 'import fitz; print(fitz.VersionBind)'])
  if (!value) throw new Error('未安装 PyMuPDF')
  return value
})

check('openpyxl', () => {
  const value = command('python', ['-c', 'import openpyxl; print(openpyxl.__version__)'])
  if (!value) throw new Error('未安装 openpyxl')
  return value
})

// 这些检查是独立仓库运行时的本机工具链前置，不依赖其他仓库。
check('pnpm', () => {
  const agent = /^pnpm\/(\S+)/.exec(process.env.npm_config_user_agent ?? '')
  if (agent) return agent[1]
  try {
    return execSync('pnpm --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    throw new Error(error.code === 'ENOENT' ? '未安装 pnpm' : error.message)
  }
})

for (const { label, ok, detail } of checks) {
  console.log(`${ok ? '[ok]' : '[missing]'} ${label}: ${detail}`)
}
if (checks.some(({ ok }) => !ok)) {
  console.error('缺少运行前置。请安装 Node.js >= 20、pnpm、Python 3，并执行 python -m pip install pymupdf==1.28.0 openpyxl')
  process.exitCode = 1
}
