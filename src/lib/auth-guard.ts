// Guarda de sessão do PocketBase — vive FORA de src/lib/pocketbase/ (a
// plataforma regenera essa pasta, então o interceptador 401 fica no bootstrap,
// src/main.tsx, e chama installAuthInterceptor()).
//
// Em um 401 de rota protegida: tenta pb.collection('users').authRefresh().
// Se o refresh falha (token expirado), limpa a sessão e manda para
// /login?redirect=<página atual> com o aviso "Sua sessão expirou. Entre
// novamente.". Também tenta authRefresh ao carregar o app (chamada única no
// bootstrap). A página de Login mostra o aviso quando o redirect traz
// ?expired=1 — esse parâmetro é o sinal do guard, não da chamada que falhou.

import pb from '@/lib/pocketbase/client'
import { ClientResponseError } from 'pocketbase'

const MSG_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

function isClientResponseError(err: unknown): err is ClientResponseError {
  return err instanceof ClientResponseError
}

// Só reage a 401 de chamadas API reais (nunca a navegação ou assets estáticos).
function isUnauthorized(err: unknown): boolean {
  return isClientResponseError(err) && err.status === 401
}

function redirectToLogin(): void {
  try {
    if (typeof window === 'undefined') return
    const path = window.location.pathname || '/'
    const query = window.location.search || ''
    const atual = (path + query).replace(/^\/+/, '') // Login navega com path relativo
    const destino =
      '/login?redirect=' + encodeURIComponent('/' + atual) + '&expired=' + encodeURIComponent('1')
    window.location.assign(destino) // recarrega o app limpo (sem estado de erro velho)
  } catch (e) {
    console.error('auth-guard: falha ao redirecionar para login', e)
  }
}

// Guarda compartilhada: enquanto um refresh está em curso, as outras chamadas
// que falharam com 401 esperam por ele em vez de disparar refresh duplicado.
let refreshEmCurso: Promise<boolean> | null = null

function tryAuthRefresh(): Promise<boolean> {
  if (refreshEmCurso) return refreshEmCurso
  refreshEmCurso = (async () => {
    try {
      if (!pb.authStore.isValid) return false
      await pb.collection('users').authRefresh()
      return pb.authStore.isValid
    } catch (err) {
      // Falha de rede (status 0): não limpa a sessão — o token pode ainda ser
      // válido quando a conexão voltar; os 401 das chamadas vão reprocessar.
      if (isClientResponseError(err) && err.status === 0) {
        console.warn('auth-guard: refresh falhou por rede; sessão mantida', err)
        return false
      }
      // Token expirado/revogado ou refresh negado: sessão não vale mais nada.
      console.warn('auth-guard: refresh falhou, limpando sessão', err)
      pb.authStore.clear()
      return false
    } finally {
      // Libera a guarda só no próximo tick — chamadas enfileiradas no mesmo
      // tick reusam a mesma promessa.
      setTimeout(() => {
        refreshEmCurso = null
      }, 0)
    }
  })()
  return refreshEmCurso
}

// Chamada em todo 401 — protegida por guarda para não disparar em cascata.
async function handleUnauthorized(): Promise<void> {
  const ok = await tryAuthRefresh()
  if (ok) return // token renovado: a chamada original não é refeita, mas o usuário segue logado
  redirectToLogin()
}

/**
 * Instala o interceptador global de 401 sobre o PocketBase SDK.
 * Chamar uma única vez no bootstrap (src/main.tsx).
 */
export function installAuthInterceptor(): void {
  // Ao carregar o app: se há token salvo (mesmo vencido), tenta renovar uma vez.
  // Se não der, mantém a sessão como está — páginas públicas não devem ser
  // bloqueadas; o redirect para /login só acontece em 401 de rota protegida.
  if (pb.authStore.isValid) {
    void tryAuthRefresh()
  }

  const sendOriginal = pb.send.bind(pb)
  // Intercepta chamadas do próprio SDK (pb.send é o caminho comum de todos os
  // métodos de coleção e de rotas custom /backend/v1/... via pb.send).
  pb.send = async function patchedSend(path, options) {
    try {
      return await sendOriginal(path, options)
    } catch (err) {
      if (isUnauthorized(err)) {
        await handleUnauthorized()
      }
      throw err // a tela decide o que exibir (nunca zeros com falha silenciosa)
    }
  } as typeof pb.send
}

export const AUTH_GUARD_SESSION_EXPIRED_MESSAGE = MSG_SESSAO_EXPIRADA
