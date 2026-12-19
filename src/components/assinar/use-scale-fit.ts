import { useEffect, useRef, useState } from 'react'

/**
 * Mede a largura real do container (ResizeObserver) e devolve o fator de
 * escala = larguraDisponível / larguraInterna. O mockup do Hub é renderizado
 * numa largura fixa de projeto (ex. 1280px de desktop) e reduzido por
 * transform: scale — o elemento pai recebe width/height "reais" já
 * multiplicados pelo fator, então nada estoura nem deixa buraco.
 * `escala` fica em 0 enquanto o container tem largura zero (montagem).
 */
export function useScaleFit(larguraInterna: number) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [escala, setEscala] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      const w = el.clientWidth
      if (w > 0) setEscala(w / larguraInterna)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [larguraInterna])

  return { ref, escala }
}
