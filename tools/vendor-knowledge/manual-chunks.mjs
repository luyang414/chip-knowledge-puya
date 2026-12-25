import { extname } from 'node:path'
import { extractOfficeSource } from './office-sources.mjs'
import { extractPdfText, sha256 } from './sources.mjs'

function docxChunks(blocks) {
  const chunks = []
  let paragraphs = []
  let heading
  let caption
  const flush = () => {
    if (!paragraphs.length) return
    chunks.push({ section_slug: `body-${paragraphs[0].position}`, kind: 'prose',
      title: heading, text: paragraphs.map(block => block.text).join('\n') })
    paragraphs = []
  }
  for (const block of blocks) {
    if (block.kind === 'table') {
      flush()
      const text = block.rows.map(row => row.map(cell => cell.replaceAll('\n', ' ')).join(' | ')).join('\n')
      if (text.replace(/[|\s]/gu, '')) chunks.push({ section_slug: `body-${block.position}`, kind: 'table',
        title: caption ?? heading, table_caption: caption, text })
      caption = undefined
    } else {
      if (block.level !== null) {
        flush()
        heading = block.text
      }
      paragraphs.push(block)
      caption = /^表\s*[\d]/u.test(block.text) ? block.text : undefined
    }
  }
  flush()
  return chunks
}

function manualChunkId(sourceId, locator) {
  return sha256(`${sourceId}\u0000${locator}`).slice(0, 16)
}

export function extractManualChunks({ source, series, bytes }) {
  let entries
  let dependencies
  switch (extname(source.path).toLowerCase()) {
    case '.pdf': {
      const document = extractPdfText(bytes)
      dependencies = document.dependencies
      entries = Object.entries(document.pages).filter(([, text]) => text.trim()).map(([page, text]) => ({
        section_slug: `page-${page}`, page: Number(page), title: `第 ${page} 页`, kind: 'prose', text: text.trim()
      }))
      break
    }
    case '.docx': {
      const document = extractOfficeSource(bytes, 'docx')
      dependencies = document.dependencies
      entries = docxChunks(document.content)
      break
    }
    default: throw new Error('不支持的手册格式：' + source.path)
  }
  const chunks = entries.map((entry, ordinal) => ({
    chunk_id: manualChunkId(source.id, entry.section_slug), ordinal, doc_type: source.kind,
    authority: 'numeric', series, source_id: source.id, source_sha256: source.sha256,
    ...entry, title: entry.title ?? entry.section_slug, anchor_path: [entry.title ?? entry.section_slug],
    char_len: entry.text.length
  }))
  return { chunks, dependencies }
}
