// LEITOR FLIPBOOK PRÓPRIO (BLOCO 3a) — usa a lib page-flip (StPageFlip, MIT),
// em modo HTML (loadFromHTML). Os dados vêm SEMPRE de GET /backend/v1/
// magazine-pages/:id (rota protegida — o servidor decide o acesso), NUNCA de
// campos da listagem. O livro tem page_count divs (numeração/contador reais),
// mas as imagens carregam SOB DEMANDA: só a janela atual ±3 recebe <img>.
// Sem acesso completo, logo após a última página de prévia entra UMA página de
// assinatura (texto + Assinar → /planos + MagazineBuyButton).
// 401 da rota é delegado ao guard existente (src/lib/auth-guard.ts), que tenta
// authRefresh e manda para /login?redirect=... voltando a esta mesma edição.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageFlip } from 'page-flip'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MagazineBuyButton } from '@/components/magazine/MagazineBuyButton'
import { useAuth } from '@/hooks/use-auth'
import pb from '@/lib/pocketbase/client'
import { cn } from '@/lib/utils'
import {
  fetchMagazinePages,
  isUnauthorizedError,
  type MagazinePageData,
  type MagazinePagesResponse,
} from '@/lib/magazine-pages'

/** Janela de pré-carregamento: páginas atual ±3 recebem <img>. */
const LAZY_WINDOW = 3
/** Proporção padrão (retrato A4-like) quando a edição não informa page_ratio. */
const RATIO_PADRAO = 0.72

interface NativeFlipbookProps {
  magazineId: string
  className?: string
}

export function NativeFlipbook({ magazineId, className }: NativeFlipbookProps) {
  const navigate = useNavigate()
  const { user } = useAuth()

  const containerRef = useRef<HTMLDivElement>(null)
  const pageFlipRef = useRef<PageFlip | null>(null)
  /** Marcador anti-recursão: UMA recarga de URLs por montagem (token expirado). */
  const reloadedRef = useRef(false)

  const [data, setData] = useState<MagazinePagesResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [currentPage, setCurrentPage] = useState(1) // 1-based (número exibido)
  const [failedPages, setFailedPages] = useState<Set<number>>(() => new Set())

  const pageCount = data?.magazine.page_count || 0
  const pageRatio = data?.magazine.page_ratio || RATIO_PADRAO
  const fullAccess = data?.full_access ?? false
  const previewPages = data?.magazine.preview_pages || 0

  // ---- Carga inicial (e recarga única após falha de token) -------------------
  useEffect(() => {
    let vivo = true
    setLoading(true)
    setError(null)
    setFailedPages(new Set())
    setCurrentPage(1)
    reloadedRef.current = false
    fetchMagazinePages(magazineId)
      .then((res) => {
        if (vivo) setData(res)
      })
      .catch((err) => {
        if (!vivo) return
        // 401: o guard global (src/lib/auth-guard.ts) já tentou authRefresh e,
        // falhando, mandou para /login?redirect=<esta edição>. Aqui só
        // paramos o spinner — não duplicamos o redirect.
        if (isUnauthorizedError(err)) return
        setError('Não foi possível carregar as páginas da edição.')
      })
      .finally(() => {
        if (vivo) setLoading(false)
      })
    return () => {
      vivo = false
    }
  }, [magazineId, reloadKey])

  // ---- Mapa page_number → dados ---------------------------------------------
  const pagesByNumber = useMemo(() => {
    const map = new Map<number, MagazinePageData>()
    for (const p of data?.pages || []) map.set(p.page_number, p)
    return map
  }, [data])

  // ---- Composição do livro ---------------------------------------------------
  const hasSubscribePage = !fullAccess && pageCount > 0
  const subscribePageNumber = hasSubscribePage ? previewPages + 1 : null
  const totalPages = pageCount + (hasSubscribePage ? 1 : 0)

  // ---- Imagens sob demanda: janela atual ± LAZY_WINDOW -----------------------
  const loadableWindow = useMemo(() => {
    const set = new Set<number>()
    if (!pageCount) return set
    const from = Math.max(1, currentPage - LAZY_WINDOW)
    const to = Math.min(pageCount, currentPage + LAZY_WINDOW)
    for (let n = from; n <= to; n++) set.add(n)
    return set
  }, [currentPage, pageCount])

  // ---- Montagem do PageFlip (uma vez por carga de dados) ---------------------
  useEffect(() => {
    const el = containerRef.current
    if (!el || loading || error || !data || totalPages === 0) return

    const parent = el.parentElement
    const larguraDisponivel = Math.max(
      280,
      parent ? parent.clientWidth - 16 : window.innerWidth - 32,
    )
    const alturaDisponivel = Math.max(320, Math.min(760, window.innerHeight * 0.72))

    // Célula de página: a altura vem da proporção informada pela edição
    // (page_ratio = largura/altura); a largura da célula nunca passa da metade
    // da área (modo revista aberta) nem da altura máxima derivada da proporção.
    const larguraPorPagina = Math.min(larguraDisponivel / 2, alturaDisponivel * pageRatio)
    const pageFlip = new PageFlip(el, {
      width: Math.round(larguraPorPagina),
      height: Math.round(larguraPorPagina / pageRatio),
      size: 'stretch',
      minWidth: 220,
      maxWidth: 1200,
      minHeight: 100,
      maxHeight: 1200,
      showCover: true,
      usePortrait: true,
      mobileScrollSupport: false,
      maxShadowOpacity: 0.5,
      flippingTime: 700,
      swipeDistance: 15,
    })

    // As divs .flipbook-page existem ANTES deste effect (render declarativo),
    // então loadFromHTML encontra todas (page_count + página de assinatura).
    pageFlip.loadFromHTML(el.querySelectorAll<HTMLDivElement>('.flipbook-page'))
    pageFlipRef.current = pageFlip

    pageFlip.on('flip', (e: { data: number }) => {
      // e.data é o índice 0-based da página esquerda/superior do spread.
      setCurrentPage(Math.min(pageCount, (e.data || 0) + 1))
    })

    return () => {
      try {
        pageFlip.destroy()
      } catch {
        /* já destruído */
      }
      pageFlipRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, loading, error, totalPages, pageRatio, pageCount])

  // ---- Teclado ←/→ -----------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const pf = pageFlipRef.current
      if (!pf) return
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        pf.flipNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        pf.flipPrev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- Clique em link: grava magazine_clicks antes de abrir ------------------
  const handleClickLink = useCallback(
    (link: { url: string }, pageNumber: number) => {
      // stopPropagation no próprio <a> evita que o flipbook vir a página;
      // aqui só resta gravar o clique e abrir em nova aba.
      if (user) {
        // Regra da coleção magazine_clicks: create = auth.id != "" &&
        // user = @request.auth.id. Fire-and-forget: não bloqueia a abertura.
        pb.collection('magazine_clicks')
          .create({ user: user.id, magazine: magazineId, page: pageNumber, url: link.url })
          .catch(() => {})
      }
      window.open(link.url, '_blank', 'noopener,noreferrer')
    },
    [user, magazineId],
  )

  // ---- Falha de imagem: agenda recarga única das URLs ------------------------
  const handleImageError = useCallback((pageNumber: number) => {
    setFailedPages((prev) => {
      const next = new Set(prev)
      next.add(pageNumber)
      return next
    })
    if (!reloadedRef.current) {
      reloadedRef.current = true
      setReloadKey((k) => k + 1)
    }
  }, [])

  // ---- Barra -----------------------------------------------------------------
  const goPrev = useCallback(() => pageFlipRef.current?.flipPrev(), [])
  const goNext = useCallback(() => pageFlipRef.current?.flipNext(), [])

  const handleBuy = useCallback(
    (_magazineId: string) => {
      // Mesmo padrão do MagazineReader: visitante vai ao login e volta.
      if (!user) {
        navigate(`/login?redirect=${encodeURIComponent(window.location.pathname)}`)
        return
      }
      navigate('/planos')
    },
    [user, navigate],
  )

  // ---- Render ----------------------------------------------------------------
  if (loading) {
    return (
      <div
        className={cn('flex w-full items-center justify-center py-24', className)}
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Carregando páginas da edição…</span>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className={cn('flex w-full flex-col items-center gap-3 py-20 text-center', className)}>
        <p className="text-sm text-muted-foreground">
          {error || 'Não foi possível carregar as páginas da edição.'}
        </p>
        <Button
          variant="outline"
          onClick={() => setReloadKey((k) => k + 1)}
          className="rounded-full"
        >
          Tentar novamente
        </Button>
      </div>
    )
  }

  const magazineTitle = data.magazine.title
  const alturaSkeleton = `calc((min(100vw - 32px, 1200px) / 2) / ${pageRatio})`

  return (
    <div className={cn('flex w-full flex-col items-center gap-4', className)}>
      {/* Livro. min-h-[280px] garante a célula mínima do StPageFlip. */}
      <div className="w-full max-w-[1200px] px-2">
        <div
          ref={containerRef}
          className="w-full"
          style={{ minHeight: 280 }}
          role="region"
          aria-label={`Leitor da edição ${magazineTitle}`}
        >
          {Array.from({ length: totalPages }, (_, i) => {
            const n = i + 1 // 1-based
            const isCover = n === 1
            const isSubscribe = hasSubscribePage && n === subscribePageNumber
            const pageData = pagesByNumber.get(n)

            // Janela lazy: apenas atual ±3 recebe <img>.
            const shouldLoad = loadableWindow.has(n) || isCover
            const imgSrc = pageData?.image_url || ''
            const emFalha = failedPages.has(n) && !reloadedRef.current

            return (
              <div
                key={n}
                className="flipbook-page"
                style={{ backgroundColor: '#fff', overflow: 'hidden' }}
              >
                {isSubscribe ? (
                  <SubscribePage magazineId={magazineId} onBuy={handleBuy} />
                ) : shouldLoad && imgSrc && !emFalha ? (
                  <PageImage
                    src={imgSrc}
                    pageNumber={n}
                    magazineTitle={magazineTitle}
                    onError={handleImageError}
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center bg-muted/40"
                    style={{ aspectRatio: pageRatio }}
                    aria-hidden="true"
                  >
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground/60" />
                  </div>
                )}

                {/* Áreas clicáveis: posição em % da página; clique grava
                    magazine_clicks e NÃO vira a página (stopPropagation). */}
                {shouldLoad &&
                  (pageData?.links || []).map((link, idx) => (
                    <a
                      key={idx}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleClickLink(link, n)
                      }}
                      className="absolute z-10 block transition-shadow hover:outline hover:outline-2 hover:outline-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      style={{
                        left: `${link.x}%`,
                        top: `${link.y}%`,
                        width: `${link.w}%`,
                        height: `${link.h}%`,
                      }}
                      aria-label={`Abrir link da página ${n}`}
                    />
                  ))}
              </div>
            )
          })}
        </div>
      </div>

      {/* Barra inferior discreta: anterior | contador | próxima */}
      <nav
        className="flex items-center gap-2 rounded-full border border-border bg-card/90 px-2 py-1.5 shadow-sm backdrop-blur"
        aria-label="Navegação de páginas da revista"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Página anterior"
          onClick={goPrev}
          disabled={currentPage <= 1}
          className="h-9 w-9 rounded-full text-foreground hover:bg-muted"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[4.5rem] text-center text-sm font-medium tabular-nums text-foreground">
          {currentPage} / {pageCount || totalPages}
          {hasSubscribePage && currentPage === subscribePageNumber ? '+' : ''}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Próxima página"
          onClick={goNext}
          disabled={currentPage >= totalPages}
          className="h-9 w-9 rounded-full text-foreground hover:bg-muted"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </nav>
      <p className="text-[11px] text-muted-foreground">
        Use as setas ← → do teclado ou arraste o canto da página.
        {failedPages.size > 0 ? ' Algumas imagens falharam ao carregar.' : ''}
      </p>
    </div>
  )
}

// ---- <img> da página (componente à parte para manter o loop simples) ----------
function PageImage({
  src,
  pageNumber,
  magazineTitle,
  onError,
}: {
  src: string
  pageNumber: number
  magazineTitle: string
  onError: (n: number) => void
}) {
  return (
    <img
      src={src}
      alt={`Página ${pageNumber} da edição ${magazineTitle}`}
      className="h-full w-full object-cover"
      loading="lazy"
      onError={() => onError(pageNumber)}
    />
  )
}

// ---- Página de assinatura (prévia esgotada) -----------------------------------
function SubscribePage({ magazineId, onBuy }: { magazineId: string; onBuy: (id: string) => void }) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-4 bg-card px-6 py-10 text-center"
      style={{ colorScheme: 'light' }}
    >
      <h2 className="font-serif text-xl font-bold text-foreground md:text-2xl">
        Continue lendo a edição completa
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground md:text-base">
        Assine o Educação SST+ e tenha acesso a todas as edições da Revista, cursos e aulas ao vivo.
      </p>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Button
          onClick={() => onBuy(magazineId)}
          className="h-11 rounded-full bg-[#FDBE2D] font-bold text-[#1C1B18] hover:bg-[#e0a724]"
        >
          Assinar
        </Button>
        <MagazineBuyButton magazineId={magazineId} onBuy={onBuy} className="w-full" />
      </div>
    </div>
  )
}
