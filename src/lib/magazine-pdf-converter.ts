/**
 * Conversão de PDF → páginas de revista — roda NO NAVEGADOR do admin.
 * O PDF nunca é enviado ao servidor: cada página é renderizada em canvas,
 * codificada como WebP (fallback JPEG) e enviada como arquivo na coleção
 * magazine_pages via SDK (regras create/update só admin).
 *
 * Dependência: pdfjs-dist (worker configurado no módulo).
 */

import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
// Vite: ?url inclui o worker no bundle e devolve a URL final (dev e build).
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/** Largura final (px) do canvas de cada página. */
export const PAGE_RENDER_WIDTH = 1600
/** Largura (px) da capa gerada a partir da página 1 quando não há thumbnail. */
export const COVER_RENDER_WIDTH = 600
/** Qualidade inicial do WebP; reduz até a imagem caber em 3 MB. */
const WEBP_QUALITY_START = 0.82
const JPEG_QUALITY_START = 0.85
/** Limite da coleção magazine_pages (campo image). */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024

export interface PageLinkRect {
  x: number // % da largura
  y: number // % da altura
  w: number // % da largura
  h: number // % da altura
  url: string
}

export interface ConvertedPage {
  page_number: number
  blob: Blob
  width: number
  height: number
  links: PageLinkRect[]
}

export interface MagazinePageRecord {
  id: string
  page_number: number
  links: PageLinkRect[] | null
}

export interface ProgressState {
  current: number
  total: number
  startedAt: number
  finishedPages: number
}

/** Mensagem exata pedida para o bloqueio de PDF em páginas duplas (landscape). */
export const SPREAD_WARNING =
  'Este PDF parece estar em páginas duplas. Exporte do Affinity em páginas individuais.'

export class LandscapePdfError extends Error {
  constructor() {
    super(SPREAD_WARNING)
    this.name = 'LandscapePdfError'
  }
}

export interface ConvertCallbacks {
  onProgress?: (p: ProgressState) => void
  /** Chamada após cada página convertida com sucesso (permite persistir em tempo real). */
  onPageConverted?: (page: ConvertedPage) => Promise<void>
  shouldAbort?: () => boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Abre o PDF e valida que a página 1 é retrato. Lança LandscapePdfError caso contrário. */
export async function openAndValidatePdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const doc = await pdfjs.getDocument({ data }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  // Margem de tolerância: páginas quase quadradas levemente mais largas são aceitas.
  if (viewport.width > viewport.height * 1.02) {
    page.cleanup()
    await doc.destroy()
    throw new LandscapePdfError()
  }
  page.cleanup()
  return doc
}

/**
 * Renderiza UMA página, extrai os links anotados e devolve o blob pronto
 * para upload. Não cria registro — isso fica com o chamador.
 */
export async function convertPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  renderWidth = PAGE_RENDER_WIDTH,
): Promise<ConvertedPage> {
  const page: PDFPageProxy = await doc.getPage(pageNumber)
  try {
    const base = page.getViewport({ scale: 1 })
    const scale = renderWidth / base.width
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D indisponível neste navegador')

    // Fundo branco: PDFs com transparência não ficam pretos no JPEG/WebP.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise

    const links = await extractLinks(page, viewport)

    const { blob, width, height } = await encodeCanvas(canvas)
    return { page_number: pageNumber, blob, width, height, links }
  } finally {
    // Libera memória da página do PDF.
    page.cleanup()
  }
}

/** WebP 0.82 (fallback JPEG 0.85), reduzindo a qualidade até caber em 3 MB. */
async function encodeCanvas(canvas: HTMLCanvasElement): Promise<{
  blob: Blob
  width: number
  height: number
}> {
  const width = canvas.width
  const height = canvas.height
  // 1) tenta WebP
  let blob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY_START)
  let quality = WEBP_QUALITY_START
  if (blob.type !== 'image/webp') {
    // navegador sem suporte a WebP no canvas.toBlob → fallback JPEG
    blob = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY_START)
    quality = JPEG_QUALITY_START
  }
  // 2) se exceder 3 MB, reduz a qualidade gradualmente; por último, reduz a resolução
  let scaleDown = 1
  let guard = 0
  while (blob.size > MAX_IMAGE_BYTES && guard < 30) {
    guard++
    if (quality > 0.4) {
      quality -= 0.06
      const type = blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
      blob = await canvasToBlob(canvas, type, quality)
    } else {
      scaleDown *= 0.85
      const reduced = await downscaleCanvas(canvas, scaleDown)
      blob = await canvasToBlob(reduced, blob.type, quality)
    }
  }
  return { blob, width, height }
}

async function downscaleCanvas(
  canvas: HTMLCanvasElement,
  factor: number,
): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(canvas.width * factor))
  c.height = Math.max(1, Math.round(canvas.height * factor))
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(canvas, 0, 0, c.width, c.height)
  }
  return c
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b && b.size > 0) resolve(b)
        else reject(new Error(`Falha ao codificar imagem (${type})`))
      },
      type,
      quality,
    )
  })
}

/**
 * Lê page.getAnnotations() e devolve apenas links com url, convertendo o
 * rect para x/y/w/h em % da página via viewport.convertToViewportRectangle.
 */
export async function extractLinks(
  page: PDFPageProxy,
  viewport: pdfjs.PageViewport,
): Promise<PageLinkRect[]> {
  try {
    const annotations = await page.getAnnotations()
    const links: PageLinkRect[] = []
    for (const a of annotations) {
      if (a.subtype !== 'Link' || !a.url) continue
      const rect = (
        viewport as unknown as {
          convertToViewportRectangle: (r: number[]) => {
            x1: number
            y1: number
            x2: number
            y2: number
          }
        }
      ).convertToViewportRectangle(a.rect)
      const x = Math.min(rect.x1, rect.x2)
      const y = Math.min(rect.y1, rect.y2)
      const w = Math.abs(rect.x2 - rect.x1)
      const h = Math.abs(rect.y2 - rect.y1)
      if (w <= 0 || h <= 0) continue
      links.push({
        x: (x / viewport.width) * 100,
        y: (y / viewport.height) * 100,
        w: (w / viewport.width) * 100,
        h: (h / viewport.height) * 100,
        url: String(a.url),
      })
    }
    return links
  } catch (err) {
    console.error('Erro ao extrair anotações do PDF:', err)
    return []
  }
}

/** Gera a capa (thumbnail) a partir de uma página já renderizada, em 600 px. */
export async function renderCoverBlob(doc: PDFDocumentProxy): Promise<Blob> {
  const page = await convertPage(doc, 1, COVER_RENDER_WIDTH)
  return page.blob
}

export { pdfjs }
