import { useEffect, useState } from 'react'
import { MagazineLinksSection, type PageWithThumb } from '@/components/admin/MagazineLinksSection'
import pb from '@/lib/pocketbase/client'
import type { PageLinkRect } from '@/lib/magazine-pdf-converter'

/**
 * Carrega as magazine_pages de uma edição e repassa à seção "Links
 * detectados", mantendo a miniatura em sincronia quando os links mudam.
 */
export function MagazineLinksSectionWrapper({
  magazineId,
  onMagazineChanged,
}: {
  magazineId: string
  onMagazineChanged?: () => void
}) {
  const [pages, setPages] = useState<PageWithThumb[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    try {
      const recs = await pb.collection('magazine_pages').getFullList<PageWithThumb>({
        filter: `magazine = '${magazineId}'`,
        sort: 'page_number',
      })
      setPages(
        recs.map((p) => ({
          ...p,
          thumbUrl: pb.files.getURL(p, p.image, { thumb: '100x140' }),
        })),
      )
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (magazineId) load()
  }, [magazineId])

  if (loading) return null

  return (
    <MagazineLinksSection
      pages={pages}
      onLinksChanged={(pageId, links: PageLinkRect[]) => {
        setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, links } : p)))
        onMagazineChanged?.()
      }}
    />
  )
}
