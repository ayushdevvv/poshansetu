import { cardFields, groupsFor, title, type Kind, type Values } from './mcp'
import { tr, lang } from './language'
import { jsPDF } from 'jspdf'

type CardPrint = {
  record_type: Kind
  data: Values
  centre_name?: string
  verified_by_name?: string
  verified_at?: string | null
  updated_at?: string | null
  linked_pregnancy_id?: string | null
  provenance?: string
}
export async function downloadCard(record: CardPrint) {
  await document.fonts.ready
  const doc = new jsPDF({ format: 'a4', unit: 'pt', compress: true })
  const draft = record.provenance === 'draft',
    guest = draft || record.provenance === 'guest_preview'
  const kind = tr(record.record_type === 'maternal' ? 'Maternal' : 'Child')
  const fields = cardFields(record.record_type)
  const missing = fields.filter((f) => !record.data[f.key]?.trim())
  const navy = '#102940',
    green = '#087765',
    dim = '#52697b',
    white = '#ffffff'
  const canvas = document.createElement('canvas')
  canvas.width = 1488
  canvas.height = 2105
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  const W = 744,
    H = 1052,
    margin = 38,
    w = W - 2 * margin
  const family = getComputedStyle(document.body).fontFamily
  let y = 0,
    n = 0
  function rect(x: number, top: number, width: number, height: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x, top, width, height)
  }
  function font(size: number, bold = false) {
    ctx.font = (bold ? '700 ' : '400 ') + size + 'px ' + family
  }
  function text(
    s: string,
    x: number,
    top: number,
    size: number,
    color = navy,
    bold = false,
    maxWidth = 660,
  ) {
    font(size, bold)
    ctx.fillStyle = color
    ctx.fillText(s, x, top, maxWidth)
  }
  function wrap(value: string, size: number, limit: number) {
    font(size)
    const lines: string[] = []
    for (const para of value.split('\n')) {
      let line = ''
      for (const chunk of para.split(/(\s+)/)) {
        if (line && ctx.measureText(line + chunk).width > limit) {
          lines.push(line.trimEnd())
          line = ''
        }
        if (ctx.measureText(chunk).width > limit) {
          for (const ch of Array.from(chunk)) {
            if (ctx.measureText(line + ch).width > limit) {
              lines.push(line)
              line = ''
            }
            line += ch
          }
        } else line += !line ? chunk.trimStart() : chunk
      }
      lines.push(line)
    }
    return lines
  }
  function page() {
    n++
    rect(0, 0, W, H, white)
    rect(0, 0, W, 100, navy)
    rect(0, 100, W, 5, '#31c2a2')
    text('PoshanSetu', margin, 36, 18, '#75e5cc', true)
    text(tr('Mother and Child Protection Card'), margin, 75, 24, white, true, 470)
    text(kind, 526, 36, 15, white, true, 175)
    text(
      draft ? tr('Unverified draft') : guest ? tr('Guest preview') : tr('Worker verified'),
      526,
      74,
      13,
      '#a5f0de',
      true,
      175,
    )
    const date = record.verified_at || record.updated_at
    text(title(record.data, record.record_type), margin, 141, 21, navy, true, 435)
    text(date ? new Date(date).toLocaleDateString(lang + '-IN') : '', 546, 141, 14, dim)
    text(
      (guest ? tr('Session copy') : tr(record.centre_name || 'Assigned centre')) +
        '    /    ' +
        tr('Recorded fields') +
        '  ' +
        (fields.length - missing.length) +
        ' / ' +
        fields.length,
      margin,
      167,
      13,
      dim,
      false,
      w,
    )
    y = 187
    rect(margin, 984, w, 1, '#b7d3cf')
    text(
      tr(
        draft
          ? 'Unverified draft'
          : guest
            ? 'Guest copy. No official verification.'
            : 'Checked against the physical card by a field worker.',
      ),
      margin,
      1008,
      12,
      green,
      true,
      565,
    )
    text(
      tr('Keep this private. Refer to the original card for clinical review.'),
      margin,
      1028,
      11,
      dim,
      false,
      565,
    )
    text(tr('Page') + ' ' + n, 630, 1017, 12, navy, true, 70)
  }
  function flush() {
    if (n > 1) doc.addPage()
    doc.addImage(
      canvas.toDataURL('image/jpeg', 0.96),
      'JPEG',
      0,
      0,
      doc.internal.pageSize.getWidth(),
      doc.internal.pageSize.getHeight(),
    )
  }
  function ensure(h: number) {
    if (y + h > 970) {
      flush()
      page()
    }
  }
  function group(name: string, muted = false) {
    ensure(84)
    rect(margin, y, w, 30, muted ? '#fff3df' : '#e7f5f1')
    text(name, margin + 11, y + 20, 14, muted ? '#92530d' : green, true, w - 22)
    y += 33
  }
  function row(k: string, v: string) {
    const names = wrap(k, 13, 206),
      lines = wrap(v, 14, 405)
    const total = Math.max(names.length, lines.length)
    for (let i = 0; i < total; i++) {
      if (y + 28 > 970) {
        flush()
        page()
        if (i > 0) {
          text(k, margin + 10, y + 15, 12, dim, true, 210)
          y += 24
        }
      }
      if (names[i]) text(names[i], margin + 10, y + 17, 13, dim, false, 211)
      if (lines[i]) text(lines[i], margin + 236, y + 17, 14, navy, false, 411)
      y += 21
    }
    y += 6
    rect(margin, y, w, 0.7, '#e1eaee')
    y += 4
  }
  page()
  for (const [name, all] of Object.entries(groupsFor(fields))) {
    const present = all.filter((f) => record.data[f.key]?.trim())
    if (!present.length) continue
    group(tr(name))
    for (const f of present) row(tr(f.label), record.data[f.key])
    y += 7
  }
  if (missing.length) {
    group(tr('Not recorded') + '  ·  ' + missing.length, true)
    const lines = wrap(missing.map((f) => tr(f.label)).join('   /   '), 12, w - 22)
    for (const line of lines) {
      ensure(23)
      text(line, margin + 10, y + 15, 12, dim, false, w - 22)
      y += 20
    }
    y += 10
  }
  if (!guest) {
    group(tr('Worker verification'))
    row(tr('Verified by'), tr(record.verified_by_name || 'Field worker'))
    if (record.linked_pregnancy_id)
      row(tr('Linked child') + ' / ' + tr('Maternal care'), tr('Linked to maternal care register'))
  }
  flush()
  canvas.width = 0
  doc.setProperties({ title: 'PoshanSetu | MCP', author: 'PoshanSetu' })
  doc.save('PoshanSetu-MCP-' + record.record_type + (draft ? '-draft' : guest ? '-guest' : '') + '.pdf')
}
