// Leque de capas do topo da /assinar: as 5 edições mais recentes do banco
// (mesma fonte de dados que o hero usava — coleção "magazines"), a mais
// recente na frente/centro e as anteriores atrás, giradas (±7° e ±14°) com
// sombra suave. No celular fica acima do bloco de preço e não estoura a
// largura (larguras + sobreposição calculadas para caber em ~240px).
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Magazine } from '@/types'

const LIMITES = 5

// Rotação por posição (esquerda → direita); centro 0°.
const ROTACOES = [-14, -7, 0, 7, 14]

// A capa mais recente (índice 0) vai para o CENTRO; as anteriores abrem para
// os lados em pares (1 à esquerda, 2 à direita, …).
const POSICAO_DA_CAPA = [2, 1, 3, 0, 4]

export function AssinarCapasLeque() {
  const [capas, setCapas] = useState<Magazine[]>([])

  useEffect(() => {
    let ativo = true
    pb.collection('magazines')
      .getList<Magazine>(1, LIMITES, { sort: '-created' })
      .then((res) => {
        if (ativo) setCapas(res.items)
      })
      .catch(() => {
        if (ativo) setCapas([]) // sem capas: a página segue sem o leque
      })
    return () => {
      ativo = false
    }
  }, [])

  if (capas.length === 0) return null

  return (
    <div>
      <div className="relative flex w-full items-center justify-center py-2">
        {capas.map((capa, i) => {
          const posicao = POSICAO_DA_CAPA[i]
          const rotacao = ROTACOES[posicao]
          const url = capa.thumbnail ? pb.files.getUrl(capa, capa.thumbnail) : undefined
          if (!url) return null
          return (
            <img
              key={capa.id}
              src={url}
              alt={i === 0 ? `Capa da edição ${capa.title}` : ''}
              width={122}
              height={163}
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchPriority={i === 0 ? 'high' : undefined}
              decoding={i === 0 ? undefined : 'async'}
              className={
                'aspect-[3/4] w-[68px] rounded-[6px] object-cover shadow-[0_18px_36px_rgba(0,0,0,0.35)] ' +
                'sm:w-[104px] md:w-[122px] ' +
                (i === 0 ? '' : 'ml-[-26px] sm:ml-[-34px]')
              }
              style={{
                transform: `rotate(${rotacao}deg)`,
                transformOrigin: '50% 100%',
                zIndex: 5 - Math.abs(posicao - 2),
                position: 'relative',
              }}
            />
          )
        })}
      </div>
      {/* Sombra de chão do leque */}
      <div
        aria-hidden="true"
        className="mx-auto mt-1 h-3.5 w-[62%] rounded-full bg-black/30 blur-md"
      />
    </div>
  )
}
