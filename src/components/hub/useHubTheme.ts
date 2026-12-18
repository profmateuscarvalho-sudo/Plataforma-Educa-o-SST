// Tema do topo do Hub: carrega do localStorage (sem piscar para o padrão),
// sobrepõe com o valor da conta (users.hub_theme) quando existir e salva a
// escolha no servidor via updateProfile (regra de update: id = @request.auth.id).
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import {
  HUB_TEMAS,
  HUB_THEME_IDS,
  temaPorId,
  type HubTheme,
  type HubThemeId,
} from '@/components/hub/hub-themes'

const LS_KEY = 'hub-theme'

export function useHubTheme() {
  const { user, updateProfile } = useAuth()

  // 1º render: localStorage (ou verde) — sem flash do padrão.
  const [temaId, setTemaId] = useState<HubThemeId>(() => {
    try {
      const salvo = localStorage.getItem(LS_KEY)
      return salvo ? temaPorId(salvo) : 'verde'
    } catch {
      return 'verde'
    }
  })

  // Ao entrar, o valor da CONTA sobrepõe o localStorage quando existir.
  const temaDaConta = (user as any)?.hub_theme
  const userId = user?.id
  useEffect(() => {
    if (temaDaConta) {
      const normalizado = temaPorId(temaDaConta)
      setTemaId(normalizado)
      try {
        localStorage.setItem(LS_KEY, normalizado)
      } catch {
        /* localStorage indisponível: segue com o valor da conta */
      }
    }
  }, [userId, temaDaConta]) // eslint-disable-line react-hooks/exhaustive-deps

  const setTema = useCallback(
    (id: HubThemeId) => {
      setTemaId(id)
      try {
        localStorage.setItem(LS_KEY, id)
      } catch {
        /* localStorage indisponível: só o estado em memória */
      }
      // Persiste na conta do próprio aluno (update do próprio registro,
      // pelo caminho que o app já usa para o usuário logado).
      if (user) {
        updateProfile({ hub_theme: id }).catch(() => {})
      }
    },
    [user, updateProfile],
  )

  const tema: HubTheme = HUB_TEMAS[temaId]

  return { temaId, tema, setTema, temasDisponiveis: HUB_THEME_IDS }
}
