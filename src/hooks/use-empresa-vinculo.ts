// Vínculo da empresa parceira do usuário logado (Hub): busca o próprio
// registro de users com expand de partner_company. Se o campo vier vazio,
// o expand falhar ou o nome da empresa não vier, devolve null — o menu
// simplesmente não mostra a linha (nunca quebrar o menu).
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { dataCurta } from '@/lib/cupons-ui'

export interface EmpresaVinculo {
  nomeEmpresa: string
  plano: string // "Prata" | "Ouro"
  contratoAte: string // "dd/mm/aaaa" ou "—"
}

export function useEmpresaVinculo(userId: string | undefined): EmpresaVinculo | null {
  const [vinculo, setVinculo] = useState<EmpresaVinculo | null>(null)

  useEffect(() => {
    if (!userId) {
      setVinculo(null)
      return
    }
    let vivo = true
    setVinculo(null)
    pb.collection('users')
      .getOne(userId, { expand: 'partner_company' })
      .then((rec: any) => {
        if (!vivo) return
        const empresa = rec?.expand?.partner_company
        if (!empresa || !empresa.name) return
        const plano = rec?.plan_tier === 'ouro' ? 'Ouro' : 'Prata'
        setVinculo({
          nomeEmpresa: String(empresa.name),
          plano,
          contratoAte: dataCurta(String(rec?.contract_end_date || '')),
        })
      })
      .catch(() => {
        // sem vínculo ou erro de expand: não mostra nada
        if (vivo) setVinculo(null)
      })
    return () => {
      vivo = false
    }
  }, [userId])

  return vinculo
}
