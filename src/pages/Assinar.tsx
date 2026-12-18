// Página de venda /assinar: só o plano Prata anual, levando direto ao checkout
// existente (SubscriptionCheckoutModal). Visitante sem login vai ao cadastro
// (ou login) com redirect de volta a /assinar; o checkout abre sozinho após login.
// Preços vêm do plano Prata no banco. UTMs são preservados nas rotas de login/cadastro.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useSubscriptionPlans } from '@/hooks/use-subscription-plans'
import { SubscriptionCheckoutModal } from '@/components/SubscriptionCheckoutModal'
import pb from '@/lib/pocketbase/client'
import { trackMeta } from '@/lib/meta-pixel'
import { calcularPrecosDePlano, formatBRL } from '@/lib/pricing'
import type { Magazine, SubscriptionPlan } from '@/types'
import logoE from '@/assets/logo-e-13cee.png'
import {
  AssinarBeneficios,
  AssinarFaq,
  AssinarPriceBlock,
  AssinarQuemFaz,
  AssinarStickyCta,
} from '@/components/assinar/AssinarSections'

// Anton só tem peso 400: peso nativo, sem síntese de negrito (letras grudadas)
// e com letter-spacing levemente positivo.
const ANTON = {
  fontFamily: "'Anton', Impact, sans-serif",
  fontWeight: 400,
  fontSynthesis: 'none',
  letterSpacing: '0.015em',
} as const
const NOME_PRODUTO = 'Educação SST+ Prata Anual'

/** "R$ 149" quando inteiro; senão formato em reais com centavos. */
function formatPixAVista(valor: number): string {
  return Number.isInteger(valor) ? `R$ ${valor.toLocaleString('pt-BR')}` : formatBRL(valor)
}

export default function Assinar() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const { plans, loading } = useSubscriptionPlans()
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [capa, setCapa] = useState<Magazine | null>(null)
  const viewContentEnviado = useRef(false)

  const prata: SubscriptionPlan | undefined = useMemo(
    () => plans.find((p) => p.name.toLowerCase().includes('prata') && p.price > 0),
    [plans],
  )
  const precos = prata ? calcularPrecosDePlano(prata) : null

  // Só os parâmetros utm_* seguem para login/cadastro e volta ao checkout.
  const utm = useMemo(() => {
    const out = new URLSearchParams()
    searchParams.forEach((valor, chave) => {
      if (chave.startsWith('utm_')) out.set(chave, valor)
    })
    return out.toString()
  }, [searchParams])

  // Capa real da edição mais recente (mesma fonte de capas do site).
  useEffect(() => {
    let ativo = true
    pb.collection('magazines')
      .getList<Magazine>(1, 1, { sort: '-created' })
      .then((res) => {
        if (ativo) setCapa(res.items[0] ?? null)
      })
      .catch(() => {
        // sem capa: a página segue sem a imagem
      })
    return () => {
      ativo = false
    }
  }, [])

  // Meta Pixel: ViewContent ao abrir a página, uma vez, com o preço no cartão do Prata.
  useEffect(() => {
    if (!prata || viewContentEnviado.current) return
    viewContentEnviado.current = true
    trackMeta('ViewContent', {
      content_name: NOME_PRODUTO,
      value: calcularPrecosDePlano(prata).yearlyCardTotal,
      currency: 'BRL',
    })
  }, [prata])

  // Volta do login/cadastro com ?checkout=1: abre o checkout do Prata direto.
  useEffect(() => {
    if (user && prata && searchParams.get('checkout') === '1') {
      setCheckoutOpen(true)
    }
  }, [user, prata, searchParams])

  const handleCheckoutOpenChange = (aberto: boolean) => {
    setCheckoutOpen(aberto)
    if (!aberto && searchParams.get('checkout')) {
      const proximo = new URLSearchParams(searchParams)
      proximo.delete('checkout')
      setSearchParams(proximo, { replace: true })
    }
  }

  const handleAssinar = () => {
    if (!prata) return
    if (user) {
      setCheckoutOpen(true)
      return
    }
    // Cadastro: ao concluir com plano pago, o checkout do Prata abre direto.
    const destino = `/assinar${utm ? `?${utm}` : ''}`
    const params = new URLSearchParams(utm)
    params.set('planId', prata.id)
    params.set('redirect', destino)
    navigate(`/register?${params.toString()}`)
  }

  const handleLogin = () => {
    const destino = `/assinar?checkout=1${utm ? `&${utm}` : ''}`
    const params = new URLSearchParams()
    params.set('redirect', destino)
    navigate(`/login?${params.toString()}`)
  }

  const semPreco = !prata || !precos
  const parcela = precos ? formatBRL(precos.installment) : ''
  const pixAVista = precos ? formatPixAVista(precos.yearlyPixTotal) : ''
  const capaUrl = capa?.thumbnail ? pb.files.getUrl(capa, capa.thumbnail) : undefined

  return (
    <div className="min-h-dvh bg-[#FAF8F3] pb-24 md:pb-0">
      {/* 1. HERO */}
      <section
        aria-labelledby="assinar-titulo"
        className="bg-[#0E1A33] px-6 py-12 text-white md:py-20"
      >
        <div className="mx-auto grid max-w-[1100px] items-center gap-10 md:grid-cols-2">
          <div>
            <div className="flex items-center gap-3">
              <img src={logoE} alt="" width={48} height={48} className="h-12 w-12 object-contain" />
              <span className="text-lg tracking-wide" style={ANTON}>
                EDUCAÇÃO SST+
              </span>
            </div>
            <h1
              id="assinar-titulo"
              className="mt-6 text-4xl uppercase leading-[1.02] md:text-6xl"
              style={ANTON}
            >
              A revista que todo profissional de segurança deveria ter
            </h1>
            <p className="mt-5 text-base leading-relaxed text-white/85 md:text-lg">
              A Revista Educação SST, cursos, aulas ao vivo e simulados num só lugar. Feito para
              quem está no campo.
            </p>
            <p className="mt-5 text-sm font-semibold text-[#F7B52C]">
              36 edições • 3 anos • 2.000 leitores por mês
            </p>
          </div>

          <div className="flex flex-col items-center gap-8">
            {capaUrl ? (
              <img
                src={capaUrl}
                alt={capa ? `Capa da edição ${capa.title}` : 'Capa da edição mais recente'}
                width={250}
                height={334}
                className="h-auto w-[180px] rounded-[6px] object-cover shadow-[0_30px_60px_rgba(0,0,0,0.45)] sm:w-[250px] [transform:rotate(-3deg)]"
              />
            ) : null}
            <div className="w-full max-w-[420px]">
              {loading && !prata ? (
                <p className="text-center text-white/85" role="status">
                  Carregando preço…
                </p>
              ) : semPreco ? (
                <p className="text-center text-white/85" role="status">
                  Plano indisponível no momento.
                </p>
              ) : (
                <AssinarPriceBlock
                  variant="escuro"
                  parcela={parcela}
                  pixAVista={pixAVista}
                  onAssinar={handleAssinar}
                  disabled={semPreco}
                />
              )}
              {!user && (
                <p className="mt-4 text-center text-sm text-white/75">
                  Já tem conta?{' '}
                  <button
                    type="button"
                    onClick={handleLogin}
                    className="font-semibold text-white underline underline-offset-4 hover:text-[#F7B52C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7B52C]"
                  >
                    Entrar
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. O QUE VOCÊ RECEBE */}
      <AssinarBeneficios />

      {/* 3. QUEM FAZ */}
      <AssinarQuemFaz />

      {/* 4. PERGUNTAS FREQUENTES */}
      <AssinarFaq />

      {/* 5. PREÇO E BOTÃO NO FINAL */}
      <section aria-label="Assinar" className="bg-white px-6 py-14">
        <div className="mx-auto max-w-[480px]">
          {!semPreco && (
            <AssinarPriceBlock
              id="assinar-preco-final"
              parcela={parcela}
              pixAVista={pixAVista}
              onAssinar={handleAssinar}
              disabled={semPreco}
            />
          )}
          <p className="mt-6 text-center text-sm text-[#0E1A33]/70">
            Dúvidas? Veja as perguntas frequentes acima ou{' '}
            <Link
              to="/revistas"
              className="font-semibold text-[#0E1A33] underline underline-offset-4"
            >
              conheça as edições
            </Link>
            .
          </p>
        </div>
      </section>

      <AssinarStickyCta onAssinar={handleAssinar} disabled={semPreco} />

      <SubscriptionCheckoutModal
        isOpen={checkoutOpen}
        setIsOpen={handleCheckoutOpenChange}
        plan={prata ?? null}
      />
    </div>
  )
}
