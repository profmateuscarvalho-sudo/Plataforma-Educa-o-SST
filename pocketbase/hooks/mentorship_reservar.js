// ---------------------------------------------------------------------------
// MENTORIAS PARTE 2B — RESERVA + PAGAMENTO DE UM SLOT
// POST /backend/v1/mentorias/reservar  (rota AUTENTICADA: $apis.requireAuth)
//
// Body: { slot_id, type: 'pix'|'card', customer: {name, cpf_cnpj, email?, phone?},
//         card?: {method, token?|holder/number/expiry_month/expiry_year/cvv, installments?} }
//        OU { mentorship_id, date: 'AAAA-MM-DD', time: 'HH:MM', ... } — nesse caso
//        o SERVIDOR resolve o slot: combina date+time no fuso de Brasília (UTC-3
//        fixo, mesma conversão de mentorship_horarios.js invertida) e procura em
//        mentorship_slots o registro do mentorship cujo start_at bata. O frontend
//        NUNCA lê mentorship_slots — a resolução é toda aqui.
//
// Fluxo (mesma regra de desconto do hook mentorship_horarios.js):
//   1. Transação: lê o slot de mentorship_slots; aceita SOMENTE status 'livre'
//      (slot 'reservado' cujo booking expirou/é órfão é recapturável, igual à
//      rota de horários). Ocupado => 409 "Este horário acabou de ser
//      reservado. Escolha outro." — nada é gravado.
//   2. Slot livre => slot.status='reservado' + booking 'reservado' (= pending
//      de pagamento; o enum da coleção não tem 'pending') com expires_at de
//      30 minutos.
//   3. Preço SEMPRE no servidor: mentorships.price; 30% off se Prata/Ouro com
//      contract_end_date vigente (>= hoje SP). amount do cliente é IGNORADO.
//   4. Pagamento criado no iPag (Pix ou cartão), mesma chamada/autenticação do
//      create_payment.js, webhook apontando para /backend/v1/ipag-webhook.
//      Se o iPag falhar, a reserva é revertida (slot volta a 'livre').
//   5. Resposta no mesmo formato que o CheckoutModal consome do create-payment:
//      { payment_id, ipag_id, status, pix?: {qrcode, qrcode64, link} }.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro do callback — nenhuma
// constante/função top-level (nem de e-mail); sem imports.
// ---------------------------------------------------------------------------

routerAdd(
  'POST',
  '/backend/v1/mentorias/reservar',
  (e) => {
    var body = e.requestInfo().body || {}
    var userId = e.auth ? e.auth.id : ''
    if (!userId) {
      throw new UnauthorizedError('Sessão expirada. Faça login novamente para reservar.')
    }

    var slotId = String(body.slot_id || '').trim()
    if (body.type !== 'card' && body.type !== 'pix') {
      throw new BadRequestError("Forma de pagamento inválida (use 'pix' ou 'cartão').")
    }
    if (!slotId) {
      // --- modo novo: resolução por date+time (servidor acha o slot) ---
      var dateStr = String(body.date || '').trim()
      var timeStr = String(body.time || '').trim()
      var mentorshipIdBody = String(body.mentorship_id || '').trim()
      if (!dateStr || !timeStr || !mentorshipIdBody) {
        throw new BadRequestError(
          'Informe slot_id OU mentorship_id + date (AAAA-MM-DD) + time (HH:MM) para reservar um horário.',
        )
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
        throw new BadRequestError('Data ou hora em formato inválido (use AAAA-MM-DD e HH:MM).')
      }
      var pDate = dateStr.split('-')
      var pTime = timeStr.split(':')
      var hh = Number(pTime[0])
      var mm = Number(pTime[1])
      // Fuso de Brasília (UTC-3 fixo, sem horário de verão): o relógio SP é
      // tratado como UTC e o instante real em UTC é 3h antes — inverso exato
      // da conversão "startMs + 3h" de mentorship_horarios.js.
      var alvoMs =
        Date.UTC(Number(pDate[0]), Number(pDate[1]) - 1, Number(pDate[2]), hh, mm, 0) -
        3 * 3600 * 1000
      if (isNaN(alvoMs) || hh > 23 || mm > 59) {
        throw new BadRequestError('Data ou hora em formato inválido (use AAAA-MM-DD e HH:MM).')
      }
      var toleranciaMs = 2 * 60 * 1000 // ±2 min de tolerância no start_at
      var inicioIso = new Date(alvoMs - toleranciaMs).toISOString()
      var fimIso = new Date(alvoMs + toleranciaMs).toISOString()
      var candidatos = []
      try {
        candidatos = $app.findRecordsByFilter(
          'mentorship_slots',
          "mentorship = '" +
            mentorshipIdBody +
            "' && start_at >= '" +
            inicioIso +
            "' && start_at <= '" +
            fimIso +
            "'",
          'start_at',
          50,
          0,
        )
      } catch (fErr) {
        console.error('[reservar] falha ao buscar slots por date/time: ' + fErr.message)
      }
      for (var c = 0; c < candidatos.length; c++) {
        var candMs = Date.parse(String(candidatos[c].get('start_at') || ''))
        if (!isNaN(candMs) && Math.abs(candMs - alvoMs) <= toleranciaMs) {
          slotId = String(candidatos[c].id || '')
          break
        }
      }
      if (!slotId) {
        throw new NotFoundError('Horário não encontrado ou indisponível.')
      }
      console.log(
        '[reservar] slot resolvido server-side: date=' +
          dateStr +
          ' time=' +
          timeStr +
          ' mentoria=' +
          mentorshipIdBody +
          ' -> slot=' +
          slotId,
      )
    }

    // --- usuário (para e-mail do iPag e nível de desconto) ---
    var userRec = null
    try {
      userRec = $app.findRecordById('users', userId)
    } catch (uErr) {
      throw new UnauthorizedError('Usuário não encontrado. Faça login novamente.')
    }
    var userEmail = ''
    try {
      userEmail = String(userRec.getString('email') || '').trim()
    } catch (_) {}

    // Tier efetivo INLINE (JSVM): 1=Free, 2=Prata, 3=Ouro, 4=admin. O tier só
    // vale com contract_end_date >= hoje (fuso SP, UTC-3 fixo); vencido = Free.
    // Um subscription 'active' de plano Prata/Ouro vigente também conta.
    var hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
    var nivel = 1
    var role = ''
    try {
      role = String(userRec.getString('role') || '')
    } catch (_) {}
    if (role === 'admin') {
      nivel = 4
    } else {
      var fim = ''
      try {
        fim = String(userRec.getString('contract_end_date') || '').trim()
      } catch (_) {}
      var contratoOk = !fim || fim.slice(0, 10) >= hoje
      var t = ''
      try {
        t = String(userRec.getString('plan_tier') || '').toLowerCase()
      } catch (_) {}
      if (contratoOk && t === 'ouro') nivel = 3
      else if (contratoOk && t === 'prata') nivel = 2
      try {
        var subs = $app.findRecordsByFilter(
          'subscriptions',
          "user = '" + userId + "' && status = 'active'",
          '-created',
          20,
          0,
        )
        for (var i = 0; i < subs.length; i++) {
          var fimSub = ''
          try {
            fimSub = String(subs[i].getString('contract_end_date') || '').trim()
          } catch (_) {}
          if (fimSub && fimSub.slice(0, 10) < hoje) continue
          var pid = ''
          try {
            pid = subs[i].getString('plan')
          } catch (_) {}
          if (!pid) continue
          var plano = null
          try {
            plano = $app.findRecordById('subscription_plans', pid)
          } catch (_) {
            continue
          }
          var nome = ''
          try {
            nome = String(plano.getString('name') || '').toLowerCase()
          } catch (_) {}
          if (nome.indexOf('ouro') !== -1) nivel = Math.max(nivel, 3)
          else if (nome.indexOf('prata') !== -1) nivel = Math.max(nivel, 2)
        }
      } catch (_) {}
    }

    // --- transação: valida o slot, grava payment + booking, marca o slot ---
    var resultado = $app.runInTransaction(function (tx) {
      var slot = null
      try {
        slot = tx.findRecordById('mentorship_slots', slotId)
      } catch (sErr) {
        throw new NotFoundError('Horário não encontrado ou indisponível.')
      }

      var statusSlot = ''
      try {
        statusSlot = String(slot.getString('status') || '')
      } catch (_) {}

      if (statusSlot !== 'livre') {
        if (statusSlot === 'reservado') {
          // Mesma regra da rota de horários: reserva expirada ou órfã é
          // recapturável; reserva ATIVA (ainda dentro dos 30 min) => 409.
          var expirou = false
          try {
            var bookingId = String(slot.get('booking') || '')
            if (!bookingId) {
              expirou = true
            } else {
              var bookingAntigo = tx.findRecordById('mentorship_bookings', bookingId)
              var expStr = String(bookingAntigo.get('expires_at') || '')
              var expMs = expStr ? Date.parse(expStr) : NaN
              if (isNaN(expMs) || expMs <= Date.now()) expirou = true
            }
          } catch (_) {
            expirou = true
          }
          if (!expirou) {
            throw new ApiError(409, 'Este horário acabou de ser reservado. Escolha outro.')
          }
        } else {
          // 'vendido' ou 'bloqueado' — nunca reservável
          throw new ApiError(
            409,
            statusSlot === 'vendido'
              ? 'Este horário já foi vendido. Escolha outro.'
              : 'Este horário não está disponível. Escolha outro.',
          )
        }
      }

      var mentoriaId = ''
      try {
        mentoriaId = String(slot.getString('mentorship') || '').trim()
      } catch (_) {}
      var mentorId = ''
      try {
        mentorId = String(slot.getString('mentor') || '').trim()
      } catch (_) {}
      if (!mentoriaId) {
        throw new BadRequestError('Slot sem mentoria vinculada. Escolha outro horário.')
      }
      var mentoria = null
      try {
        mentoria = tx.findRecordById('mentorships', mentoriaId)
      } catch (mErr) {
        throw new NotFoundError('Mentoria não encontrada.')
      }

      // --- preço NO SERVIDOR (amount do cliente ignorado) ---
      var precoCheio = 0
      try {
        precoCheio = Number(mentoria.get('price') || 0)
        if (isNaN(precoCheio) || precoCheio < 0) precoCheio = 0
      } catch (_) {}
      if (!(precoCheio > 0)) {
        throw new BadRequestError('Mentoria sem preço válido para reserva.')
      }
      var serverAmount = precoCheio
      var descontoAplicado = false
      if (nivel >= 2 && nivel <= 3) {
        serverAmount = Math.max(0.01, Math.round(precoCheio * 0.7 * 100) / 100)
        descontoAplicado = true
      }

      // CUPOM DE DESCONTO (opcional; sem cupom, NADA muda). REvalidação no
      // servidor, DEPOIS do desconto de 30% de Prata/Ouro: ativo, não vencido,
      // usos < max_uses (pagos + pendentes <24h), applies_to cobrindo
      // 'mentorship'. % sobre o total; fixo em R$; final nunca < R$ 5,00.
      var couponCode = String(body.coupon_code || '')
        .trim()
        .toUpperCase()
      var couponDiscount = 0
      if (couponCode) {
        // formato: só letras, números, hífen e underline, até 30 caracteres
        if (!/^[A-Za-z0-9_-]{1,30}$/.test(couponCode)) {
          throw new BadRequestError('Cupom inválido')
        }
        var cupomRec = null
        try {
          var cupAch = $app.findRecordsByFilter('coupons', 'code = {:code}', '', 1, 0, {
            code: couponCode,
          })
          if (cupAch.length) cupomRec = cupAch[0]
        } catch (cupQErr) {
          console.error('[reservar][cupom] falha ao buscar cupom: ' + cupQErr.message)
        }
        if (!cupomRec || !cupomRec.getBool('active')) {
          throw new BadRequestError('Cupom inválido')
        }
        var cupExp = ''
        try {
          cupExp = String(cupomRec.get('expires_at') || '').trim()
        } catch (_) {}
        if (cupExp && !isNaN(Date.parse(cupExp)) && Date.parse(cupExp) <= Date.now()) {
          throw new BadRequestError('Cupom vencido')
        }
        var cupAplica = []
        try {
          cupAplica = cupomRec.get('applies_to') || []
        } catch (_) {}
        var cupCobre = false
        for (var ca = 0; ca < cupAplica.length; ca++) {
          if (String(cupAplica[ca]) === 'mentorship') {
            cupCobre = true
            break
          }
        }
        if (!cupCobre) {
          throw new BadRequestError('Cupom não vale para este produto')
        }
        var cupMax = 0
        try {
          cupMax = Number(cupomRec.get('max_uses') || 0)
          if (isNaN(cupMax) || cupMax < 0) cupMax = 0
        } catch (_) {}
        if (cupMax > 0) {
          var cupLimite = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
          var cupUsados = 0
          try {
            // Contagem EM MEMÓRIA via findRecordsByFilter com filtro
            // parametrizado {:code} — mesma lógica do cupons.js (paid +
            // pendentes <24h). newQuery com COUNT(*) panica no JSVM e
            // atravessa try/catch (500 genérico) — nunca usar aqui.
            var cupN = 0
            for (;;) {
              var cupPagos = $app.findRecordsByFilter(
                'payments',
                "coupon_code = {:code} && status = 'paid'",
                '-created',
                500,
                cupN,
                { code: couponCode },
              )
              cupN += cupPagos.length
              if (cupPagos.length < 500) break
            }
            var cupM = 0
            for (;;) {
              var cupPend = $app.findRecordsByFilter(
                'payments',
                "coupon_code = {:code} && status = 'pending' && created >= {:limite}",
                '-created',
                500,
                cupM,
                { code: couponCode, limite: cupLimite },
              )
              cupM += cupPend.length
              if (cupPend.length < 500) break
            }
            cupUsados = cupN + cupM
          } catch (cupDbErr) {
            console.error('[reservar][cupom] falha ao contar usos: ' + cupDbErr.message)
            throw new BadRequestError('Erro ao validar o cupom. Tente novamente.')
          }
          if (cupUsados >= cupMax) {
            throw new BadRequestError('Cupom esgotado')
          }
        }
        var cupTipo = ''
        try {
          cupTipo = String(cupomRec.getString('discount_type') || '')
        } catch (_) {}
        var cupValor = 0
        try {
          cupValor = Number(cupomRec.get('discount_value') || 0)
        } catch (_) {}
        if (cupTipo === 'percent' && cupValor > 0) {
          couponDiscount = Math.round(((serverAmount * Math.min(100, cupValor)) / 100) * 100) / 100
        } else if (cupTipo === 'fixed' && cupValor > 0) {
          couponDiscount = Math.round(Math.min(cupValor, serverAmount) * 100) / 100
        }
        if (couponDiscount > 0 && serverAmount - couponDiscount < 5) {
          couponDiscount = Math.round((serverAmount - 5) * 100) / 100
          if (couponDiscount < 0) couponDiscount = 0
        }
        if (couponDiscount > 0) {
          serverAmount = Math.round((serverAmount - couponDiscount) * 100) / 100
          console.log(
            '[reservar][cupom] ' +
              couponCode +
              ' (' +
              cupTipo +
              ' ' +
              cupValor +
              '): desconto=' +
              couponDiscount +
              ' total=' +
              serverAmount,
          )
        }
      }

      console.log(
        '[reservar] slot=' +
          slotId +
          ' user=' +
          userId +
          ' nivel=' +
          nivel +
          ' desconto30=' +
          descontoAplicado +
          ' cheio=' +
          precoCheio +
          ' cobrado=' +
          serverAmount +
          ' (amount do frontend ignorado: ' +
          JSON.stringify(body.amount || null) +
          ')',
      )

      // --- customer: cliente manda, com fallback para os dados da conta ---
      var cust = body.customer || {}
      var custName = String(cust.name || '').trim()
      var custCpf = String(cust.cpf_cnpj || '').replace(/\D/g, '')
      var custEmail = String(cust.email || userEmail || '').trim()
      var custPhone = String(cust.phone || '').trim()
      if (!custName) {
        try {
          custName = String(userRec.getString('name') || '').trim()
        } catch (_) {}
      }
      if (!custName) throw new BadRequestError('Nome do titular é obrigatório.')
      if (!custCpf) throw new BadRequestError('CPF é obrigatório para o pagamento.')
      function cpfValido(cpf) {
        if (!/^\d{11}$/.test(cpf)) return false
        if (/^(\d)\1{10}$/.test(cpf)) return false
        var calc = function (base) {
          var soma = 0
          for (var j = 0; j < base.length; j++)
            soma += parseInt(base[j], 10) * (base.length + 1 - j)
          var r = (soma * 10) % 11
          return r === 10 ? 0 : r
        }
        if (calc(cpf.substring(0, 9)) !== parseInt(cpf[9], 10)) return false
        if (calc(cpf.substring(0, 10)) !== parseInt(cpf[10], 10)) return false
        return true
      }
      if (!cpfValido(custCpf)) {
        throw new BadRequestError(
          'CPF inválido. Confira os números digitados — o dígito verificador não bate.',
        )
      }
      if (body.type === 'card') {
        if (!body.card || !body.card.method) {
          throw new BadRequestError('Dados do cartão ausentes para pagamento com cartão.')
        }
        if (!body.card.token) {
          if (
            !body.card.holder ||
            !body.card.number ||
            !body.card.expiry_month ||
            !body.card.expiry_year ||
            !body.card.cvv
          ) {
            throw new BadRequestError(
              'Dados do cartão incompletos. Preencha nome do titular, número, validade e CVV.',
            )
          }
        }
      }

      // --- payments (pending) ---
      var paymentsCol = tx.findCollectionByNameOrId('payments')
      var payment = new Record(paymentsCol)
      payment.set('user', userId)
      payment.set('amount', serverAmount)
      payment.set('status', 'pending')
      payment.set('product_type', 'mentorship')
      payment.set('mentorship_id', mentoriaId)
      payment.set('selected_slots', [slotId])
      // CUPOM — grava no payment o código e o desconto em R$ (0 = sem cupom)
      if (couponCode && couponDiscount > 0) {
        payment.set('coupon_code', couponCode)
        payment.set('discount_amount', couponDiscount)
      }
      tx.save(payment)

      // --- mentorship_bookings: 'reservado' (= pending de pagamento), 30 min ---
      var bookingsCol = tx.findCollectionByNameOrId('mentorship_bookings')
      var booking = new Record(bookingsCol)
      booking.set('mentorship', mentoriaId)
      if (mentorId) booking.set('mentor', mentorId)
      booking.set('user', userId)
      booking.set('payment', payment.id)
      booking.set('slot', slotId)
      booking.set('start_at', String(slot.get('start_at') || ''))
      booking.set('end_at', String(slot.get('end_at') || ''))
      booking.set('status', 'reservado')
      booking.set('expires_at', new Date(Date.now() + 30 * 60 * 1000).toISOString())
      try {
        booking.set('notes', 'Aguardando pagamento (expira em 30 minutos).')
      } catch (_) {}
      tx.save(booking)

      // --- ocupa o slot ---
      slot.set('status', 'reservado')
      slot.set('booking', booking.id)
      tx.save(slot)

      return {
        payment: payment,
        booking: booking,
        slot: slot,
        amount: serverAmount,
        mentoriaId: mentoriaId,
        custName: custName,
        custCpf: custCpf,
        custEmail: custEmail,
        custPhone: custPhone,
      }
    })

    var paymentRecordId = resultado.payment.id
    var slotIdFinal = String(resultado.slot.id || slotId)
    var bookingIdFinal = resultado.booking.id

    // Reverte a reserva se o iPag falhar (slot volta a 'livre', booking cancelado)
    function reverterReserva(motivo) {
      try {
        var s = $app.findRecordById('mentorship_slots', slotIdFinal)
        s.set('status', 'livre')
        s.set('booking', '')
        $app.save(s)
      } catch (errS) {
        console.error('[reservar] falha ao liberar slot: ' + errS.message)
      }
      try {
        var b = $app.findRecordById('mentorship_bookings', bookingIdFinal)
        b.set('status', 'cancelado')
        $app.save(b)
      } catch (errB) {
        console.error('[reservar] falha ao cancelar booking: ' + errB.message)
      }
      console.error('[reservar] reserva revertida: ' + motivo)
    }

    function updatePaymentStatus(status, ipagId) {
      try {
        var rec = $app.findRecordById('payments', paymentRecordId)
        rec.set('status', status)
        if (ipagId) rec.set('ipag_id', ipagId)
        $app.save(rec)
      } catch (updErr) {
        console.error(
          '[reservar] falha ao atualizar payments ' + paymentRecordId + ': ' + updErr.message,
        )
      }
    }

    // --- credenciais iPag (secrets/env, sempre .trim(), sem fallback literal) ---
    var apiId = String($secrets.get('IPAG_API_ID') || $os.getenv('IPAG_API_ID') || '').trim()
    var apiKey = String($secrets.get('IPAG_API_KEY') || $os.getenv('IPAG_API_KEY') || '').trim()
    var baseUrl = String(
      $secrets.get('IPAG_BASE_URL') || $os.getenv('IPAG_BASE_URL') || 'https://api.ipag.com.br',
    )
      .trim()
      .replace(/\/+$/, '')
    if (baseUrl.indexOf('sandbox') !== -1) {
      console.warn('[reservar][ipag-creds] IPAG_BASE_URL apontava para sandbox — forçando produção')
      baseUrl = 'https://api.ipag.com.br'
    }

    var callbackUrl =
      'https://educacao-sst-premium-969c2.shrd00.internal.goskip.dev/backend/v1/ipag-webhook'

    // Rate-limit simples: máx. 5 pagamentos nos últimos 5 min por usuário
    var fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ')
    var recentPayments = []
    try {
      recentPayments = $app.findRecordsByFilter(
        'payments',
        "user = '" + userId + "' && created >= '" + fiveMinAgo + "'",
        '-created',
        5,
        0,
      )
    } catch (_) {}
    if (recentPayments.length >= 5) {
      reverterReserva('rate limit de pagamentos')
      return e.json(429, {
        error: 'Muitas tentativas de pagamento. Aguarde alguns minutos e tente novamente.',
      })
    }

    var authString = apiId + ':' + apiKey
    var authBase64
    try {
      authBase64 = btoa(authString)
    } catch (_) {
      var bytes = []
      for (var k = 0; k < authString.length; k++) bytes.push(authString.charCodeAt(k))
      authBase64 = String.fromCharCode.apply(null, bytes)
    }

    var paymentData = {
      amount: resultado.amount,
      order_id: paymentRecordId,
      callback_url: callbackUrl,
      customer: {
        name: resultado.custName,
        cpf_cnpj: resultado.custCpf,
        email: resultado.custEmail,
      },
    }
    if (resultado.custPhone) {
      paymentData.customer.phone = resultado.custPhone
    }

    if (body.type === 'card') {
      paymentData.payment = {
        type: 'card',
        method: body.card.method,
        capture: true,
        installments: Number(body.card.installments) > 0 ? Number(body.card.installments) : 1,
        card: body.card.token
          ? { token: body.card.token }
          : {
              holder: body.card.holder,
              number: body.card.number,
              expiry_month: body.card.expiry_month,
              expiry_year: body.card.expiry_year,
              cvv: body.card.cvv,
            },
      }
    } else {
      paymentData.payment = { type: 'pix', method: 'pix' }
    }

    // Log do payload SEM dados sensíveis (o iPag ecoa valores enviados)
    var loggedPayload = JSON.parse(JSON.stringify(paymentData))
    if (loggedPayload.payment && loggedPayload.payment.card && loggedPayload.payment.card.cvv) {
      loggedPayload.payment.card.cvv = '***'
    }
    if (loggedPayload.payment && loggedPayload.payment.card && loggedPayload.payment.card.number) {
      loggedPayload.payment.card.number =
        loggedPayload.payment.card.number.slice(0, 6) +
        '******' +
        loggedPayload.payment.card.number.slice(-4)
    }
    console.log('[DEBUG_IPAG_PAYLOAD_SENT][reservar] ' + JSON.stringify(loggedPayload))

    var res
    try {
      res = $http.send({
        url: baseUrl + '/service/payment',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: 'Basic ' + authBase64,
          'x-api-version': '2',
        },
        body: JSON.stringify(paymentData),
        timeout: 30,
      })
    } catch (errHttp) {
      console.error('[reservar] falha de conexão com iPag: ' + errHttp.message)
      updatePaymentStatus('failed', '')
      reverterReserva('falha de conexão com iPag')
      return e.json(502, {
        error: 'Erro de conexão com o gateway de pagamento. Tente novamente em instantes.',
      })
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      var rawBodyString = ''
      if (res.raw) {
        rawBodyString = String(res.raw)
      } else if (res.body) {
        try {
          rawBodyString = String.fromCharCode.apply(null, new Uint8Array(res.body))
        } catch (_) {
          rawBodyString = String(res.body)
        }
      }
      var errorBody = res.json || rawBodyString || 'Unknown error'
      console.error('[reservar] iPag retornou erro, status=' + res.statusCode)
      updatePaymentStatus('failed', '')
      reverterReserva('iPag recusou o pagamento (' + res.statusCode + ')')
      var razao = ''
      try {
        var errJson = typeof errorBody === 'object' ? errorBody : JSON.parse(rawBodyString || '{}')
        var em =
          (errJson && (errJson.message || (errJson.attributes && errJson.attributes.message))) || ''
        if (typeof em === 'string' && em.trim()) {
          razao = em
        } else if (em && typeof em === 'object') {
          var parts = []
          for (var fk in em) {
            if (Object.prototype.hasOwnProperty.call(em, fk) && em[fk] && em[fk].length) {
              for (var pj = 0; pj < em[fk].length; pj++) parts.push(String(em[fk][pj]))
            }
          }
          razao = parts.join('; ')
        }
      } catch (_) {}
      razao = String(razao || '')
        .replace(/[`'\"]\s*\d{3,4}\s*[`'\"]/g, '`****`')
        .replace(/\b\d{3,4}\b/g, '****')
        .trim()
      if (apiKey) razao = razao.split(apiKey).join('****')
      return e.json(res.statusCode, {
        error:
          razao ||
          'Pagamento não autorizado no momento. Tente novamente ou use outra forma de pagamento.',
        status: res.statusCode,
      })
    }

    var data
    try {
      data = res.json
    } catch (errJson2) {
      updatePaymentStatus('failed', '')
      reverterReserva('resposta inválida do iPag')
      return e.json(500, {
        error: 'Resposta inválida do gateway de pagamento. Tente novamente em instantes.',
      })
    }

    function mapStatus(rawStatus) {
      if (!rawStatus) return 'pending'
      var upper = String(rawStatus).toUpperCase()
      if (
        upper.indexOf('APPROV') !== -1 ||
        upper.indexOf('CAPTUR') !== -1 ||
        upper.indexOf('PAID') !== -1
      ) {
        return 'paid'
      }
      if (
        upper.indexOf('DENIED') !== -1 ||
        upper.indexOf('REFUS') !== -1 ||
        upper.indexOf('FAIL') !== -1 ||
        upper.indexOf('CANCEL') !== -1
      ) {
        return 'failed'
      }
      return 'pending'
    }

    var ipagUuid = data.uuid || ''
    var attributes = data.attributes || data
    var rawStatus = ''
    if (attributes.status && typeof attributes.status === 'object' && attributes.status.message) {
      rawStatus = attributes.status.message
    } else if (attributes.status != null) {
      rawStatus = String(attributes.status)
    }
    var mappedStatus = mapStatus(rawStatus)
    updatePaymentStatus(mappedStatus, ipagUuid)

    var response = {
      payment_id: paymentRecordId,
      booking_id: bookingIdFinal,
      slot_id: slotIdFinal,
      amount: resultado.amount,
      ipag_id: ipagUuid,
      status: mappedStatus,
    }

    if (body.type === 'pix' && attributes.pix) {
      response.pix = {
        qrcode: attributes.pix.qrcode,
        qrcode64: attributes.pix.qrcode64,
        link: attributes.pix.link || attributes.link,
      }
    }

    return e.json(200, response)
  },
  $apis.requireAuth(),
)
