import { useEffect, useRef, useState } from 'react'

/**
 * Estado do salvamento automático do Caderno (PARTE 2B):
 * - 'idle'    → nada pendente;
 * - 'dirty'   → houve mudança, aguardando os 2s de quietude;
 * - 'saving'  → salvando agora;
 * - 'saved'   → salvo, com o horário (HH:MM) para exibir "Salvo às HH:MM".
 */
export type AutoSaveState =
  | { status: 'idle' }
  | { status: 'dirty' }
  | { status: 'saving' }
  | { status: 'saved'; at: string }

/** Texto do indicador, ao lado do botão "Salvar" ("Salvo às HH:MM" / "Salvando…"). */
export const autoSaveLabel = (state: AutoSaveState): string | null => {
  if (state.status === 'saving') return 'Salvando…'
  if (state.status === 'saved') return `Salvo às ${state.at}`
  return null
}

/**
 * Salvamento automático do Caderno: 2s após a última alteração (digitação no
 * título, conteúdo, mapa mental ou etiquetas) chama save(). Uma mudança durante
 * o save reagenda para depois. Devolve [estado, notificarMudança, cancelar] —
 * cancelar descarta um agendamento pendente (ex.: trocar/excluir nota).
 */
export function useNoteAutoSave(
  save: () => Promise<void>,
): [AutoSaveState, () => void, () => void] {
  const [state, setState] = useState<AutoSaveState>({ status: 'idle' })
  const timerRef = useRef<number | null>(null)
  const saveRef = useRef(save)
  const seqRef = useRef(0)

  saveRef.current = save

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const notifyChange = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    const seq = ++seqRef.current
    setState({ status: 'dirty' })
    timerRef.current = window.setTimeout(async () => {
      setState({ status: 'saving' })
      try {
        await saveRef.current()
        // Uma digitação durante o save venceu este ciclo → o novo timer assume.
        if (seq !== seqRef.current) return
        setState({
          status: 'saved',
          at: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        })
      } catch {
        // Falha não derruba a UI: indicador volta ao silencioso e o Salvar
        // manual (com toast de erro) continua disponível.
        if (seq !== seqRef.current) return
        setState({ status: 'idle' })
      }
    }, 2000)
  }

  const cancelChange = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = null
    seqRef.current++
    setState({ status: 'idle' })
  }

  return [state, notifyChange, cancelChange]
}
