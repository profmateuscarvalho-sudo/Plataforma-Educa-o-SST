import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  CreditCard,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  QrCode,
  Zap,
  Copy,
  Clock,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { AvailableSlot } from '@/types'
import { formatBRL, priceForEdition, fetchMagazinePricing } from '@/lib/magazine-pricing'
import { formatCpf, sanitizeCpf, validateCpf } from '@/lib/cpf'
import { tokenizeCardDetailed } from '@/lib/ipag'
import { detectCardBrand } from '@/lib/card-brand'
import { trackMeta } from '@/lib/meta-pixel'
import { extractMagazineIssueNumber } from '@/lib/magazine-utils'
import { CupomField } from '@/components/CupomField'
import { validarCupom, aplicarCupomNoTotal, type CupomValido } from '@/lib/cupom-checkout'
import type { Magazine } from '@/types'

interface CheckoutModalProps {
  open?: boolean
  isOpen?: boolean
  setOpen?: (v: boolean) => void
  setIsOpen?: (v: boolean) => void
  onOpenChange?: (v: boolean) => void
  onClose?: () => void
  title?: string
  itemTitle?: string
  course?: any
  item?: any
  price?: number
  itemPrice?: number
  courseId?: string
  mentorshipId?: string
  magazineId?: string
  selectedSlots?: AvailableSlot[]
  slotPrice?: number
  /** MODO RESERVA (mentoria, Parte 2B): não usa /create-payment. No
      submit, chama POST /backend/v1/mentorias/reservar com {mentorship_id,
      date, time} — preço e slot resolvidos no servidor. */
  reservaMentoria?: {
    mentorshipId: string
    date: string // "AAAA-MM-DD" (fuso de Brasília)
    time: string // "HH:MM"
    /** Preço cheio devolvido pelo servidor na rota pública de horários. */
    price: number
    /** Preço com desconto de assinante (price_subscriber), quando aplicável. */
    priceSubscriber?: number
    /** 409 da rota: horário tomado por outro usuário — o pai avisa e recarrega. */
    onConflict?: () => void
  }
  /** Chamado quando o pagamento é confirmado (Pix 'paid' ou cartão aprovado)
      — o pai revalida o acesso (ex.: usePurchasedMagazines) sem recarregar. */
  onPaid?: () => void
  /** Cupom vindo da URL (?cupom=) — validado e aplicado sozinho ao abrir. */
  initialCouponCode?: string | null
}

type PayStep = 'idle' | 'tokenizing' | 'paying'

export function CheckoutModal({
  open,
  isOpen,
  setOpen,
  setIsOpen,
  onOpenChange,
  onClose,
  title,
  itemTitle,
  course,
  item,
  price,
  itemPrice,
  courseId,
  mentorshipId,
  magazineId,
  selectedSlots,
  slotPrice,
  reservaMentoria,
  onPaid,
  initialCouponCode,
}: CheckoutModalProps) {
  const isModalOpen = open !== undefined ? open : isOpen || false
  const handleOpen = setIsOpen || setOpen

  const handleOpenChange = (val: boolean) => {
    if (handleOpen) handleOpen(val)
    if (onOpenChange) onOpenChange(val)
    if (!val && onClose) onClose()
  }

  const displayTitle = title || itemTitle || course?.title || item?.title || 'Item selecionado'
  const slots = selectedSlots || []
  const slotCount = slots.length
  const hasMentorship = !!mentorshipId && slotCount > 0
  const isMagazine = !!magazineId
  // Modo reserva: fluxo inteiramente pela rota /backend/v1/mentorias/reservar —
  // NUNCA passa por /create-payment nem usa o tipo antigo 'mentorship'.
  const isReserva = !!reservaMentoria
  const productType: 'course' | 'mentorship' | 'magazine' = isMagazine
    ? 'magazine'
    : hasMentorship
      ? 'mentorship'
      : 'course'
  const baseDisplayPrice = price ?? itemPrice ?? course?.price ?? item?.price ?? 0
  // Revista: preço exibido vem do servidor (/backend/v1/magazine-pricing);
  // o cobrado é recalculado no servidor. Sem desconto de Pix (só planos).
  const [magazinePrice, setMagazinePrice] = useState<number | null>(null)
  useEffect(() => {
    if (!isMagazine) return
    let alive = true
    fetchMagazinePricing()
      .then((p) => alive && setMagazinePrice(priceForEdition(p, magazineId as string)))
      .catch(() => alive && setMagazinePrice(baseDisplayPrice))
    return () => {
      alive = false
    }
  }, [isMagazine, magazineId, baseDisplayPrice])
  const displayPrice = isMagazine ? (magazinePrice ?? baseDisplayPrice) : baseDisplayPrice
  // Título da edição (para o número real no Pixel: "Revista Nº X").
  const [magazineTitle, setMagazineTitle] = useState('')
  useEffect(() => {
    if (!isMagazine || !magazineId) return
    let alive = true
    pb.collection('magazines')
      .getOne<Magazine>(magazineId)
      .then((m) => alive && setMagazineTitle(m.title || ''))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [isMagazine, magazineId])
  const magazineContentName = useMemo(() => {
    const issue = extractMagazineIssueNumber(magazineTitle, '')
    return issue ? `Revista Nº ${issue}` : 'Revista Educação SST'
  }, [magazineTitle])
  // InitiateCheckout — UMA vez por abertura do checkout avulso da revista.
  const initiateFiredRef = useRef(false)
  useEffect(() => {
    if (!isModalOpen) initiateFiredRef.current = false
  }, [isModalOpen])
  useEffect(() => {
    if (!isModalOpen || !isMagazine || initiateFiredRef.current) return
    if (magazinePrice === null || !magazineTitle) return
    initiateFiredRef.current = true
    trackMeta('InitiateCheckout', {
      content_name: magazineContentName,
      content_type: 'product',
      value: displayPrice,
      currency: 'BRL',
    })
  }, [isModalOpen, isMagazine, magazinePrice, magazineTitle, magazineContentName, displayPrice])
  // Reserva: o preço exibido é o devolvido pelo servidor na rota de horários
  // (price ou price_subscriber conforme o nível do usuário logado) — o cliente
  // NUNCA recalcula o desconto de 30%; o cobrado é recalculado no servidor.
  const displayPriceReserva = reservaMentoria
    ? (reservaMentoria.priceSubscriber ?? reservaMentoria.price)
    : 0
  const subtotal = hasMentorship ? (slotPrice || 0) * slotCount : displayPrice
  const discount = !isMagazine && hasMentorship && slotCount >= 2 ? subtotal * 0.2 : 0
  const finalPrice = isReserva ? displayPriceReserva : subtotal - discount

  // CUPOM (PASSO 4B): valida via GET /backend/v1/cupom/validar com o
  // product_type do caso (magazine/course/mentorship) e envia coupon_code na
  // cobrança — o front NUNCA calcula o valor definitivo (piso R$ 5 é do
  // servidor). Na mentoria o desconto incide sobre o total JÁ com o desconto
  // de assinante/20% (finalPrice abaixo é a base do resumo).
  const [cupom, setCupom] = useState<CupomValido | null>(null)
  const [cupomAutoAplicado, setCupomAutoAplicado] = useState(false)
  // Total que a rota de validação cobraria — só para EXIBIÇÃO do resumo.
  const totalComCupom = cupom ? aplicarCupomNoTotal(finalPrice, cupom) : finalPrice
  // ?cupom=CÓDIGO na URL: aplica o cupom sozinho ao abrir (uma vez por abertura;
  // código inválido simplesmente não aplica — o usuário pode digitar outro).
  useEffect(() => {
    if (!isModalOpen || cupom || cupomAutoAplicado || !initialCouponCode) return
    setCupomAutoAplicado(true)
    validarCupom(initialCouponCode.trim().toUpperCase(), productType)
      .then((res) => setCupom(res))
      .catch(() => {
        // código inválido: simplesmente não aplica — o usuário pode digitar outro
      })
  }, [isModalOpen, cupom, cupomAutoAplicado, initialCouponCode, productType])

  const [payMethod, setPayMethod] = useState<'pix' | 'card'>('pix')
  const [step, setStep] = useState<PayStep>('idle')
  const [isSuccess, setIsSuccess] = useState(false)
  const [pixData, setPixData] = useState<{
    qrcode: string
    qrcode64?: string
    link?: string
  } | null>(null)
  const [activePaymentId, setActivePaymentId] = useState<string | null>(null)
  const [cpfValue, setCpfValue] = useState('')
  const [cpfError, setCpfError] = useState<string | null>(null)
  // Recusa do cartão (aviso visível dentro do modal, com o botão Pix):
  // { mensagem traduzida, origem: 'fraude' | 'limite' | 'dados' | 'outro' }
  const [cardRefusal, setCardRefusal] = useState<{ msg: string; origem: string } | null>(null)
  const { toast } = useToast()

  // Sanitização (padrão dos hooks): o iPag ecoa valores enviados (CVV entre
  // crases, números longos). Nunca exibir/logar o valor bruto.
  function sanitizeIpagText(txt: unknown): string {
    const raw = txt instanceof Error ? String((txt as Error).message || txt) : String(txt || '')
    return raw
      .replace(/[`'"]\s*\d{3,4}\s*[`'"]/g, '****')
      .replace(/\b\d{3,4}\b/g, '****')
      .replace(/\d{12,}/g, (m) => '****' + m.slice(-4))
      .replace(/\s+/g, ' ')
      .trim()
  }

  // Traduz a recusa do iPag para uma mensagem clara em português. Prioridade:
  // o texto sanitizado devolvido pelo servidor (que já vem tratado), com
  // detecção de código de antifraude (F1) e de erro de dados do cartão.
  function traduzirRecusa(err: any): { msg: string; origem: string } {
    const status = err?.status ?? err?.response?.status ?? err?.data?.code
    const serv = sanitizeIpagText(err?.message || err?.data?.message || '')

    // Dados inválidos do cartão (tokenização ou cobrança): CVV/validade.
    const servLower = serv.toLowerCase()
    if (/cvv|cvc|código de seguran/.test(servLower)) {
      return {
        msg: 'CVV inválido. Verifique o código de segurança impresso no cartão.',
        origem: 'dados',
      }
    }
    if (/expir|validade|expiry|invalid month|invalid year/.test(servLower)) {
      return {
        msg: 'Validade do cartão inválida ou expirada. Verifique a data impressa no cartão.',
        origem: 'dados',
      }
    }
    if (/n[úu]mero (do cart[ãa]o|of card)|invalid card number|card number/.test(servLower)) {
      return {
        msg: 'Número do cartão inválido. Confira os dígitos e tente novamente.',
        origem: 'dados',
      }
    }
    if (/holder|titular/.test(servLower)) {
      return {
        msg: 'Nome do titular inválido. Preencha exatamente como está impresso no cartão.',
        origem: 'dados',
      }
    }
    // Antifraude do iPag: código F1 (ou menção a antifraude/análise de segurança).
    if (
      /F1/i.test(err?.message || '') ||
      /antifraude|anti-fraude|antifraud|an[áa]lise de seguran/.test(servLower)
    ) {
      return {
        msg: 'Seu pagamento não foi aprovado na análise de segurança do cartão. Pague no Pix à vista — a liberação é imediata.',
        origem: 'fraude',
      }
    }
    // Recusa do servidor (429): limite de tentativas — só Pix por 30 min.
    if (status === 429 || /limite de tentativas/i.test(serv)) {
      return {
        msg:
          (serv || 'Limite de tentativas de cartão atingido. ') +
          (!serv || /pix/i.test(serv) ? '' : ' Pague no Pix à vista — a liberação é imediata.'),
        origem: 'limite',
      }
    }
    // Saldo/limite do banco emissor.
    if (/saldo|limite|insufficient|not authorized|n[ãa]o autorizad|denied|refus/.test(servLower)) {
      return {
        msg: 'Pagamento não autorizado pelo banco. Verifique o limite ou use outro meio.',
        origem: 'limite',
      }
    }
    // Fallback: mensagem do servidor (402) ou genérica.
    return {
      msg: serv || 'Pagamento não autorizado pelo banco. Verifique o limite ou use outro meio.',
      origem: 'outro',
    }
  }
  const { user, refreshUser } = useAuth()

  useEffect(() => {
    if (isModalOpen) {
      setIsSuccess(false)
      setStep('idle')
      setPayMethod('pix')
      setPixData(null)
      setActivePaymentId(null)
      setCpfValue('')
      setCpfError(null)
      setCardRefusal(null)
      setCupom(null)
      setCupomAutoAplicado(false)
    }
  }, [isModalOpen])

  // Polling Pix a cada 3s enquanto o QR Code está aberto — igual ao checkout de assinatura
  useEffect(() => {
    if (!isModalOpen || !pixData || !activePaymentId || isSuccess) return

    let isSubscribed = true

    const interval = setInterval(async () => {
      try {
        const paymentRecord = await pb.collection('payments').getOne(activePaymentId)
        if (!isSubscribed) return
        if (paymentRecord.status === 'paid') {
          clearInterval(interval)
          // Purchase no navegador (Meta Pixel) — deduplicado com a CAPI do
          // webhook pelo mesmo event_id = id do pedido.
          if (isMagazine) {
            const paidValue =
              Number((paymentRecord as Record<string, unknown>).amount) || displayPrice
            trackMeta(
              'Purchase',
              {
                content_name: magazineContentName,
                content_type: 'product',
                value: paidValue,
                currency: 'BRL',
              },
              activePaymentId,
            )
          }
          await refreshUser()
          onPaid?.()
          setIsSuccess(true)
          toast({
            title: 'Pagamento Pix confirmado!',
            description: isMagazine
              ? 'Sua edição da revista foi liberada. Boa leitura!'
              : isReserva || mentorshipId
                ? 'Sua mentoria foi confirmada! Você receberá um e-mail com o link de agendamento.'
                : 'Seu curso foi liberado. Bom estudo!',
          })
        }
      } catch {
        // Ignora erros transitórios no polling
      }
    }, 3000)

    return () => {
      isSubscribed = false
      clearInterval(interval)
    }
  }, [
    isModalOpen,
    pixData,
    activePaymentId,
    isSuccess,
    refreshUser,
    isMagazine,
    onPaid,
    mentorshipId,
    toast,
    isReserva,
    reservaMentoria,
  ])

  const handleCpfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatCpf(e.target.value)
    setCpfValue(formatted)
    if (cpfError) {
      const result = validateCpf(formatted)
      if (result.valid) setCpfError(null)
    }
  }

  const handleCpfBlur = () => {
    if (!cpfValue.trim()) {
      setCpfError('CPF é obrigatório.')
      return
    }
    const result = validateCpf(cpfValue)
    if (!result.valid) {
      setCpfError(result.error || 'CPF inválido.')
    } else {
      setCpfError(null)
    }
  }

  const buildPayload = (rawCpf: string) => {
    const cleanCpf = sanitizeCpf(rawCpf)
    const payload: Record<string, any> = {
      // amount é recalculado no servidor (curso/mentoria do cadastro; revista via
      // magazine_lib — o valor do navegador nunca é usado como preço cobrado)
      amount: finalPrice,
      type: payMethod,
      product_type: productType,
      customer: {
        name: user?.name || user?.email || '',
        cpf_cnpj: cleanCpf,
        email: user?.email,
        phone: user?.phone || '',
      },
    }
    if (isMagazine && magazineId) {
      // Revista avulsa: sem desconto — o servidor cobra o preço cheio
      payload.magazine_id = magazineId
    } else if (productType === 'course' && courseId) {
      payload.course_id = courseId
    } else if (productType === 'mentorship' && mentorshipId) {
      payload.mentorship_id = mentorshipId
      if (hasMentorship) payload.selected_slots = slots
    }
    if (cupom) payload.coupon_code = cupom.code
    return payload
  }

  // MODO RESERVA (Parte 2B): payload exclusivo da rota /mentorias/reservar —
  // {mentorship_id, date, time}; o slot e o preço são resolvidos no servidor.
  const buildPayloadReserva = (rawCpf: string) => {
    const cleanCpf = sanitizeCpf(rawCpf)
    return {
      mentorship_id: reservaMentoria!.mentorshipId,
      date: reservaMentoria!.date,
      time: reservaMentoria!.time,
      type: payMethod,
      ...(cupom ? { coupon_code: cupom.code } : {}),
      customer: {
        name: user?.name || user?.email || '',
        cpf_cnpj: cleanCpf,
        email: user?.email,
        phone: user?.phone || '',
      },
    }
  }

  const handlePixPay = async (rawCpf: string) => {
    const payload = isReserva ? buildPayloadReserva(rawCpf) : buildPayload(rawCpf)
    setStep('paying')
    try {
      const response = await pb.send(
        isReserva ? '/backend/v1/mentorias/reservar' : '/backend/v1/create-payment',
        {
          method: 'POST',
          body: JSON.stringify(payload),
          headers: { 'Content-Type': 'application/json' },
        },
      )
      if (response && response.pix && (response.payment_id || response.booking_id)) {
        // Reserva: o QR fica ativo enquanto o booking de 30 min existir — o polling
        // abaixo usa o id devolvido (payment_id, ou booking_id no modo reserva).
        setActivePaymentId(response.payment_id || response.booking_id)
        setPixData(response.pix)
        toast({
          title: 'QR Code gerado!',
          description: 'Escaneie para pagar com Pix.',
        })
      } else {
        throw new Error('Falha ao gerar QR Code Pix.')
      }
    } catch (err: any) {
      toast({
        title: 'Erro do servidor',
        description:
          err?.message || 'Erro do servidor ao gerar o QR Code Pix. Tente novamente em instantes.',
        variant: 'destructive',
      })
    } finally {
      setStep('idle')
    }
  }

  const handleCardPay = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const holder = String(formData.get('card_name') || '')
    const cardNumber = String(formData.get('card_number') || '').replace(/\D/g, '')
    const expiry = String(formData.get('expiry') || '')
    const cvv = String(formData.get('cvv') || '')
    const [expiryMonth, expiryYear] = expiry.split('/')
    const rawCpf = cpfValue || String(formData.get('cpf_cnpj') || '')

    const cpfValidation = validateCpf(rawCpf)
    if (!cpfValidation.valid) {
      const errorMessage =
        cpfValidation.error || 'CPF inválido. Verifique os números e tente novamente.'
      setCpfError(errorMessage)
      toast({ title: 'CPF inválido', description: errorMessage, variant: 'destructive' })
      return
    }
    setCpfError(null)

    // Tokenização 100% server-side via /backend/v1/ipag/tokenize-card.
    // Os dados brutos do cartão vão apenas ao endpoint de tokenização e não
    // são gravados em banco nem em log — apenas os 4 últimos dígitos voltam.
    setStep('tokenizing')
    let token = ''
    try {
      const result = await tokenizeCardDetailed({
        holder,
        number: cardNumber,
        expiryMonth: expiryMonth || '',
        expiryYear: expiryYear || '',
        cvv,
      })
      token = result.token
      if (!token) {
        throw new Error('Não foi possível validar o cartão. Verifique os dados e tente novamente.')
      }
    } catch (tokErr: any) {
      // Sanitização: o iPag ecoa valores enviados (CVV entre crases) — nunca
      // exibir/logar o valor bruto.
      console.error('[checkout] falha de tokenização', {
        brand: detectCardBrand(cardNumber),
        last4: cardNumber.slice(-4),
        message: sanitizeIpagText(tokErr?.message || String(tokErr)),
      })
      setStep('idle')
      const r = traduzirRecusa(tokErr)
      setCardRefusal(r)
      toast({ title: 'Erro ao validar cartão', description: r.msg, variant: 'destructive' })
      return
    }

    const payload: Record<string, any> = isReserva
      ? buildPayloadReserva(rawCpf)
      : buildPayload(rawCpf)
    payload.card = {
      token,
      method: detectCardBrand(cardNumber),
      installments: 1,
    }

    setStep('paying')
    try {
      const response = await pb.send(
        isReserva ? '/backend/v1/mentorias/reservar' : '/backend/v1/ipag/pay',
        {
          method: 'POST',
          body: JSON.stringify(payload),
          headers: { 'Content-Type': 'application/json' },
        },
      )
      if (response && (response.status === 'approved' || response.status === 'paid')) {
        // Purchase no navegador (Meta Pixel) — event_id = id do pedido (igual
        // ao que o webhook envia na CAPI, para deduplicar na Meta).
        if (isMagazine && response.payment_id) {
          trackMeta(
            'Purchase',
            {
              content_name: magazineContentName,
              content_type: 'product',
              value: finalPrice,
              currency: 'BRL',
            },
            String(response.payment_id),
          )
        }
        if (isReserva) onPaid?.()
        else await refreshUser()
        setIsSuccess(true)
        setCardRefusal(null)
        toast({ title: 'Pagamento processado com sucesso!' })
      } else {
        // Pagamento recusado pelo gateway/banco emissor
        const r = traduzirRecusa(response)
        setCardRefusal(r)
        toast({ title: 'Pagamento recusado', description: r.msg, variant: 'destructive' })
      }
    } catch (err: any) {
      // 409 na rota de reserva: o horário foi tomado por outro usuário.
      if (isReserva && (err?.status === 409 || err?.response?.status === 409)) {
        handleOpenChange(false)
        reservaMentoria?.onConflict?.()
        return
      }
      const refusalStatus = err?.status ?? err?.response?.status ?? err?.data?.code
      // Tradução + sanitização (o iPag ecoa CVV entre crases — nunca exibir).
      console.error('[checkout] recusa do iPag', {
        status: refusalStatus,
        message: sanitizeIpagText(err?.message || err?.data?.message || ''),
      })
      const r = traduzirRecusa(err)
      if (refusalStatus === 402 || refusalStatus === 429) {
        setCardRefusal(r)
        toast({ title: 'Pagamento recusado', description: r.msg, variant: 'destructive' })
      } else {
        setCardRefusal(r)
        toast({ title: 'Erro do servidor', description: r.msg, variant: 'destructive' })
      }
    } finally {
      setStep('idle')
    }
  }

  const handleCopyPix = () => {
    if (pixData?.qrcode) {
      navigator.clipboard.writeText(pixData.qrcode)
      toast({ title: 'Código Pix copiado!' })
    }
  }

  // Um único form: despacha para Pix ou Cartão conforme a aba ativa
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (payMethod === 'pix') {
      e.preventDefault()
      const rawCpf = cpfValue || String(new FormData(e.currentTarget).get('cpf_cnpj') || '')
      const cpfValidation = validateCpf(rawCpf)
      if (!cpfValidation.valid) {
        const errorMessage =
          cpfValidation.error || 'CPF inválido. Verifique os números e tente novamente.'
        setCpfError(errorMessage)
        toast({ title: 'CPF inválido', description: errorMessage, variant: 'destructive' })
        return
      }
      setCpfError(null)
      handlePixPay(rawCpf)
    } else {
      handleCardPay(e)
    }
  }

  const formatCurrency = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)

  return (
    <Dialog open={isModalOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        {isSuccess ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-4 animate-fade-in">
            <CheckCircle2 className="w-16 h-16 text-emerald-500" />
            <DialogTitle className="text-2xl">
              {isReserva ? 'Reserva Aprovada!' : 'Compra Aprovada!'}
            </DialogTitle>
            <p className="text-muted-foreground">
              {isMagazine
                ? 'Sua edição da revista foi liberada. Boa leitura!'
                : isReserva || mentorshipId
                  ? 'Sua mentoria foi confirmada! Você receberá um e-mail com o link de agendamento em instantes.'
                  : 'Sua compra foi concluída com sucesso e o curso já está liberado.'}
            </p>
          </div>
        ) : pixData ? (
          <>
            <DialogHeader>
              <DialogTitle>Pagamento via Pix</DialogTitle>
              <DialogDescription>
                {displayTitle} · {formatCurrency(finalPrice)}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center space-y-3 py-2">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                {pixData.qrcode64 ? (
                  <img
                    src={`data:image/png;base64,${pixData.qrcode64}`}
                    alt="QR Code Pix"
                    className="w-44 h-44"
                  />
                ) : (
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=176x176&data=${encodeURIComponent(pixData.qrcode)}`}
                    alt="QR Code Pix"
                    className="w-44 h-44"
                  />
                )}
              </div>
              <p className="text-sm text-muted-foreground text-center px-4">
                Escaneie o QR Code com seu app de banco para pagar
              </p>
              <Button variant="outline" onClick={handleCopyPix} className="w-full">
                <Copy className="w-4 h-4 mr-2" />
                Copiar código Pix
              </Button>
              <p className="text-xs text-slate-400 text-center flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                Aguardando confirmação do pagamento...
              </p>
              <Button
                variant="ghost"
                onClick={() => handleOpenChange(false)}
                className="w-full text-sm"
              >
                Fechar
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{isReserva ? 'Reservar horário' : 'Finalizar Compra'}</DialogTitle>
              <DialogDescription>
                {isReserva ? (
                  <>
                    Reservando:{' '}
                    <span className="font-semibold text-foreground">{displayTitle}</span> ·{' '}
                    <span className="font-semibold text-foreground">
                      {reservaMentoria?.date
                        ? `${reservaMentoria.date.split('-')[2]}/${reservaMentoria.date.split('-')[1]}/${reservaMentoria.date.split('-')[0]}`
                        : ''}{' '}
                      às {reservaMentoria?.time || ''}
                    </span>
                  </>
                ) : (
                  <>
                    Você está adquirindo:{' '}
                    <span className="font-semibold text-foreground">{displayTitle}</span>
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            {isReserva && (
              <p
                className="flex items-start gap-2 text-xs font-semibold text-[#173F33] bg-[#FDBE2D]/15 border border-[#FDBE2D]/40 rounded-lg px-3 py-2"
                role="status"
              >
                <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                Horário reservado por 30 minutos até a confirmação do pagamento
              </p>
            )}
            <div className="py-4">
              <div className="mb-4">
                <CupomField
                  productType={productType}
                  cupom={cupom}
                  onAplicar={setCupom}
                  onRemover={() => setCupom(null)}
                />
              </div>
              {isReserva && displayPriceReserva > 0 && (
                <div className="mb-6 text-center bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-muted-foreground font-medium">Total a pagar</p>
                  <p className="text-3xl font-bold text-primary">
                    {cupom ? (
                      <span className="flex flex-wrap items-baseline justify-end gap-x-2">
                        <span
                          className="text-base font-semibold text-slate-400 line-through"
                          aria-label="Preço original"
                        >
                          {formatCurrency(displayPriceReserva)}
                        </span>
                        <span>{formatCurrency(totalComCupom)}</span>
                      </span>
                    ) : (
                      formatCurrency(displayPriceReserva)
                    )}
                  </p>
                </div>
              )}
              {hasMentorship && (
                <div className="mb-4 space-y-1.5 text-sm bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {slotCount}x Sessão ({formatCurrency(slotPrice || 0)})
                    </span>
                    <span>{formatCurrency(subtotal)}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Desconto (20%)</span>
                      <span>- {formatCurrency(discount)}</span>
                    </div>
                  )}
                  {cupom && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Cupom {cupom.code}</span>
                      <span>- {formatCurrency(finalPrice - totalComCupom)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold pt-1 border-t border-slate-200">
                    <span>Total</span>
                    <span>
                      {cupom ? (
                        <span className="flex items-baseline gap-2">
                          <span
                            className="text-xs font-semibold text-slate-400 line-through"
                            aria-label="Preço original"
                          >
                            {formatCurrency(finalPrice)}
                          </span>
                          {formatCurrency(totalComCupom)}
                        </span>
                      ) : (
                        formatCurrency(finalPrice)
                      )}
                    </span>
                  </div>
                </div>
              )}
              {!hasMentorship && (
                <div className="mb-6 text-center bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-muted-foreground font-medium">Total a pagar</p>
                  <p className="text-3xl font-bold text-primary">
                    {cupom ? (
                      <span className="flex flex-wrap items-baseline justify-end gap-x-2">
                        <span
                          className="text-base font-semibold text-slate-400 line-through"
                          aria-label="Preço original"
                        >
                          {formatCurrency(finalPrice)}
                        </span>
                        <span>{formatCurrency(totalComCupom)}</span>
                      </span>
                    ) : (
                      formatCurrency(finalPrice)
                    )}
                  </p>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="checkout-avulso-cpf" className="text-xs">
                      CPF
                    </Label>
                    {cpfError && (
                      <span className="text-[11px] text-destructive font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {cpfError}
                      </span>
                    )}
                  </div>
                  <Input
                    id="checkout-avulso-cpf"
                    name="cpf_cnpj"
                    required
                    value={cpfValue}
                    onChange={handleCpfChange}
                    onBlur={handleCpfBlur}
                    placeholder="000.000.000-00"
                    className={cn(
                      'h-10 font-mono tracking-wide',
                      cpfError && 'border-destructive focus-visible:ring-destructive',
                    )}
                    maxLength={14}
                    inputMode="numeric"
                    autoComplete="off"
                  />
                </div>

                <Tabs value={payMethod} onValueChange={(v) => setPayMethod(v as 'pix' | 'card')}>
                  <TabsList className="grid grid-cols-2 w-full">
                    <TabsTrigger value="pix" className="text-sm">
                      <Zap className="w-4 h-4 mr-1.5" />
                      Pix
                    </TabsTrigger>
                    <TabsTrigger value="card" className="text-sm">
                      <CreditCard className="w-4 h-4 mr-1.5" />
                      Cartão
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="pix" className="mt-3">
                    <div className="text-center py-3 px-2 bg-slate-50 rounded-lg">
                      <QrCode className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">
                        Clique em pagar para gerar o QR Code Pix instantaneamente.
                      </p>
                    </div>
                  </TabsContent>

                  <TabsContent value="card" className="space-y-2.5 mt-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Nome do Titular</Label>
                      <Input
                        name="card_name"
                        required
                        placeholder="JOAO M SILVA"
                        className="h-10"
                        autoComplete="cc-name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Número do Cartão</Label>
                      <Input
                        name="card_number"
                        required
                        placeholder="0000 0000 0000 0000"
                        maxLength={19}
                        className="h-10"
                        autoComplete="cc-number"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs">Validade (MM/AA)</Label>
                        <Input
                          name="expiry"
                          required
                          placeholder="12/29"
                          maxLength={5}
                          className="h-10"
                          autoComplete="cc-exp"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">CVV</Label>
                        <Input
                          name="cvv"
                          required
                          placeholder="123"
                          maxLength={4}
                          type="password"
                          className="h-10"
                          autoComplete="cc-csc"
                        />
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>

                {cardRefusal && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                  >
                    {cardRefusal.msg}
                  </div>
                )}
                {cardRefusal && payMethod === 'card' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-11 border-emerald-600 text-emerald-700 hover:bg-emerald-50"
                    onClick={() => {
                      setPayMethod('pix')
                    }}
                  >
                    <Zap className="w-4 h-4 mr-2" />
                    Pagar no Pix à vista
                  </Button>
                )}
                <Button
                  type="submit"
                  className="w-full h-12 text-lg mt-2 shadow-lg shadow-primary/20"
                  disabled={step !== 'idle'}
                >
                  {step === 'tokenizing' ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      Validando cartão...
                    </>
                  ) : step === 'paying' ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      Processando pagamento...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5 mr-2" />
                      Pagar de Forma Segura
                    </>
                  )}
                </Button>
                <p className="text-xs text-center text-slate-400">
                  <ShieldCheck className="inline w-3 h-3 mr-1" />
                  {payMethod === 'pix'
                    ? 'QR Code Pix gerado na hora via iPag.'
                    : 'Tokenização segura via iPag — seus dados de cartão não são armazenados'}
                </p>
              </form>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
