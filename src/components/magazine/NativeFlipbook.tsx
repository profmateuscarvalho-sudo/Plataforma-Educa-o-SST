// src/components/magazine/NativeFlipbook.tsx
// Leitor próprio da Revista Educação SST (substitui o FlipHTML5 nas edições com reader_source = "native").
// Usa a biblioteca page-flip (StPageFlip, licença MIT). As páginas são criadas fora do React
// (a biblioteca move os elementos no DOM); só a página de assinatura usa React, via portal.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PageFlip, type PageFlipSettings } from 'page-flip'
// MESMO import do hook use-magazine-read-link: pb é export default em
// src/lib/pocketbase/client.ts (arquivo gerado pela plataforma — não editar).
import pb from '@/lib/pocketbase/client'

type PageLink = { x: number; y: number; w: number; h: number; url: string }

type ApiPage = {
  page_number: number
  width: number
  height: number
  links?: PageLink[] | null
  image_url: string
}

type ApiResponse = {
  magazine: {
    id: string
    title: string
    page_count: number
    page_ratio?: number | null
    toc?: unknown
    preview_pages?: number | null
  }
  full_access: boolean
  pages: ApiPage[]
}

type Props = {
  magazineId: string
  /** Chamado quando a rota responde 401: redirecionar para login e voltar a esta edição. */
  onRequireLogin: () => void
  /** Renderiza o MagazineBuyButton (compra avulsa) com as props que a tela já usa hoje. */
  renderPurchase?: () => ReactNode
  subscribeHref?: string
}

const LOAD_BEHIND = 2
const LOAD_AHEAD = 4
// Os links das imagens usam token de arquivo de curta duração; renovamos antes de expirar.
const TOKEN_MAX_AGE_MS = 90_000

// Mesmo padrão do hook use-magazine-read-link (via src/lib/magazine-read-link.ts):
// GET na rota protegida com pb.send e o token de login do authStore.
function fetchMagazinePages(magazineId: string): Promise<ApiResponse> {
  return pb.send<ApiResponse>(`/backend/v1/magazine-pages/${magazineId}`, { method: 'GET' })
}

function currentUserId(): string | undefined {
  const store = pb.authStore as unknown as { record?: { id?: string }; model?: { id?: string } }
  return store.record?.id ?? store.model?.id
}

export default function NativeFlipbook({
  magazineId,
  onRequireLogin,
  renderPurchase,
  subscribeHref = '/planos',
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const orderRef = useRef<number[]>([]) // posição no livro -> número da página
  const imgRefs = useRef<Map<number, HTMLImageElement>>(new Map())
  const urlRef = useRef<Map<number, string>>(new Map())
  const fetchedAt = useRef(0)
  const retried = useRef<Set<number>>(new Set())
  const refreshing = useRef<Promise<void> | null>(null)
  const loginRef = useRef(onRequireLogin)
  loginRef.current = onRequireLogin

  const [data, setData] = useState<ApiResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paywallNode, setPaywallNode] = useState<HTMLElement | null>(null)
  const [index, setIndex] = useState(0)
  const [bookSize, setBookSize] = useState(0)

  // 1) Busca inicial das páginas liberadas para este usuário
  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    fetchMagazinePages(magazineId)
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((err: { status?: number }) => {
        if (!alive) return
        if (err?.status === 401) {
          loginRef.current()
          return
        }
        setError('Não foi possível carregar a edição. Tente novamente em instantes.')
      })
    return () => {
      alive = false
    }
  }, [magazineId])

  // Renova os links (tokens) das imagens; chamadas simultâneas compartilham a mesma requisição
  const refreshUrls = useCallback((): Promise<void> => {
    if (!refreshing.current) {
      refreshing.current = fetchMagazinePages(magazineId)
        .then((res) => {
          res.pages.forEach((p) => urlRef.current.set(p.page_number, p.image_url))
          fetchedAt.current = Date.now()
        })
        .catch(() => undefined)
        .finally(() => {
          refreshing.current = null
        })
    }
    return refreshing.current
  }, [magazineId])

  // Carrega só as imagens próximas da página atual
  const loadAround = useCallback(
    async (center: number) => {
      if (Date.now() - fetchedAt.current > TOKEN_MAX_AGE_MS) await refreshUrls()
      const order = orderRef.current
      for (let k = center - LOAD_BEHIND; k <= center + LOAD_AHEAD; k++) {
        const pageNumber = order[k]
        if (pageNumber === undefined) continue
        const img = imgRefs.current.get(pageNumber)
        const url = urlRef.current.get(pageNumber)
        if (img && url && !img.getAttribute('src')) img.src = url
      }
    },
    [refreshUrls],
  )

  // Se uma imagem falhar (token expirado), busca a rota de novo e tenta uma única vez
  const retryImage = useCallback(
    async (pageNumber: number) => {
      if (retried.current.has(pageNumber)) return
      retried.current.add(pageNumber)
      await refreshUrls()
      const img = imgRefs.current.get(pageNumber)
      const url = urlRef.current.get(pageNumber)
      if (img && url) img.src = url
    },
    [refreshUrls],
  )

  // Registra o clique em link/anúncio sem atrasar a abertura da nova aba
  const logClick = useCallback(
    (page: number, url: string) => {
      const user = currentUserId()
      if (!user) return
      pb.collection('magazine_clicks')
        .create({ user, magazine: magazineId, page, url })
        .catch(() => undefined)
    },
    [magazineId],
  )

  // 2) Monta o livro quando os dados chegam
  useEffect(() => {
    const host = hostRef.current
    if (!data || !host) return

    const { magazine, full_access, pages } = data
    const ratio = magazine.page_ratio && magazine.page_ratio > 0 ? magazine.page_ratio : 0.72
    const sorted = [...pages].sort((a, b) => a.page_number - b.page_number)

    orderRef.current = sorted.map((p) => p.page_number)
    urlRef.current = new Map(sorted.map((p) => [p.page_number, p.image_url]))
    imgRefs.current = new Map()
    retried.current = new Set()
    fetchedAt.current = Date.now()

    const stop = (e: Event) => e.stopPropagation()
    const root = document.createElement('div') // a biblioteca remove este nó ao ser destruída
    host.appendChild(root)
    const nodes: HTMLElement[] = []

    sorted.forEach((p) => {
      const page = document.createElement('div')
      page.className = 'nfb-page'
      page.dataset.density = 'soft'

      const img = document.createElement('img')
      img.alt = `Página ${p.page_number}`
      img.draggable = false
      img.decoding = 'async'
      img.addEventListener('contextmenu', (e) => e.preventDefault())
      img.addEventListener('load', () => page.classList.add('nfb-loaded'))
      img.addEventListener('error', () => {
        void retryImage(p.page_number)
      })
      page.appendChild(img)
      imgRefs.current.set(p.page_number, img)

      ;(p.links ?? []).forEach((link) => {
        if (!link?.url) return
        const a = document.createElement('a')
        a.className = 'nfb-link'
        a.href = link.url
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        a.title = link.url
        a.style.left = `${link.x}%`
        a.style.top = `${link.y}%`
        a.style.width = `${link.w}%`
        a.style.height = `${link.h}%`
        // impede que o clique no link vire a página
        a.addEventListener('mousedown', stop)
        a.addEventListener('touchstart', stop, { passive: true })
        a.addEventListener('click', (e) => {
          e.stopPropagation()
          logClick(p.page_number, link.url)
        })
        page.appendChild(a)
      })

      nodes.push(page)
    })

    // Página de assinatura logo depois da prévia (conteúdo React entra via portal)
    let paywall: HTMLElement | null = null
    if (!full_access) {
      paywall = document.createElement('div')
      paywall.className = 'nfb-page nfb-paywall'
      paywall.dataset.density = 'soft'
      paywall.addEventListener('mousedown', stop)
      paywall.addEventListener('touchstart', stop, { passive: true })
      nodes.push(paywall)
    }

    const baseWidth = 550
    const settings: Partial<PageFlipSettings> = {
      width: baseWidth,
      height: Math.round(baseWidth / ratio),
      size: 'stretch',
      minWidth: 260,
      maxWidth: 900,
      minHeight: Math.round(260 / ratio),
      maxHeight: Math.round(900 / ratio),
      showCover: true,
      usePortrait: true, // celular: 1 página; computador: revista aberta em 2
      autoSize: true,
      drawShadow: true,
      maxShadowOpacity: 0.4,
      flippingTime: 700,
      mobileScrollSupport: false,
    }

    const flip = new PageFlip(root, settings)
    flip.loadFromHTML(nodes)
    flip.on('flip', (e) => {
      const i = Number(e.data) || 0
      setIndex(i)
      void loadAround(i)
    })

    flipRef.current = flip
    setBookSize(nodes.length)
    setPaywallNode(paywall)
    setIndex(0)
    void loadAround(0)

    return () => {
      flipRef.current = null
      setPaywallNode(null)
      try {
        flip.destroy()
      } catch {
        /* ignorar */
      }
      if (root.parentNode) root.parentNode.removeChild(root)
    }
  }, [data, loadAround, retryImage, logClick])

  // Setas do teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      if (e.key === 'ArrowRight') flipRef.current?.flipNext()
      if (e.key === 'ArrowLeft') flipRef.current?.flipPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error) {
    return <div className="nfb-msg">{error}</div>
  }

  const total = data?.magazine.page_count ?? 0
  const onPaywall = !!paywallNode && index >= orderRef.current.length
  const currentNumber = orderRef.current[index] ?? orderRef.current.length
  const label = !data
    ? ''
    : onPaywall
      ? `Fim da prévia · ${total} páginas`
      : `${currentNumber} / ${total}`

  return (
    <div className="nfb">
      <style>{CSS}</style>

      {!data && <div className="nfb-msg">Carregando a edição…</div>}

      <div ref={hostRef} className="nfb-host" />

      {data && (
        <div className="nfb-bar">
          <button
            type="button"
            onClick={() => flipRef.current?.flipPrev()}
            disabled={index <= 0}
            aria-label="Página anterior"
          >
            ‹ Anterior
          </button>
          <span className="nfb-count" aria-live="polite">
            {label}
          </span>
          <button
            type="button"
            onClick={() => flipRef.current?.flipNext()}
            disabled={index >= bookSize - 1}
            aria-label="Próxima página"
          >
            Próxima ›
          </button>
        </div>
      )}

      {paywallNode &&
        createPortal(
          <div className="nfb-paywall-inner">
            <h3>Continue lendo a edição completa</h3>
            <p>
              Assine o Educação SST+ e tenha acesso a todas as edições da Revista, cursos e aulas ao
              vivo.
            </p>
            <a className="nfb-btn" href={subscribeHref}>
              Assinar
            </a>
            {renderPurchase ? <div className="nfb-buy">{renderPurchase()}</div> : null}
          </div>,
          paywallNode,
        )}
    </div>
  )
}

const CSS = `
.nfb{width:100%;max-width:1200px;margin:0 auto;display:flex;flex-direction:column;align-items:center;gap:14px;user-select:none;-webkit-user-select:none}
.nfb-host{width:100%}
.nfb-page{position:relative;overflow:hidden;background:#eef2ee}
.nfb-page img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity .25s;pointer-events:none}
.nfb-page.nfb-loaded img{opacity:1}
.nfb-page:not(.nfb-loaded):not(.nfb-paywall)::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#eef2ee 0%,#f8faf8 50%,#eef2ee 100%);background-size:200% 100%;animation:nfb-shimmer 1.4s infinite}
@keyframes nfb-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
.nfb-link{position:absolute;z-index:3;border-radius:4px;outline:2px solid transparent;transition:outline-color .2s,background-color .2s}
.nfb-link:hover{outline-color:rgba(242,140,40,.9);background-color:rgba(242,140,40,.08)}
.nfb-paywall{background:#0f3d2e;color:#fff}
.nfb-paywall-inner{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:10%;text-align:center}
.nfb-paywall-inner h3{margin:0;font-size:clamp(18px,2.4vw,28px);line-height:1.2;color:#fff}
.nfb-paywall-inner p{margin:0;font-size:clamp(13px,1.4vw,16px);opacity:.9}
.nfb-btn{display:inline-block;background:#f28c28;color:#fff;font-weight:700;padding:12px 32px;border-radius:999px;text-decoration:none}
.nfb-btn:hover{filter:brightness(1.05)}
.nfb-buy{margin-top:4px}
.nfb-bar{display:flex;align-items:center;gap:16px}
.nfb-bar button{border:1px solid #0f3d2e;background:#fff;color:#0f3d2e;border-radius:999px;padding:8px 18px;font-weight:600;cursor:pointer}
.nfb-bar button:disabled{opacity:.35;cursor:default}
.nfb-count{min-width:110px;text-align:center;font-variant-numeric:tabular-nums;color:#0f3d2e}
.nfb-msg{padding:48px 16px;text-align:center;color:#555}
`
