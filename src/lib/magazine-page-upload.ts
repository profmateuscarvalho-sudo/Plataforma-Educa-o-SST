/**
 * Upload/persistência das páginas convertidas em magazine_pages.
 * Separa a lógica de banco da conversão (magazine-pdf-converter.ts) para
 * manter os arquivos pequenos e testáveis.
 */

import pb from '@/lib/pocketbase/client'
import {
  convertPage,
  renderCoverBlob,
  type ConvertedPage,
  type MagazinePageRecord,
  type ProgressState,
} from '@/lib/magazine-pdf-converter'
import type { PDFDocumentProxy } from 'pdfjs-dist'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export interface UploadPageResult {
  record: MagazinePageRecord
  converted: ConvertedPage
}

/** Busca as páginas já existentes da edição (retomada). */
export async function fetchExistingPages(magazineId: string): Promise<MagazinePageRecord[]> {
  const records = await pb.collection('magazine_pages').getFullList<MagazinePageRecord>({
    filter: `magazine = "${magazineId}"`,
    sort: 'page_number',
  })
  return records.map((r) => ({ id: r.id, page_number: r.page_number, links: r.links ?? null }))
}

export async function createMagazinePageRecord(
  magazineId: string,
  converted: ConvertedPage,
): Promise<MagazinePageRecord> {
  const form = new FormData()
  form.append('magazine', magazineId)
  form.append('page_number', String(converted.page_number))
  form.append('width', String(converted.width))
  form.append('height', String(converted.height))
  form.append('links', JSON.stringify(converted.links))
  const ext = converted.blob.type === 'image/webp' ? 'webp' : 'jpg'
  form.append(
    'image',
    new File([converted.blob], `page-${converted.page_number}.${ext}`, {
      type: converted.blob.type,
    }),
  )
  const rec = await pb.collection('magazine_pages').create<MagazinePageRecord>(form)
  return { id: rec.id, page_number: rec.page_number, links: rec.links ?? null }
}

/** Atualiza os links de uma página existente (edição/remoção de áreas clicáveis). */
export async function updateMagazinePageLinks(
  pageId: string,
  links: { x: number; y: number; w: number; h: number; url: string }[],
): Promise<void> {
  await pb.collection('magazine_pages').update(pageId, { links: JSON.stringify(links) })
}

export async function deleteMagazinePage(pageId: string): Promise<void> {
  await pb.collection('magazine_pages').delete(pageId)
}

/** Apaga TODAS as páginas da edição (usado no "Substituir PDF"). */
export async function deleteAllMagazinePages(magazineId: string): Promise<number> {
  const existing = await fetchExistingPages(magazineId)
  for (const p of existing) {
    await pb.collection('magazine_pages').delete(p.id)
  }
  return existing.length
}

export interface PipelineOptions {
  magazineId: string
  /** Páginas já existentes — retomada pula esses números. */
  existingPages?: MagazinePageRecord[]
  coverNeeded: boolean
  onProgress?: (p: ProgressState) => void
  onPageStored?: (pageNumber: number) => void
  shouldAbort?: () => boolean
}

export interface PipelineResult {
  totalPages: number
  convertedPages: number
  skippedPages: number
  pageRatio: number
  coverBlob: Blob | null
  failures: { page_number: number; error: string }[]
  aborted: boolean
}

/**
 * Loop principal: UMA página por vez, render → encode → upload → próxima.
 * Até 3 tentativas por página com espera crescente (1s, 3s, 9s).
 */
export async function runConversionPipeline(
  doc: PDFDocumentProxy,
  opts: PipelineOptions,
): Promise<PipelineResult> {
  const { magazineId } = opts
  const totalPages = doc.numPages
  const existing = new Set((opts.existingPages || []).map((p) => p.page_number))
  const startedAt = Date.now()
  const failures: PipelineResult['failures'] = []
  let convertedPages = 0
  let skippedPages = 0
  let aborted = false
  let pageRatio = 0
  let coverBlob: Blob | null = null

  const progress = (current: number) => {
    opts.onProgress?.({
      current,
      total: totalPages,
      startedAt,
      finishedPages: convertedPages,
    })
  }

  // Capa a partir da página 1 quando a edição não tem thumbnail.
  if (opts.coverNeeded && !existing.has(1)) {
    try {
      coverBlob = await renderCoverBlob(doc)
    } catch (err) {
      console.error('Falha ao gerar capa:', err)
    }
  }

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    if (opts.shouldAbort?.()) {
      aborted = true
      break
    }
    // RETOMADA: pula o que já existe para esta edição.
    if (existing.has(pageNumber)) {
      skippedPages++
      progress(pageNumber)
      continue
    }
    let lastErr: unknown = null
    let stored: MagazinePageRecord | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const converted = await convertPage(doc, pageNumber)
        if (pageNumber === 1) {
          pageRatio = converted.width / converted.height
        }
        const record = await createMagazinePageRecord(magazineId, converted)
        stored = record
        // memória: o blob foi empacotado no FormData; descarta a referência
        converted.blob = new Blob([])
        break
      } catch (err) {
        lastErr = err
        console.error(`Página ${pageNumber} falhou (tentativa ${attempt + 1}):`, err)
        if (attempt < 2) {
          await sleep(1000 * Math.pow(3, attempt)) // 1s, 3s
        }
      }
    }
    if (!stored) {
      failures.push({
        page_number: pageNumber,
        error: lastErr instanceof Error ? lastErr.message : String(lastErr),
      })
      // Se nem a capa veio e a página 1 falhou, a capa não existirá.
      continue
    }
    convertedPages++
    opts.onPageStored?.(pageNumber)
    progress(pageNumber)
  }

  return {
    totalPages,
    convertedPages,
    skippedPages,
    pageRatio,
    coverBlob,
    failures,
    aborted,
  }
}
