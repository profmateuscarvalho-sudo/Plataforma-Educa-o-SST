import { useState, useEffect, useMemo } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/use-auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SquareLogo } from '@/components/ui/Logos'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { Check, Sparkles, Award, Crown, Loader2 } from 'lucide-react'
import { LocationSelect } from '@/components/LocationSelect'
import { PasswordStrengthChecker } from '@/components/PasswordStrengthChecker'
import { useProfessionalTags } from '@/hooks/use-professional-tags'
import { useSubscriptionPlans } from '@/hooks/use-subscription-plans'
import { SubscriptionPlan } from '@/types'
import { calcularPrecosDePlano, formatBRL } from '@/lib/pricing'
import { Skeleton } from '@/components/ui/skeleton'
import { SubscriptionCheckoutModal } from '@/components/SubscriptionCheckoutModal'
import { RegisterErrorBoundary } from '@/components/RegisterErrorBoundary'
import { trackMeta } from '@/lib/meta-pixel'
import { useRegisterError } from '@/hooks/use-register-error'
import { BuyEditionSummary } from '@/components/magazine/BuyEditionSummary'
import { withUtms } from '@/lib/utm'

const REGISTER_DRAFT_KEY = 'educacaosst_register_draft'

interface RegisterDraftData {
  name?: string
  email?: string
  phone?: string
  city?: string
  state?: string
  selectedTags?: string[]
  selectedPlanTier?: 'free' | 'prata' | 'ouro'
}

function loadRegisterDraft(): RegisterDraftData {
  try {
    const raw = sessionStorage.getItem(REGISTER_DRAFT_KEY)
    if (raw) {
      return JSON.parse(raw) as RegisterDraftData
    }
  } catch (err) {
    console.warn('Erro ao carregar rascunho de cadastro:', err)
  }
  return {}
}

function saveRegisterDraft(data: RegisterDraftData) {
  try {
    sessionStorage.setItem(REGISTER_DRAFT_KEY, JSON.stringify(data))
  } catch (err) {
    console.warn('Erro ao salvar rascunho de cadastro:', err)
  }
}

function clearRegisterDraft() {
  try {
    sessionStorage.removeItem(REGISTER_DRAFT_KEY)
  } catch (err) {
    console.warn('Erro ao limpar rascunho de cadastro:', err)
  }
}

const formatPhone = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function RegisterFormContent() {
  const { signUp } = useAuth()
  const { buildRegisterErrorMessage } = useRegisterError()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const planId = searchParams.get('planId') || undefined
  // Compra avulsa de revista: ?buyEdition=<id> na URL transforma o cadastro em
  // um resumo fixo da compra (capa + "Revista Nº X — R$ …"), sem seletor de
  // planos; após criar a conta o checkout avulso daquela edição abre sozinho.
  const buyEditionId = searchParams.get('buyEdition')
  // Quando o cadastro vem com planId (usuário já escolheu o plano em /assinar,
  // /planos etc.), o plano NÃO pode ser trocado: a tela mostra só o resumo dele.
  const planoFixo = Boolean(planId)
  // Origem do usuário (ex.: /plataforma/revista/xyz): após concluir o cadastro,
  // devolve para a URL de onde veio — mesmo comportamento do Login.
  const redirectTo = searchParams.get('redirect') || undefined
  const { tags: availableTags } = useProfessionalTags()
  const {
    plans,
    loading: plansLoading,
    error: plansError,
    refetch: refetchPlans,
  } = useSubscriptionPlans()

  // Carrega rascunho salvo do sessionStorage (exceto senhas)
  const draft = useMemo(() => loadRegisterDraft(), [])

  const [selectedPlanTier, setSelectedPlanTier] = useState<'free' | 'prata' | 'ouro'>(
    draft.selectedPlanTier || 'free',
  )
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false)
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null)
  // Cupom guardado em /assinar?cupom=CÓDIGO (sessionStorage) — sobrevive ao
  // cadastro e já vem aplicado no checkout de assinatura que abre ao concluir.
  const [cupomSalvo, setCupomSalvo] = useState<string | null>(null)
  useEffect(() => {
    try {
      setCupomSalvo(sessionStorage.getItem('cupom_assinatura'))
    } catch {
      setCupomSalvo(null)
    }
  }, [])

  const [name, setName] = useState(draft.name || '')
  const [email, setEmail] = useState(draft.email || '')
  const [phone, setPhone] = useState(draft.phone || '')
  const [city, setCity] = useState(draft.city || '')
  const [state, setState] = useState(draft.state || '')
  const [selectedTags, setSelectedTags] = useState<string[]>(draft.selectedTags || [])
  const [pass, setPass] = useState('')
  const [passConfirm, setPassConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [passError, setPassError] = useState('')
  const [tagsError, setTagsError] = useState('')

  // Persiste dados não-sensíveis no sessionStorage à medida que o usuário preenche
  useEffect(() => {
    saveRegisterDraft({
      name,
      email,
      phone,
      city,
      state,
      selectedTags,
      selectedPlanTier,
    })
  }, [name, email, phone, city, state, selectedTags, selectedPlanTier])

  useEffect(() => {
    if (planId && plans.length > 0) {
      const match = plans.find((p) => p.id === planId)
      if (match) {
        const lower = match.name.toLowerCase()
        if (lower.includes('ouro')) setSelectedPlanTier('ouro')
        else if (lower.includes('prata')) setSelectedPlanTier('prata')
        else setSelectedPlanTier('free')
      }
    }
  }, [planId, plans])

  // Plano exato vindo da URL (resumo fixo no topo do formulário).
  const planoEscolhido: SubscriptionPlan | undefined = planId
    ? plans.find((p) => p.id === planId)
    : undefined
  const precosPlanoEscolhido = planoEscolhido ? calcularPrecosDePlano(planoEscolhido) : null
  const resumoPlano = planoEscolhido
    ? {
        nome: planoEscolhido.name,
        parcela: precosPlanoEscolhido ? formatBRL(precosPlanoEscolhido.installment) : '',
        pix: precosPlanoEscolhido
          ? Number.isInteger(precosPlanoEscolhido.yearlyPixTotal)
            ? `R$ ${precosPlanoEscolhido.yearlyPixTotal.toLocaleString('pt-BR')}`
            : formatBRL(precosPlanoEscolhido.yearlyPixTotal)
          : '',
        pago: (precosPlanoEscolhido?.baseMonthly ?? 0) > 0,
      }
    : null

  const toggleTag = (tag: string) => {
    setTagsError('')
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setPassError('')
    setTagsError('')

    if (selectedTags.length === 0) {
      setTagsError(t('auth.register.errorTags'))
      return
    }

    if (pass !== passConfirm) {
      setPassError(t('auth.register.errorPasswordMatch'))
      return
    }

    if (pass.length < 8) {
      setPassError(t('auth.register.errorPasswordLength'))
      return
    }

    if (!/[A-Z]/.test(pass)) {
      setPassError(t('auth.register.errorPasswordUpper'))
      return
    }

    if (!/[0-9]/.test(pass)) {
      setPassError(t('auth.register.errorPasswordNumber'))
      return
    }

    // Acha o ID do plano selecionado
    let chosenPlan: SubscriptionPlan | undefined
    if (selectedPlanTier === 'ouro') {
      chosenPlan = plans.find((p) => p.name.toLowerCase().includes('ouro') && p.price > 0)
    } else if (selectedPlanTier === 'prata') {
      chosenPlan = plans.find((p) => p.name.toLowerCase().includes('prata') && p.price > 0)
    } else {
      chosenPlan = plans.find((p) => p.name.toLowerCase().includes('free') || p.price === 0)
    }

    // ID final do plano gravado no cadastro: compra avulsa de revista cadastra
    // SEM plano (o objetivo da conta é a edição escolhida — o checkout avulso
    // abre em seguida); caso contrário, o plano efetivamente escolhido.
    const effectivePlanId = buyEditionId ? undefined : chosenPlan?.id

    setLoading(true)
    const { error } = await signUp(
      name,
      email,
      pass,
      phone,
      selectedTags,
      city,
      state,
      effectivePlanId,
    )
    setLoading(false)

    if (error) {
      console.error('[register] create failed with error:', error)
      toast({
        title: t('auth.register.errorTitle'),
        description: buildRegisterErrorMessage(error),
        variant: 'destructive',
      })
    } else {
      // Limpa dados temporários salvos agora que o cadastro foi concluído com sucesso
      clearRegisterDraft()

      // Meta Pixel: CompleteRegistration só quando o cadastro de fato concluiu
      trackMeta('CompleteRegistration', { content_name: 'Cadastro Plataforma' })

      toast({
        title: t('auth.register.successTitle'),
        description: t('auth.register.successDesc'),
      })

      // Compra avulsa de revista: conta criada → checkout avulso da edição abre
      // sozinho (nunca tela de planos). UTMs seguem na URL.
      if (buyEditionId) {
        const params = new URLSearchParams(window.location.search)
        params.delete('buyEdition')
        const qs = params.toString()
        navigate(`/plataforma/revista/${buyEditionId}?checkout=1${qs ? `&${qs}` : ''}`)
      } else if (planoFixo && planoEscolhido) {
        // Plano veio fixo na URL: checkout do plano exato escolhido (Free vai direto ao destino)
        if ((planoEscolhido.price || 0) > 0) {
          setCheckoutPlan(planoEscolhido)
          setCheckoutModalOpen(true)
        } else {
          // Free ou sem preço: consome o cupom guardado para não vazar para
          // um checkout futuro que não é dele.
          try {
            sessionStorage.removeItem('cupom_assinatura')
          } catch {
            // sessionStorage indisponível — segue sem cupom
          }
          navigate(redirectTo || '/plataforma')
        }
      } else if (selectedPlanTier !== 'free' && chosenPlan) {
        setCheckoutPlan(chosenPlan)
        setCheckoutModalOpen(true)
      } else if (effectivePlanId && selectedPlanTier !== 'free') {
        navigate(`/planos?planId=${effectivePlanId}&checkout=1`)
      } else {
        // Fluxo Free: acesso imediato ao Dashboard (ou de volta à origem);
        // cupom guardado de /assinar é consumido para não vazar adiante.
        try {
          sessionStorage.removeItem('cupom_assinatura')
        } catch {
          // sessionStorage indisponível — segue sem cupom
        }
        navigate(redirectTo || '/plataforma')
      }
    }
  }

  const handleCheckoutModalClose = (open: boolean) => {
    setCheckoutModalOpen(open)
    if (!open) {
      navigate(redirectTo || '/plataforma')
    }
  }

  const formatPrice = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)

  const prataPlan = plans.find((p) => p.name.toLowerCase().includes('prata') && p.price > 0)
  const ouroPlan = plans.find((p) => p.name.toLowerCase().includes('ouro') && p.price > 0)

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[#FAF8F3] flex items-center justify-center p-4 sm:p-6 lg:p-8">
      {/* Formulário em cartão branco centralizado, raio 28px */}
      <div className="w-full max-w-2xl bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_16px_36px_rgba(28,27,24,0.06)] p-6 sm:p-10">
        <div className="space-y-3 text-center flex flex-col items-center pb-6 border-b border-[#E4DED1]">
          <SquareLogo variant="yellow" className="w-14 h-14 mb-1" />
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1B18]">
              {t('auth.register.title')}
            </h1>
            <p className="text-sm text-[#5F5A4F] mt-1.5">{t('auth.register.subtitle')}</p>
          </div>
        </div>

        <div className="pt-6">
          <form onSubmit={handleRegister} className="space-y-5">
            {/* Escolha do Plano — ou resumo fixo quando o plano já veio na URL.
                Com ?buyEdition=<id> o resumo é da compra avulsa da edição. */}
            <div className="space-y-2">
              {buyEditionId ? (
                <>
                  <Label className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]">
                    Sua compra
                  </Label>
                  <BuyEditionSummary magazineId={buyEditionId} />
                </>
              ) : planoFixo ? (
                <>
                  <Label className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]">
                    Plano escolhido
                  </Label>
                  {resumoPlano ? (
                    <div className="p-4 rounded-2xl border-2 border-[#173F33] bg-[#FAF8F3] flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-sm text-[#173F33] flex items-center gap-1.5">
                          <Award className="w-4 h-4" />
                          {resumoPlano.nome}
                        </p>
                        {resumoPlano.pago ? (
                          <p className="text-xs text-[#5F5A4F] mt-1">
                            12x de {resumoPlano.parcela} ou {resumoPlano.pix} à vista no Pix
                          </p>
                        ) : (
                          <p className="text-xs text-[#5F5A4F] mt-1">Acesso essencial, sem custo</p>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#173F33] bg-[#173F33]/10 rounded-full px-2.5 py-1 shrink-0">
                        Fixo
                      </span>
                    </div>
                  ) : plansLoading ? (
                    <Skeleton className="h-[72px] w-full bg-[#E4DED1]/70 rounded-2xl" />
                  ) : (
                    <p className="text-xs text-[#5F5A4F]">
                      Plano indisponível.{' '}
                      <button
                        type="button"
                        onClick={() => refetchPlans()}
                        className="font-semibold text-[#1C1B18] underline underline-offset-2"
                      >
                        Tentar novamente
                      </button>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <Label className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]">
                    Escolha o seu plano de acesso
                  </Label>

                  {plansLoading && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="p-3.5 rounded-2xl border border-[#E4DED1] bg-white min-h-[92px] flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <Skeleton className="h-4 w-16 bg-[#E4DED1]/70" />
                          </div>
                          <Skeleton className="h-6 w-24 bg-[#E4DED1]/70" />
                          <Skeleton className="h-3 w-28 bg-[#E4DED1]/70 mt-1" />
                        </div>
                      ))}
                    </div>
                  )}

                  {!plansLoading && plansError && (
                    <div className="p-3 rounded-2xl border border-[#E4DED1] bg-[#FAF8F3] text-center space-y-2">
                      <p className="text-xs text-[#5F5A4F]">
                        Não foi possível carregar os planos. Tente novamente.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => refetchPlans()}
                        className="h-8 text-xs rounded-full border-[#1C1B18]"
                      >
                        Tentar novamente
                      </Button>
                    </div>
                  )}

                  {!plansLoading && !plansError && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedPlanTier('free')}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between relative',
                          selectedPlanTier === 'free'
                            ? 'border-[#1C1B18] ring-2 ring-[#FDBE2D] bg-[#FAF8F3]'
                            : 'border-[#E4DED1] bg-white hover:border-[#1C1B18]',
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-sm flex items-center gap-1.5 text-[#1C1B18]">
                            <Sparkles className="w-4 h-4 text-[#FDBE2D]" />
                            Free
                          </span>
                          {selectedPlanTier === 'free' && (
                            <span className="w-4 h-4 rounded-full bg-[#1C1B18] text-[#FAF8F3] flex items-center justify-center text-xs">
                              ✓
                            </span>
                          )}
                        </div>
                        <span className="text-lg font-extrabold text-[#1C1B18]">Grátis</span>
                        <span className="text-[11px] text-[#5F5A4F] mt-1">Acesso essencial</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedPlanTier('prata')}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between relative',
                          selectedPlanTier === 'prata'
                            ? 'border-[#173F33] ring-2 ring-[#173F33]/20 bg-[#FAF8F3]'
                            : 'border-[#E4DED1] bg-white hover:border-[#1C1B18]',
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-sm flex items-center gap-1.5 text-[#173F33]">
                            <Award className="w-4 h-4 text-[#173F33]" />
                            Prata
                          </span>
                          {selectedPlanTier === 'prata' && (
                            <span className="w-4 h-4 rounded-full bg-[#173F33] text-[#F4F1E8] flex items-center justify-center text-xs">
                              ✓
                            </span>
                          )}
                        </div>
                        <span className="text-lg font-extrabold text-[#173F33]">
                          {prataPlan ? formatPrice(prataPlan.price) : 'Consulte'}
                          {prataPlan && (
                            <span className="text-xs font-normal text-[#5F5A4F]">/mês</span>
                          )}
                        </span>
                        <span className="text-[11px] text-[#5F5A4F] mt-1">
                          Todos os cursos + ao vivo
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedPlanTier('ouro')}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between relative',
                          selectedPlanTier === 'ouro'
                            ? 'border-[#1C1B18] ring-2 ring-[#FDBE2D] bg-[#FAF8F3]'
                            : 'border-[#E4DED1] bg-white hover:border-[#1C1B18]',
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-sm flex items-center gap-1.5 text-[#1C1B18]">
                            <Crown className="w-4 h-4 text-[#FDBE2D]" />
                            Ouro
                          </span>
                          {selectedPlanTier === 'ouro' && (
                            <span className="w-4 h-4 rounded-full bg-[#1C1B18] text-[#FDBE2D] flex items-center justify-center text-xs">
                              ✓
                            </span>
                          )}
                        </div>
                        <span className="text-lg font-extrabold text-[#1C1B18]">
                          {ouroPlan ? formatPrice(ouroPlan.price) : 'Consulte'}
                          {ouroPlan && (
                            <span className="text-xs font-normal text-[#5F5A4F]">/mês</span>
                          )}
                        </span>
                        <span className="text-[11px] text-[#5F5A4F] mt-1">
                          Completo + Revista física
                        </span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="name"
                  className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]"
                >
                  {t('auth.register.fullName')}
                </Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="h-11 bg-[#FAF8F3] border-[#E4DED1] rounded-xl text-[#1C1B18] focus:border-[#1C1B18]"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="email"
                  className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]"
                >
                  {t('auth.register.email')}
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-11 bg-[#FAF8F3] border-[#E4DED1] rounded-xl text-[#1C1B18] focus:border-[#1C1B18]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="phone"
                  className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]"
                >
                  {t('auth.register.phone')}
                </Label>
                <Input
                  id="phone"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  placeholder={t('auth.register.phonePlaceholder')}
                  required
                  className="h-11 bg-[#FAF8F3] border-[#E4DED1] rounded-xl text-[#1C1B18] focus:border-[#1C1B18]"
                />
              </div>
              <div className="space-y-0">
                <LocationSelect
                  state={state}
                  city={city}
                  onStateChange={setState}
                  onCityChange={setCity}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]">
                {t('auth.register.professionalProfile')}
              </Label>
              <p className="text-xs text-[#7F7869]">{t('auth.register.selectOneOrMore')}</p>
              <div className="flex flex-wrap gap-2">
                {availableTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-all flex items-center gap-1.5',
                      selectedTags.includes(tag)
                        ? 'bg-[#1C1B18] text-[#FAF8F3] border-[#1C1B18]'
                        : 'bg-[#FAF8F3] text-[#1C1B18] border-[#E4DED1] hover:border-[#1C1B18]',
                    )}
                  >
                    {selectedTags.includes(tag) && <Check className="w-3.5 h-3.5 text-[#FDBE2D]" />}
                    {tag}
                  </button>
                ))}
              </div>
              {tagsError && <p className="text-xs font-medium text-[#B4472E] mt-1">{tagsError}</p>}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="password"
                  className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]"
                >
                  {t('auth.register.password')}
                </Label>
                <Input
                  id="password"
                  type="password"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                  required
                  className="h-11 bg-[#FAF8F3] border-[#E4DED1] rounded-xl text-[#1C1B18] focus:border-[#1C1B18]"
                />
                {pass && <PasswordStrengthChecker password={pass} />}
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="passwordConfirm"
                  className="text-xs font-bold uppercase tracking-wider text-[#1C1B18]"
                >
                  {t('auth.register.confirmPassword')}
                </Label>
                <Input
                  id="passwordConfirm"
                  type="password"
                  value={passConfirm}
                  onChange={(e) => setPassConfirm(e.target.value)}
                  required
                  className="h-11 bg-[#FAF8F3] border-[#E4DED1] rounded-xl text-[#1C1B18] focus:border-[#1C1B18]"
                />
                {passError && (
                  <p className="text-xs font-medium text-[#B4472E] mt-1">{passError}</p>
                )}
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-12 rounded-full text-base font-bold mt-2 bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none flex items-center justify-center gap-2"
              disabled={loading}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? t('auth.register.submitting') : t('auth.register.submit')}
            </Button>

            <div className="text-center pt-2 border-t border-[#E4DED1]">
              <p className="text-sm text-[#5F5A4F]">
                {t('auth.register.hasAccount')}{' '}
                <Link
                  to={
                    buyEditionId
                      ? withUtms(`/login?buyEdition=${buyEditionId}`, window.location.search)
                      : redirectTo
                        ? `/login?redirect=${encodeURIComponent(redirectTo)}`
                        : '/login'
                  }
                  className="text-[#1C1B18] font-bold hover:underline"
                >
                  {t('auth.register.login')}
                </Link>
              </p>
            </div>
          </form>
        </div>
      </div>

      <SubscriptionCheckoutModal
        isOpen={checkoutModalOpen}
        setIsOpen={handleCheckoutModalClose}
        plan={checkoutPlan}
        initialCouponCode={cupomSalvo}
      />
    </div>
  )
}

export default function Register() {
  return (
    <RegisterErrorBoundary>
      <RegisterFormContent />
    </RegisterErrorBoundary>
  )
}
