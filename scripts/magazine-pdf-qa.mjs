/**
 * QA do Bloco 2 — Revista: valida a LÓGICA de conversão (mesma de
 * src/lib/magazine-pdf-converter.ts) em Node, sem navegador:
 *   1. gera um PDF fictício de 12 páginas A4 retrato (1 link anotado)
 *   2. valida que page_ratio ≈ 0.707 e que o link é extraído com x/y/w/h em %
 *   3. valida o bloqueio de PDF landscape (páginas duplas)
 *   4. valida a retomada: 2ª passada pula as páginas já convertidas
 *
 * Rodar: node scripts/magazine-pdf-qa.mjs
 */

import { PDFDocument, PDFName, rgb, StandardFonts } from 'pdf-lib'
import fs from 'node:fs/promises'
import path from 'node:path'

const W = 595.28 // A4 retrato em pt
const H = 841.89
const LINK_PAGE = 3
const LINK_RECT = { x: 100, y: 700, w: 200, h: 40 } // coordenadas PDF (origem baixo-esquerda)
const LINK_URL = 'https://www.educacaosst.com.br/promo'

async function makePdfWithLink(outPath) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= 12; i++) {
    const page = doc.addPage([W, H])
    page.drawText(`Pagina ${i} de 12 — teste QA (nao publicar)`, {
      x: 60,
      y: H - 80,
      size: 18,
      font,
      color: rgb(0.1, 0.1, 0.3),
    })
    if (i === LINK_PAGE) {
      page.drawRectangle({
        x: LINK_RECT.x,
        y: LINK_RECT.y,
        width: LINK_RECT.w,
        height: LINK_RECT.h,
        color: rgb(0.9, 0.95, 1),
      })
    }
  }
  // Anotação de link na página 3 (igual ao que o Affinity/InDesign exportam)
  const pages = doc.getPages()
  const target = pages[LINK_PAGE - 1]
  const ctx = doc.context
  const annot = ctx.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [LINK_RECT.x, LINK_RECT.y, LINK_RECT.x + LINK_RECT.w, LINK_RECT.y + LINK_RECT.h],
    Border: [0, 0, 0],
    F: 4,
    A: { Type: 'Action', S: 'URI', URI: LINK_URL },
  })
  const ref = ctx.register(annot)
  target.node.set(PDFName.of('Annots'), ctx.obj([ref]))
  const bytes = await doc.save()
  await fs.writeFile(outPath, bytes)
  return outPath
}

const tmp = path.resolve('.qa-magazine-tmp')
await fs.mkdir(tmp, { recursive: true })

const { pdfjs } = await import('pdfjs-dist/legacy/build/pdf.mjs')

let failures = 0
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`)
  if (!cond) failures++
}

// ---- 1. PDF portrait com link
const portraitPath = await makePdfWithLink(path.join(tmp, 'portrait-12p.pdf'))
const portraitBytes = await fs.readFile(portraitPath)
const doc = await pdfjs.getDocument({ data: new Uint8Array(portraitBytes) }).promise

const page1 = await doc.getPage(1)
const vp1 = page1.getViewport({ scale: 1 })
const ratio = vp1.width / vp1.height
check(
  'page 1 é retrato',
  vp1.width < vp1.height,
  `${vp1.width.toFixed(1)}x${vp1.height.toFixed(1)}`,
)
check('page_ratio ≈ 0.707', Math.abs(ratio - 0.707) < 0.01, ratio.toFixed(4))

// conversão "em escala" como no navegador: largura final de 1600 px
const renderW = 1600
const vpR = page1.getViewport({ scale: renderW / vp1.width })
check(
  'render 1600px → altura proporcional',
  Math.abs(vpR.width - 1600) < 1,
  `${vpR.width}x${vpR.height}`,
)

// ---- 2. extração de links (mesma lógica de extractLinks)
const page3 = await doc.getPage(LINK_PAGE)
const vp3 = page3.getViewport({ scale: renderW / W })
const annotations = await page3.getAnnotations()
const links = []
for (const a of annotations) {
  if (a.subtype !== 'Link' || !a.url) continue
  const r = vp3.convertToViewportRectangle(a.rect)
  const x = Math.min(r.x1, r.x2)
  const y = Math.min(r.y1, r.y2)
  const w = Math.abs(r.x2 - r.x1)
  const h = Math.abs(r.y2 - r.y1)
  links.push({
    x: (x / vp3.width) * 100,
    y: (y / vp3.height) * 100,
    w: (w / vp3.width) * 100,
    h: (h / vp3.height) * 100,
    url: String(a.url),
  })
}
check('link detectado na página 3', links.length === 1, JSON.stringify(links[0] || null))
const l = links[0]
check(
  'link em % (0..100)',
  l && l.x >= 0 && l.x <= 100 && l.y >= 0 && l.y <= 100 && l.w > 0 && l.h <= 100,
)
check('link url correta', l && l.url === LINK_URL)
check(
  'posição do link bate com o retângulo desenhado',
  l &&
    Math.abs(l.x - (LINK_RECT.x / W) * 100) < 1 &&
    Math.abs(l.y + l.h - ((H - LINK_RECT.y) / H) * 100) < 1,
  l ? `x=${l.x.toFixed(1)} y=${l.y.toFixed(1)} w=${l.w.toFixed(1)} h=${l.h.toFixed(1)}` : '',
)

// ---- 3. bloqueio de landscape (páginas duplas)
const landscapeDoc = await PDFDocument.create()
const fontL = await landscapeDoc.embedFont(StandardFonts.Helvetica)
const lp = landscapeDoc.addPage([H, W])
lp.drawText('Pagina dupla (teste QA)', { x: 60, y: W - 80, size: 18, font: fontL })
const landscapeBytes = await landscapeDoc.save()
const ldoc = await pdfjs.getDocument({ data: new Uint8Array(landscapeBytes) }).promise
const lpage = await ldoc.getPage(1)
const lvp = lpage.getViewport({ scale: 1 })
const blocked = lvp.width > lvp.height * 1.02
check(
  'PDF landscape é bloqueado (largura > altura*1.02)',
  blocked,
  `${lvp.width.toFixed(0)}x${lvp.height.toFixed(0)}`,
)
await ldoc.destroy()

// ---- 4. retomada: 2ª passada pula as páginas existentes
const storedPages = new Set()
let converted = 0
let skipped = 0
const convertLoop = async (existing) => {
  converted = 0
  skipped = 0
  for (let i = 1; i <= doc.numPages; i++) {
    if (existing.has(i)) {
      skipped++
      continue
    }
    await doc.getPage(i)
    storedPages.add(i)
    converted++
  }
}
await convertLoop(new Set())
check('1ª passada converte 12 páginas', converted === 12 && storedPages.size === 12)
await convertLoop(new Set(storedPages))
check('2ª passada (retomada) pula 12 páginas', converted === 0 && skipped === 12)
const half = new Set([...storedPages].slice(0, 6))
await convertLoop(half)
check('retomada parcial converte só as 6 faltantes', converted === 6 && skipped === 6)
await doc.destroy()

await fs.rm(tmp, { recursive: true, force: true })

if (failures > 0) {
  console.error(`\n${failures} verificação(ões) FALHARAM`)
  process.exit(1)
}
console.log('\nTodas as verificações passaram ✅')
