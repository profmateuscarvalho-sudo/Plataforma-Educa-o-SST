import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { trackMeta } from '@/lib/meta-pixel'

// Dispara PageView a cada troca de rota. A primeira carga já é coberta pelo
// código base do index.html, então ela é ignorada aqui para não duplicar.
export function MetaPixelTracker() {
  const { pathname } = useLocation()
  const primeiraCarga = useRef(true)

  useEffect(() => {
    if (primeiraCarga.current) {
      primeiraCarga.current = false
    } else {
      trackMeta('PageView')
    }
    if (pathname === '/planos') {
      trackMeta('ViewContent', {
        content_name: 'Educação SST+ Anual',
        value: 149.0,
        currency: 'BRL',
      })
    }
  }, [pathname])

  return null
}
