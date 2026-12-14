// Cliente da rota protegida GET /backend/v1/magazine-pages/:magazineId
// (pb_hooks/magazine_pages.js — Bloco 1b). Requer login (401 deslogado);
// o servidor decide o acesso (admin/is_free/assinatura ativa/compra 'paid')
// e devolve a edição completa ou só as páginas de prévia, com image_url
// já carregando o file token de curta duração emitido server-side.
import pb from '@/lib/pocketbase/client'
import { ClientResponseError } from 'pocketbase'

export interface MagazinePageLink {
  x: number
  y: number
  w: number
  h: number
  url: string
}

export interface MagazinePageData {
  page_number: number
  width: number
  height: number
  links: MagazinePageLink[] | null
  image_url: string
}

export interface MagazinePagesInfo {
  id: string
  title: string
  page_count: number
  page_ratio: number
  toc: unknown
  preview_pages: number
}

export interface MagazinePagesResponse {
  magazine: MagazinePagesInfo
  full_access: boolean
  pages: MagazinePageData[]
}

export function isUnauthorizedError(err: unknown): boolean {
  return err instanceof ClientResponseError && err.status === 401
}

function parseLinks(raw: unknown): MagazinePageLink[] {
  let list: unknown = raw
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  return list
    .map((l) => {
      const o = (l ?? {}) as Record<string, unknown>
      return {
        x: Number(o.x) || 0,
        y: Number(o.y) || 0,
        w: Number(o.w) || 0,
        h: Number(o.h) || 0,
        url: String(o.url || ''),
      }
    })
    .filter((l) => l.url && l.w > 0 && l.h > 0)
}

export async function fetchMagazinePages(magazineId: string): Promise<MagazinePagesResponse> {
  const res = await pb.send<Partial<MagazinePagesResponse>>(
    `/backend/v1/magazine-pages/${encodeURIComponent(magazineId)}`,
    { method: 'GET' },
  )

  const rawPages = Array.isArray(res?.pages) ? res.pages : []
  const pages: MagazinePageData[] = rawPages.map((p) => {
    const o = (p ?? {}) as Record<string, unknown>
    return {
      page_number: Number(o.page_number) || 0,
      width: Number(o.width) || 0,
      height: Number(o.height) || 0,
      links: parseLinks(o.links),
      image_url: String(o.image_url || ''),
    }
  })

  const m = (res?.magazine ?? {}) as Record<string, unknown>
  return {
    magazine: {
      id: String(m.id || ''),
      title: String(m.title || ''),
      page_count: Number(m.page_count) || 0,
      page_ratio: Number(m.page_ratio) || 0,
      toc: m.toc ?? null,
      preview_pages: Number(m.preview_pages) || 0,
    },
    full_access: !!res?.full_access,
    pages,
  }
}
