import { useEffect, useState, type ReactNode } from 'react'
import { getNews } from '@/services/news'
import { News } from '@/types'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Newspaper } from 'lucide-react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

/**
 * Card "Notícias de SST" da coluna direita do Caderno Virtual (PARTE 1B).
 * Mostra só as 5 mais recentes (sem rolagem interna) e abre o conteúdo num Dialog.
 */
export function NewsPanel() {
  const [news, setNews] = useState<News[]>([])
  const [selected, setSelected] = useState<News | null>(null)

  useEffect(() => {
    getNews()
      .then(setNews)
      .catch(() => {})
  }, [])

  // Sem rolagem interna: só as 5 notícias mais recentes entram no card.
  const recentes = news.slice(0, 5)

  const getImage = (item: News): string | null => {
    if (Array.isArray(item.image) && item.image.length > 0) {
      return pb.files.getUrl(item, item.image[0])
    }
    if (typeof item.image === 'string' && item.image) {
      return pb.files.getUrl(item, item.image)
    }
    if (item.images && item.images.length > 0) {
      return pb.files.getUrl(item, item.images[0])
    }
    return null
  }

  return (
    <>
      <section
        aria-label="Notícias de SST"
        className="rounded-[14px] border border-[#E6E0D2] bg-white p-5"
      >
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <h2 className="font-serif text-xl font-bold leading-tight text-foreground">
            Notícias de SST
          </h2>
          <Link
            to="/noticias"
            className="shrink-0 text-xs font-semibold text-[#17784F] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ver todas
          </Link>
        </div>

        {recentes.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <Newspaper aria-hidden="true" className="mb-2 h-6 w-6 text-[#B9B2A0]" />
            <p className="text-sm text-muted-foreground">Nenhuma notícia por enquanto.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E6E0D2]">
            {recentes.map((n) => (
              <li key={n.id} className="first:pt-0 last:pb-0 py-3">
                <button
                  type="button"
                  onClick={() => setSelected(n)}
                  className="w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="text-sm font-semibold leading-snug text-foreground line-clamp-2">
                    {n.title}
                  </p>
                  <p className="mt-1 text-[11px] uppercase tracking-wide text-[#7F7869]">
                    {format(new Date(n.created), "dd 'de' MMM',' yyyy", { locale: ptBR })}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto rounded-[20px] border-[#E6E0D2] bg-white">
          <DialogTitle className="font-serif text-xl font-bold text-foreground">
            {selected?.title}
          </DialogTitle>
          {selected && getImage(selected) && (
            <img
              src={getImage(selected)!}
              alt={selected.title}
              width={640}
              height={256}
              className="max-h-64 w-full rounded-[14px] object-cover"
            />
          )}
          {selected && (
            <div
              className="prose prose-sm max-w-none text-foreground"
              dangerouslySetInnerHTML={{ __html: selected.content }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

/**
 * Barra de formatação compacta e arredondada (fundo #FBFAF6) do editor da nota.
 * Renderiza os controles via children para reaproveitar os comandos do RichTextEditor.
 */
export function NoteFormattingToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1 rounded-full border border-[#E6E0D2] bg-[#FBFAF6] px-2 py-1.5">
      {children}
    </div>
  )
}
