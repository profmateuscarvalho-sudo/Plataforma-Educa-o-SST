// Tela pública /resgatar — PASSO 4 dos Cupons e Vouchers.
// Fluxo: usuário informa o código (pré-preenchido por ?voucher=); se não está
// logado, o código é guardado no sessionStorage e ele é mandado para /register
// (ou /login) com redirect de volta para cá; ao voltar, o código é recuperado
// do storage e da URL (?voucher=) e o resgate acontece ao clicar em
// "Ativar meu acesso".
// O front NUNCA valida o voucher: só chama POST /backend/v1/voucher/resgatar
// e exibe a resposta do servidor (plano e data de fim em dd/mm/aaaa, sem fuso —
// a rota devolve AAAA-MM-DD e dataCurta lê só as partes da data).
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, ArrowRight, BadgeCheck, Gift, Loader2, PartyPopper } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/hooks/use-auth'
import { dataCurta } from '@/lib/cupons-ui'

const STORAGE_KEY = 'voucherPendente'

export function ResgatarVoucher() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()

  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<{ plan_tier: string; until: string } | null>(null)

  // ?voucher= preenche o campo e guarda o código; ao voltar de login/cadastro
  // (redirect /resgatar?voucher=…) recupera da URL. O storage é o fallback
  // para o caso de a URL chegar limpa.
  useEffect(() => {
    const daUrl = (params.get('voucher') || '').trim().toUpperCase()
    if (daUrl) {
      setCode(daUrl)
      sessionStorage.setItem(STORAGE_KEY, daUrl)
      return
    }
    const guardado = (sessionStorage.getItem(STORAGE_KEY) || '').trim().toUpperCase()
    if (guardado) setCode(guardado)
  }, [params])

  const goToAuth = (modo: 'login' | 'register') => {
    const codigo = code.trim().toUpperCase()
    sessionStorage.setItem(STORAGE_KEY, codigo)
    navigate(
      `/${modo}?redirect=${encodeURIComponent(`/resgatar?voucher=${encodeURIComponent(codigo)}`)}`,
    )
  }

  const handleResgatar = async () => {
    const codigo = code.trim().toUpperCase()
    if (!codigo) {
      setError('Digite o código do voucher.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await pb.send<{ ok: boolean; plan_tier: string; until: string }>(
        '/backend/v1/voucher/resgatar',
        {
          method: 'POST',
          body: JSON.stringify({ code: codigo }),
          headers: { 'Content-Type': 'application/json' },
        },
      )
      setSucesso({ plan_tier: res.plan_tier, until: res.until })
      sessionStorage.removeItem(STORAGE_KEY)
    } catch (err: any) {
      // Mensagens em português vêm da rota (vouchers.js): "Código inválido",
      // "Voucher vencido", "Voucher esgotado", "Você já usou este voucher"…
      // O corpo { ok:false, error } do e.json() chega em err.response/err.data.
      const msg =
        err?.response?.error ||
        err?.data?.error ||
        (typeof err?.message === 'string' && !/^(The request failed|\d{3})/.test(err.message)
          ? err.message
          : null)
      setError(msg || 'Não foi possível resgatar o voucher. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F1E8]">
      <header className="border-b border-[#E6E0D2] bg-white">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4">
          <Link to="/" className="font-serif text-xl font-bold text-[#1C1B18]">
            Educação SST
          </Link>
          {!user && (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => goToAuth('login')}>
                Entrar
              </Button>
              <Button size="sm" onClick={() => goToAuth('register')}>
                Criar conta
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md">
          {sucesso ? (
            <div
              className="rounded-[20px] border border-[#E6E0D2] bg-white p-8 text-center"
              role="status"
            >
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
                <PartyPopper className="h-8 w-8 text-emerald-600" aria-hidden="true" />
              </span>
              <h1 className="mt-5 font-serif text-2xl font-bold text-[#1C1B18]">
                Seja bem-vindo à Educação SST!
              </h1>
              <p className="mt-3 text-base text-[#5F5A4F]">
                Seu acesso{' '}
                <strong className="text-[#1C1B18]">
                  {sucesso.plan_tier === 'ouro' ? 'Ouro' : 'Prata'}
                </strong>{' '}
                vai até <strong className="text-[#1C1B18]">{dataCurta(sucesso.until)}</strong>.
              </p>
              <Button
                className="mt-6 w-full h-11 text-base"
                onClick={() => {
                  // Acesso recém-ativado: atualiza o usuário para o plano e a
                  // data valerem no Hub sem precisar de novo login.
                  refreshUser().finally(() => navigate('/plataforma'))
                }}
              >
                Ir para o Hub
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div className="rounded-[20px] border border-[#E6E0D2] bg-white p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FDBE2D]/25">
                  <Gift className="h-5 w-5 text-[#1C1B18]" aria-hidden="true" />
                </span>
                <div>
                  <h1 className="font-serif text-2xl font-bold text-[#1C1B18]">Resgatar voucher</h1>
                  <p className="text-sm text-[#5F5A4F]">
                    Digite o código que você recebeu para ativar seu acesso.
                  </p>
                </div>
              </div>

              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (user) handleResgatar()
                  else goToAuth('register')
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="voucher-code" className="text-xs">
                    Código do voucher
                  </Label>
                  <Input
                    id="voucher-code"
                    name="voucher_code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="EX: BEMVINDO2024"
                    className="h-11 font-mono tracking-widest uppercase"
                    autoComplete="off"
                    maxLength={30}
                    required
                  />
                  {error && (
                    <p className="flex items-start gap-1 text-sm text-destructive" role="alert">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      {error}
                    </p>
                  )}
                </div>

                {user ? (
                  <Button type="submit" className="w-full h-11 text-base" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                        Ativando...
                      </>
                    ) : (
                      <>
                        <BadgeCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                        Ativar meu acesso
                      </>
                    )}
                  </Button>
                ) : (
                  <>
                    <Button type="submit" className="w-full h-11 text-base">
                      Criar conta e resgatar
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full h-11"
                      onClick={() => goToAuth('login')}
                    >
                      Já tenho conta — entrar
                    </Button>
                  </>
                )}
              </form>

              {user && (
                <p className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-[#5F5A4F]">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Resgatando como {user.name || user.email}
                  <Badge variant="outline" className="text-[10px]">
                    {user.email}
                  </Badge>
                </p>
              )}
            </div>
          )}

          <p className="mt-6 text-center text-xs text-[#5F5A4F]">
            Dúvidas? Fale com a gente em{' '}
            <a
              href="https://wa.me/5585999999999"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              nosso WhatsApp
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  )
}

export default ResgatarVoucher
