import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const officeReader = `
import io, json, platform, sys, zipfile
from xml.etree import ElementTree

data = io.BytesIO(sys.stdin.buffer.read())
dependencies = {'python': platform.python_version()}
if sys.argv[1] == 'xlsx':
    import openpyxl
    dependencies['openpyxl'] = openpyxl.__version__
    workbook = openpyxl.load_workbook(data, read_only=True, data_only=True)
    content = [[str(cell).strip() if cell is not None else '' for cell in row]
               for row in workbook[sys.argv[2]].values]
    workbook.close()
else:
    ns = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
    with zipfile.ZipFile(data) as archive:
        xml = ElementTree.fromstring(archive.read('word/document.xml'))
        styles = ElementTree.fromstring(archive.read('word/styles.xml')) if 'word/styles.xml' in archive.namelist() else []
    def word(name):
        return ns + name
    def outline(element, path):
        item = element.find(path)
        return int(item.get(word('val'))) if item is not None else None
    def paragraph(element):
        return ''.join((node.text or '') if node.tag == word('t') else
                       '\\t' if node.tag == word('tab') else '\\n' if node.tag in (word('br'), word('cr')) else ''
                       for node in element.iter()).strip()
    style_levels = {style.get(word('styleId')): outline(style, word('pPr') + '/' + word('outlineLvl')) for style in styles}
    content = []
    for position, node in enumerate(xml.find(word('body')), 1):
        if node.tag == word('p'):
            text = paragraph(node)
            if not text:
                continue
            props = node.find(word('pPr'))
            level = None
            if props is not None:
                style = props.find(word('pStyle'))
                level = outline(props, word('outlineLvl'))
                if level is None and style is not None:
                    level = style_levels.get(style.get(word('val')))
            content.append({'position': position, 'kind': 'prose', 'text': text, 'level': level})
        elif node.tag == word('tbl'):
            rows = [['\\n'.join(paragraph(p) for p in cell.findall(word('p'))).strip()
                     for cell in row.findall(word('tc'))] for row in node.findall(word('tr'))]
            content.append({'position': position, 'kind': 'table', 'rows': rows})
print(json.dumps({'content': content, 'dependencies': dependencies}))
`

export function extractOfficeSource(bytes, format, sheet = '') {
  assert.ok(['xlsx', 'docx'].includes(format), 'unsupported Office source format')
  return JSON.parse(execFileSync('python', ['-c', officeReader, format, sheet], {
    input: bytes, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024
  }))
}
