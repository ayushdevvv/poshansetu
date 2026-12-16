import { languages, analyse, type Kind, type Page, type Reading } from './mcp'
import type { Worker as Reader } from 'tesseract.js'
import { api } from './api'
export const MAX_PAGES = 8
export const fileTypes = 'image/jpeg,image/webp,image/png,application/pdf'
export function readyCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w)
  c.height = Math.ceil(h)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  return ctx
}
export const loadImage = async (url: string) => {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}
function snapshot(ctx: CanvasRenderingContext2D, embedded?: Reading[]): Page {
  const image = ctx.canvas.toDataURL('image/jpeg', 0.96)
  ctx.canvas.width = 0
  return { image, lines: [], embedded }
}
export async function importPages(files: File[], space: number, signal: AbortSignal) {
  const added: Page[] = []
  if (!files.length || files.length > space) throw Error('Use up to eight pages per card.')
  for (const f of files) {
    signal.throwIfAborted()
    if (!f.size || f.size > 16 * 1024 * 1024) throw Error('Choose a non-empty file up to 16 MB.')
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      const pdf = await import('pdfjs-dist')
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdf.GlobalWorkerOptions.workerSrc = worker.default
      const task = pdf.getDocument({
        data: await f.arrayBuffer(),
        isEvalSupported: false,
        maxImageSize: 32000000,
        useSystemFonts: true,
      })
      try {
        const doc = await task.promise
        if (added.length + doc.numPages > space) throw Error('Use up to eight pages per card.')
        for (let i = 1; i <= doc.numPages; i++) {
          signal.throwIfAborted()
          const p = await doc.getPage(i)
          const v = p.getViewport({ scale: 1 }),
            scale = 2350 / Math.max(v.width, v.height)
          const viewport = p.getViewport({ scale })
          const ctx = readyCanvas(viewport.width, viewport.height)
          await p.render({ canvas: ctx.canvas, viewport }).promise
          const txt = await p.getTextContent()
          const lines: Reading[] = []
          let y = Infinity
          for (const x of txt.items) {
            if (!('str' in x) || !x.str.trim()) continue
            if (Math.abs(y - x.transform[5]) > Math.max(2, x.height * 0.45))
              lines.push({ text: '', low: false })
            y = x.hasEOL ? Infinity : x.transform[5]
            lines[lines.length - 1].text += (lines[lines.length - 1].text ? ' ' : '') + x.str.trim()
          }
          added.push(snapshot(ctx, lines))
          p.cleanup()
        }
      } finally {
        await task.destroy()
      }
    } else {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) &&
        !(f.type === '' && /\.(jpe?g|png|webp)$/i.test(f.name))
      )
        throw Error('Use a JPG, PNG, WebP or PDF file.')
      const url = URL.createObjectURL(f)
      try {
        const img = await loadImage(url)
        if (img.naturalWidth * img.naturalHeight > 55000000)
          throw Error('Image dimensions are too large.')
        const scale = Math.min(1, 2750 / Math.max(img.width, img.height))
        const ctx = readyCanvas(img.width * scale, img.height * scale)
        ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height)
        added.push(snapshot(ctx))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  }
  return added
}
export type Box = { x: number; y: number; w: number; h: number }
export async function transformPage(page: Page, box?: Box) {
  const img = await loadImage(page.image)
  const w = img.width,
    h = img.height
  if (box) {
    const ctx = readyCanvas(w * box.w, h * box.h)
    ctx.drawImage(img, -box.x * w, -box.y * h)
    return snapshot(ctx)
  }
  const ctx = readyCanvas(h, w)
  ctx.translate(h, 0)
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(img, 0, 0)
  return snapshot(ctx)
}
async function inputFor(page: Page) {
  const img = await loadImage(page.image)
  const scale = Math.min(2.4, 2300 / Math.max(img.width, img.height))
  const ctx = readyCanvas(img.width * scale, img.height * scale)
  ctx.filter = 'grayscale(100%) contrast(112%)'
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height)
  return ctx.canvas
}
export const serviceScan = async (page: Page, language: string, kind: Kind, signal: AbortSignal) => {
  const body = new FormData()
  const blob = await (await fetch(page.image)).blob()
  body.append('image', blob, 'page.jpg')
  body.append('language', language)
  body.append('record_type', kind)
  const r = await api<{ ocr_text: string }>('/public/mcp-cards/extract', {
    method: 'POST',
    body,
    signal,
  })
  return r.ocr_text
    .split('\n')
    .filter((x) => x.trim())
    .map((text) => ({ text, low: true }))
}
export async function onDevice(
  pages: Page[],
  indices: number[],
  language: string,
  kind: Kind,
  signal: AbortSignal,
  progress: (n: number, pct: number) => void,
  update: (n: number, page: Page) => void,
  server = false,
) {
  let worker: Reader | undefined
  let current = indices[0],
    expired = false,
    timer: number | undefined
  const close = () => {
    expired = true
    void worker?.terminate()
  }
  const { createWorker, PSM } = await import('tesseract.js')
  const reading = async () => {
    worker = await createWorker(languages[language], 1, {
      workerPath: location.origin + '/ocr/engine/worker.min.js',
      corePath: location.origin + '/ocr/engine',
      langPath: location.origin + '/ocr/data',
      workerBlobURL: false,
      logger: (e) => {
        if (e.status === 'recognizing text' && !expired)
          progress(current, Math.round(10 + e.progress * 88))
      },
      errorHandler: () => {},
    })
    if (expired) {
      void worker.terminate()
      throw Error('Cancelled')
    }
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '300' })
    return worker
  }
  const work = async () => {
    for (const i of indices) {
      current = i
      progress(i, 0)
      signal.throwIfAborted()
      const p = pages[i]
      let lines: Reading[] = []
      if (server) lines = await serviceScan(p, language, kind, signal)
      else if (p.embedded?.length && analyse(p.embedded, kind).candidates.length >= 2) lines = p.embedded
      else {
        const c = await inputFor(p)
        const engine = worker || (await reading())
        const read = async () => {
          const { data } = await engine.recognize(c, {}, { text: true, blocks: true })
          const rows =
            data.blocks?.flatMap((b) =>
              b.paragraphs.flatMap((p) =>
                p.lines.map((l) => ({
                  text: l.text.trim(),
                  low: l.confidence < 75 || l.words.some((w) => w.confidence < 45),
                })),
              ),
            ) || []
          return rows.length
            ? rows
            : data.text
                .split('\n')
                .filter((t) => t.trim())
                .map((text) => ({ text, low: true }))
        }
        lines = await read()
        const score = (l: Reading[]) => analyse(l, kind).candidates.length
        if (!expired && score(lines) < 2 && lines.length < 100) {
          await engine.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
          const retry = await read()
          if (score(retry) > score(lines) || (!score(lines) && retry.length > lines.length))
            lines = retry
          await engine.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
        }
        c.width = 0
      }
      if (expired || signal.aborted) return
      update(i, { ...p, lines })
    }
  }
  try {
    await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(Error('Reading timed out. Crop the page or scan on this device.')),
          server ? 180000 : 90000 * indices.length,
        )
        signal.addEventListener('abort', () => reject(Error('Cancelled')), { once: true })
      }),
    ])
  } finally {
    window.clearTimeout(timer)
    close()
  }
}
