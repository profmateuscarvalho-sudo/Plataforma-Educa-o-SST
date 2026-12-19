// Resumo fixo da compra avulsa de revista exibido no cadastro e no login
// quando a URL traz ?buyEdition=<id> — sem seletor de planos.
// O preço vem do servidor (/backend/v1/magazine-pricing); a capa da listagem
// pública de revistas (a guarda só esconde o link de leitura, não a capa).
import { useEffect, useState } from 'react'
import { Newspaper } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchMagazinePricing, priceForEdition, formatBRL } from '@/lib/magazine-pricing'
import { extractMagazineIssueNumber } from '@/lib/magazine-utils'
import type { Magazine } from '@/types'

export function useBuyEditionSummary(buyEditionId: string | null) {
  const [magazine, setMagazine] = useState<Magazine | null>(null)
  const [loading, setLoading] = useState(Boolean(buyEditionId))

  useEffect(() => {
    if (!buyEditionId) {
      setMagazine(null)
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    // Um único item da listagem pública (sem campos de leitura — a guarda os esconde)
    pb.collection('magazines')
      .getOne<Magazine>(buyEditionId)
      .then((m) => alive && setMagazine(m))
      .catch(() => alive && setMagazine(null))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [buyEditionId])

  const [price, setPrice] = useState(0)
  useEffect(() => {
    if (!buyEditionId) return
    let alive = true
    fetchMagazinePricing()
      .then((p) => alive && setPrice(priceForEdition(p, buyEditionId)))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [buyEditionId])

  const issue = extractMagazineIssueNumber(magazine?.title, '')
  const rotulo = issue ? `Revista Nº ${issue}` : 'Revista Educação SST'
  const resumo = magazine ? `${rotulo} — ${formatBRL(price || 0)}` : ''
  return { magazine, loading, price, rotulo, resumo }
}

export function BuyEditionSummary({ magazineId }: { magazineId: string }) {
  const { magazine, loading, rotulo, resumo } = useBuyEditionSummary(magazineId)

  if (loading) {
    return (
      <div className="p-4 rounded-2xl border-2 border-[#173F33] bg-[#FAF8F3] flex items-center gap-3">
        <Skeleton className="w-14 h-[76px] rounded-lg bg-[#E4DED1]/70 shrink-0" />
        <div className="space-y-2 flex-1">
          <Skeleton className="h-4 w-40 bg-[#E4DED1]/70" />
          <Skeleton className="h-3 w-28 bg-[#E4DED1]/70" />
        </div>
      </div>
    )
  }

  const thumb =
    magazine?.thumbnail && magazine?.collectionId
      ? pb.files.getUrl(magazine, magazine.thumbnail, { thumb: '100x0' })
      : null

  return (
    <div className="p-4 rounded-2xl border-2 border-[#173F33] bg-[#FAF8F3] flex items-center gap-3">
      {thumb ? (
        <img
          src={thumb}
          alt={magazine?.title || 'Capa da revista'}
          width={56}
          height={76}
          className="w-14 h-[76px] object-cover rounded-lg border border-[#E4DED1] shrink-0"
        />
      ) : (
        <div className="w-14 h-[76px] rounded-lg border border-[#E4DED1] bg-white flex items-center justify-center shrink-0">
          <Newspaper className="w-6 h-6 text-[#7F7869]" />
        </div>
      )}
      <div className="min-w-0">
        <p className="font-bold text-sm text-[#173F33]">{rotulo}</p>
        <p className="text-xs text-[#5F5A4F] mt-0.5">{resumo || 'Compra avulsa da edição'}</p>
      </div>
    </div>
  )
}
