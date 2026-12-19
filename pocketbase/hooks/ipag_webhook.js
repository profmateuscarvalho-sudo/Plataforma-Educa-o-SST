// PARTE 1 — lib de template de e-mail (email_template_lib.js): global var +
// IIFE, mesmo padrão de magazine_lib/pricing_lib, consumida sem require.
// Detalhes do que exporta no fim deste arquivo e no DOCS.md.
routerAdd('POST', '/backend/v1/ipag-webhook', (e) => {
  // REGRA (v0.0.416): utilitários de contract_end_date INLINE no callback —
  // a JSVM não enxerga declarações top-level/outro arquivo dentro de callbacks
  // (causa exata do bug "pricingLib is not defined"). Definidos em cada
  // callback que os usa.
  // Hoje em partes civis de São Paulo (UTC-3 fixo).
  function contractSpToday() {
    var now = new Date()
    var utc = now.getTime() + now.getTimezoneOffset() * 60000
    var sp = new Date(utc - 3 * 3600000)
    return { year: sp.getUTCFullYear(), month: sp.getUTCMonth() + 1, day: sp.getUTCDate() }
  }
  function contractParseYMD(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(String(dateStr))) return null
    var p = String(dateStr).substring(0, 10).split('-')
    var y = parseInt(p[0], 10)
    var m = parseInt(p[1], 10)
    var d = parseInt(p[2], 10)
    if (isNaN(y) || isNaN(m) || isNaN(d)) return null
    return { year: y, month: m, day: d }
  }
  function contractToYMD(p) {
    return (
      p.year +
      '-' +
      (p.month < 10 ? '0' + p.month : '' + p.month) +
      '-' +
      (p.day < 10 ? '0' + p.day : '' + p.day)
    )
  }
  function contractIsAfter(a, base) {
    if (a.year !== base.year) return a.year > base.year
    if (a.month !== base.month) return a.month > base.month
    return a.day > base.day
  }
  // Free/vencido/vazio → hoje + 1 ciclo; renovação de Prata/Ouro vigente soma
  // a partir da data atual do contrato.
  function extContractEnd(currentEndDate, billingCycle, activePaidRenewal) {
    var today = contractSpToday()
    var cur = contractParseYMD(currentEndDate)
    var base = today
    if (activePaidRenewal && cur && contractIsAfter(cur, today)) {
      base = { year: cur.year, month: cur.month, day: cur.day }
    }
    if ((billingCycle || 'monthly') === 'yearly') {
      base.year += 1
    } else {
      base.month += 1
      if (base.month > 12) {
        base.year += 1
        base.month = 1
      }
    }
    var daysInMonth = new Date(Date.UTC(base.year, base.month, 0)).getUTCDate()
    if (base.day > daysInMonth) base.day = daysInMonth
    return contractToYMD(base)
  }
  // Guard de idempotência contra entregas concorrentes do webhook: true só na
  // primeira chamada por payment nos últimos 30s.
  function claimContractExt(paymentId) {
    try {
      var store = $app.store()
      var key = 'contract_ext_' + String(paymentId)
      var existing = store.get(key)
      var nowTs = Date.now()
      if (existing && typeof existing === 'number' && nowTs - existing < 30 * 1000) {
        return false
      }
      store.set(key, nowTs)
      return true
    } catch (_) {
      return true
    }
  }

  var t0 = Date.now()
  var method = (e.request.method || '').toUpperCase()
  var reqInfo = e.requestInfo() || {}
  var body = reqInfo.body || {}
  var query = reqInfo.query || {}

  var source = body.attributes || body
  var orderId = source.order_id || query.order_id || body.order_id || query.id || source.id || ''

  if (!orderId) {
    $app.logger().warn('[ipag-webhook] Webhook received without order_id', 'method', method)
    return e.json(200, { received: true, ignored: true, reason: 'missing_order_id' })
  }

  console.log('[ipag-webhook] >>> START order_id=' + orderId + ' method=' + method)

  // Credenciais iPag: lidas dos secrets/env do runtime, sempre com .trim()
  // (sem espaços/quebras/aspas). Sem fallback literal no código.
  // DIAGNÓSTICO: loga só 4 primeiros + 4 últimos caracteres e o tamanho — nunca a chave inteira.
  var apiId = String($secrets.get('IPAG_API_ID') || $os.getenv('IPAG_API_ID') || '').trim()
  var apiKey = String($secrets.get('IPAG_API_KEY') || $os.getenv('IPAG_API_KEY') || '').trim()
  var baseUrl = String(
    $secrets.get('IPAG_BASE_URL') || $os.getenv('IPAG_BASE_URL') || 'https://api.ipag.com.br',
  )
    .trim()
    .replace(/\/+$/, '')
  if (baseUrl.indexOf('sandbox') !== -1) {
    console.warn('[ipag-creds] IPAG_BASE_URL apontava para sandbox — forçando produção')
    baseUrl = 'https://api.ipag.com.br'
  }
  console.log(
    '[ipag-creds] baseUrl=' +
      baseUrl +
      ' apiId=' +
      apiId +
      ' apiKey=' +
      apiKey.substring(0, 4) +
      '...' +
      apiKey.substring(apiKey.length - 4) +
      ' (len=' +
      apiKey.length +
      ')',
  )

  var authString = apiId + ':' + apiKey
  var authBase64 = ''
  try {
    authBase64 = btoa(authString)
  } catch (_) {
    var bytes = []
    for (var i = 0; i < authString.length; i++) {
      bytes.push(authString.charCodeAt(i))
    }
    authBase64 = String.fromCharCode.apply(null, bytes)
  }

  // 1. Consulta síncrona ao iPag para verificar o status real
  var tConsultStart = Date.now()
  var consultRes
  try {
    consultRes = $http.send({
      url: baseUrl + '/service/consult?order_id=' + orderId,
      method: 'GET',
      headers: {
        Authorization: 'Basic ' + authBase64,
        'x-api-version': '2',
      },
      timeout: 5,
    })
  } catch (err) {
    var tConsultFail = Date.now() - tConsultStart
    console.log('[ipag-webhook] timing consult_error=' + tConsultFail + 'ms error=' + err.message)
    $app
      .logger()
      .error(
        '[ipag-webhook] Consultation request failed',
        'order_id',
        orderId,
        'duration_ms',
        tConsultFail,
        'error',
        err.message,
      )
    return e.json(502, {
      error: 'Verificação falhou: não foi possível consultar o status da transação no iPag',
    })
  }

  var tConsultEnd = Date.now() - tConsultStart
  console.log('[ipag-webhook] timing consult=' + tConsultEnd + 'ms status=' + consultRes.statusCode)

  if (consultRes.statusCode < 200 || consultRes.statusCode >= 300) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Consultation API returned error',
        'status',
        consultRes.statusCode,
        'order_id',
        orderId,
      )
    return e.json(502, {
      error: 'Verificação falhou: o iPag retornou um erro ao consultar o status da transação',
    })
  }

  var consultData
  try {
    consultData = consultRes.json
  } catch (err) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Failed to parse consultation response',
        'order_id',
        orderId,
        'error',
        err.message,
      )
    return e.json(502, {
      error: 'Verificação falhou: não foi possível processar a resposta do iPag',
    })
  }

  if (!consultData) {
    $app.logger().error('[ipag-webhook] Empty consultation response', 'order_id', orderId)
    return e.json(502, {
      error: 'Verificação falhou: o iPag retornou uma resposta vazia',
    })
  }

  var attributes = consultData.attributes || consultData
  var rawStatus = ''
  if (attributes.status && typeof attributes.status === 'object' && attributes.status.message) {
    rawStatus = attributes.status.message
  } else if (attributes.status != null) {
    rawStatus = String(attributes.status)
  }

  if (!rawStatus) {
    $app.logger().error('[ipag-webhook] No status in consultation response', 'order_id', orderId)
    return e.json(502, {
      error: 'Verificação falhou: o status da transação não foi retornado pelo iPag',
    })
  }

  var ipagId = consultData.uuid || consultData.id || source.uuid || source.id || ''

  var upper = (rawStatus || '').toUpperCase()
  var mappedStatus = 'pending'
  if (
    upper.indexOf('APPROV') !== -1 ||
    upper.indexOf('CAPTUR') !== -1 ||
    upper.indexOf('PAID') !== -1
  ) {
    mappedStatus = 'paid'
  } else if (
    upper.indexOf('DENIED') !== -1 ||
    upper.indexOf('REFUS') !== -1 ||
    upper.indexOf('FAIL') !== -1 ||
    upper.indexOf('CANCEL') !== -1
  ) {
    mappedStatus = 'failed'
  }

  // 2. Busca e atualização rápida do banco de dados (payments, users, subscriptions)
  var tDbStart = Date.now()
  var record
  try {
    record = $app.findRecordById('payments', orderId)
  } catch (err) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Payment record not found for order_id: ' + orderId,
        'order_id',
        orderId,
        'error',
        err.message,
      )
    return e.json(404, {
      error: 'payment record not found',
      order_id: orderId,
    })
  }

  var previousStatus = record.getString('status')
  var alreadyPaid = previousStatus === 'paid'

  // GUARDA DE VALOR (segurança, decisão do dono): o valor cobrado pelo iPag
  // precisa bater com o amount gravado no banco. Se não bater, não altera
  // nada e registra no log. Inline (JSVM não enxerga top-level de outro
  // arquivo) — repetida no callback GET mais abaixo.
  var dbAmount = Math.round((Number(record.getFloat('amount')) || 0) * 100)
  var ipagAmountRaw = 0
  if (attributes.amount != null) {
    ipagAmountRaw = Number(
      typeof attributes.amount === 'object'
        ? attributes.amount.value || attributes.amount.amount || 0
        : attributes.amount,
    )
  } else if (consultData.amount != null) {
    ipagAmountRaw = Number(consultData.amount)
  }
  var ipagAmount = Math.round(ipagAmountRaw * 100)
  var amountOk = dbAmount > 0 && ipagAmount > 0 && dbAmount === ipagAmount
  if (mappedStatus === 'paid' && !amountOk) {
    console.error(
      '[ipag-webhook] GUARDA DE VALOR: iPag diz pago mas amount difere — db=' +
        dbAmount +
        ' ipag=' +
        ipagAmount +
        ' order_id=' +
        orderId +
        '. Nada alterado.',
    )
    $app
      .logger()
      .error(
        '[ipag-webhook] Guarda de valor rejeitou confirmação (amount difere do banco)',
        'order_id',
        orderId,
        'dbAmount',
        dbAmount,
        'ipagAmount',
        ipagAmount,
      )
    return e.json(403, {
      error: 'Verificação falhou: valor da transação no iPag difere do registro.',
      order_id: orderId,
    })
  }

  var productType = record.getString('product_type')
  var userId = record.getString('user')
  var planId = record.getString('plan_id')
  var billingCycle = record.getString('billing_cycle') || 'monthly'

  var emailDataToSend = null
  var magazineEmailData = null

  try {
    // Atualiza status do payment
    record.set('status', mappedStatus)
    if (ipagId) {
      record.set('ipag_id', ipagId)
    }
    $app.save(record)

    $app
      .logger()
      .info(
        '[ipag-webhook] Payment ' + orderId + ' verified and updated to ' + mappedStatus,
        'rawStatus',
        rawStatus,
        'ipagId',
        ipagId,
        'alreadyPaid',
        alreadyPaid,
      )

    // Se o pagamento for de assinatura e status for 'paid'
    if (mappedStatus === 'paid' && (productType === 'subscription' || planId) && userId) {
      try {
        var user = $app.findRecordById('users', userId)
        var userEmail = user.getString('email')
        var userName = user.getString('name')
        var oldTier = user.getString('plan_tier')

        var planName = ''
        var tier = 'free'
        var planFound = false
        var paidAmount = record.getFloat('amount') || 0

        if (planId) {
          try {
            var plan = $app.findRecordById('subscription_plans', planId)
            planName = plan.getString('name')
            var planNameLower = planName.toLowerCase()
            var planPrice = plan.getFloat('price')
            if (planNameLower.indexOf('ouro') !== -1) {
              tier = 'ouro'
              planFound = true
            } else if (planNameLower.indexOf('prata') !== -1) {
              tier = 'prata'
              planFound = true
            } else if (planNameLower.indexOf('free') !== -1 || planPrice === 0) {
              tier = 'free'
              planFound = true
            } else {
              tier = 'prata'
              planFound = true
            }
          } catch (_) {}
        }

        var contractEndStr = user.getString('contract_end_date')

        if (tier !== 'free') {
          // Idempotência em DUAS camadas (contrata as entregas concorrentes do
          // webhook, que leem o status antigo antes de qualquer save — foi isso
          // que somou 2 ciclos mensais e gerou 2028 na conta de teste):
          //  1. alreadyPaid (status no banco) — cobre entregas sequenciais;
          //  2. claimContractExt (guard em $app.store(), TTL 30s) — cobre
          //     entregas concorrentes que leem o MESMO status "pending".
          // REGRA (v0.0.416): renovação de Prata/Ouro com contrato vigente e
          // pagamento anterior 'paid' soma a partir da data atual; Free ou
          // contrato vencido/vazio começa de hoje. Cálculo inline (JSVM não
          // enxerga declaração de outro arquivo).
          var canExtend = !alreadyPaid && claimContractExt(orderId)
          if (canExtend) {
            var dateStr = extContractEnd(
              user.getString('contract_end_date'),
              billingCycle,
              oldTier === 'prata' || oldTier === 'ouro',
            )
            user.set('contract_end_date', dateStr)
          }

          // Reflete a data final (nova ou pré-existente) para o e-mail de confirmação
          contractEndStr = user.getString('contract_end_date')

          user.set('plan_tier', tier)
          user.set('subscription_billing', billingCycle)
          user.set('email_verificado', true)
          $app.save(user)

          // Localiza ou cria/atualiza registro em subscriptions com status='active' e plano pago
          var subscriptionId = ''
          var subscription = null
          try {
            subscription = $app.findFirstRecordByFilter(
              'subscriptions',
              "user = '" + userId + "' && status = 'pending'",
            )
          } catch (_) {
            try {
              subscription = $app.findFirstRecordByFilter(
                'subscriptions',
                "user = '" + userId + "'",
                '-created',
              )
            } catch (_) {
              subscription = null
            }
          }

          if (subscription) {
            subscription.set('status', 'active')
            if (planId) {
              subscription.set('plan', planId)
            }
            $app.save(subscription)
            subscriptionId = subscription.id
          } else {
            var subsCol = $app.findCollectionByNameOrId('subscriptions')
            var newSub = new Record(subsCol)
            newSub.set('user', userId)
            newSub.set('status', 'active')
            if (planId) {
              newSub.set('plan', planId)
            }
            $app.save(newSub)
            subscriptionId = newSub.id
          }

          // Só agenda envio de e-mail e sync Brevo se ainda não estava pago
          if (!alreadyPaid && userEmail) {
            emailDataToSend = {
              userId: userId,
              userEmail: userEmail,
              userName: userName,
              oldTier: oldTier,
              tier: tier,
              planName: planName,
              subscriptionId: subscriptionId,
              paidAmount: paidAmount,
              contractEnd: contractEndStr,
            }
          }
        }
      } catch (postProcErr) {
        $app
          .logger()
          .error(
            '[ipag-webhook] Erro no pós-processamento da assinatura',
            'error',
            postProcErr.message,
          )
      }
    }
  } catch (dbErr) {
    $app.logger().error('[ipag-webhook] Erro ao salvar dados no banco', 'error', dbErr.message)
    return e.json(500, { error: 'Erro ao gravar dados do pagamento' })
  }

  // BLOCO 4 — compra avulsa de revista: dados para o e-mail de confirmação
  if (
    mappedStatus === 'paid' &&
    productType === 'magazine' &&
    userId &&
    record.getString('magazine_id') &&
    !alreadyPaid
  ) {
    try {
      var magUser = $app.findRecordById('users', userId)
      var mag = $app.findRecordById('magazines', record.getString('magazine_id'))
      var magTitle = String(mag.getString('title') || '').trim()
      if (magTitle && magUser.getString('email')) {
        magazineEmailData = {
          userEmail: magUser.getString('email'),
          userName: magUser.getString('name'),
          userId: userId,
          magazineId: record.getString('magazine_id'),
          title: magTitle,
          amount: record.getFloat('amount') || 0,
        }
      }
    } catch (magErr) {
      $app
        .logger()
        .error('[ipag-webhook] Erro ao montar e-mail de compra de revista', 'error', magErr.message)
    }
  }

  // BLOCO 5 — MENTORIA (Parte 2B): confirma a reserva do slot quando o
  // pagamento de mentoria vira 'paid'. Roda SOMENTE na primeira confirmação
  // (guarda alreadyPaid + claim de 30s em $app.store contra webhooks
  // concorrentes). Os e-mails de confirmação ao comprador e o aviso "Nova
  // venda" ao admin NÃO são enviados aqui: o hook on_mentorship_payment.js
  // dispara os dois a partir do save do status 'paid' (idempotente em
  // email_logs) — nenhum envio duplicado.
  // CONVENÇÃO JSVM: tudo inline — nenhuma referência a top-level.
  if (mappedStatus === 'paid' && productType === 'mentorship' && userId && !alreadyPaid) {
    try {
      var mentStore = $app.store()
      var mentGuardKey = 'mentor_paid_' + String(orderId)
      var mentGuard = mentStore.get(mentGuardKey)
      if (!mentGuard || Date.now() - mentGuard >= 30 * 1000) {
        mentStore.set(mentGuardKey, Date.now())

        var mentBooking = null
        try {
          mentBooking = $app.findFirstRecordByFilter(
            'mentorship_bookings',
            "payment = '" + String(orderId) + "'",
            '-created',
          )
        } catch (mentBkErr0) {
          mentBooking = null
        }

        if (mentBooking) {
          var mentBookingId = mentBooking.id
          var mentSlotId = String(mentBooking.getString('slot') || '')
          var mentStartAt = String(mentBooking.getString('start_at') || '')

          // A reserva de pagamento expirou? (janela de 30 min do booking)
          var mentExpired = false
          try {
            var mentExpires = String(mentBooking.getString('expires_at') || '')
            var mentExpiresMs = mentExpires ? Date.parse(mentExpires) : NaN
            mentExpired = isNaN(mentExpiresMs) || mentExpiresMs <= Date.now()
          } catch (_) {
            mentExpired = false
          }

          var mentSlot = null
          try {
            mentSlot = mentSlotId ? $app.findRecordById('mentorship_slots', mentSlotId) : null
          } catch (mentSlErr0) {
            mentSlot = null
          }

          // De quem é o slot AGORA? (pode ter sido recapturado por outra pessoa
          // depois que a reserva de 30 min expirou)
          var mentSlotDeOutro = false
          var mentSlotPodeVender = false
          if (mentSlot) {
            var mentSlotBooking = String(mentSlot.getString('booking') || '')
            var mentSlotStatus = String(mentSlot.getString('status') || '')
            if (mentSlotBooking === mentBookingId) {
              // o slot segue apontando para o NOSSO booking (reaplicar 'vendido'
              // é inofensivo — cobre reentrega com slot já marcado)
              mentSlotPodeVender = true
            } else if (mentSlotStatus === 'livre' || !mentSlotBooking) {
              mentSlotPodeVender = true
            } else if (mentSlotStatus === 'reservado') {
              // Reserva de outra pessoa: só é "de outro" se ainda estiver ATIVA;
              // reserva expirada/órfã é recapturável (mesma regra do reservar)
              var mentOutroAtivo = false
              try {
                var mentOutroBk = $app.findRecordById('mentorship_bookings', mentSlotBooking)
                var mentOutroExp = String(mentOutroBk.getString('expires_at') || '')
                var mentOutroExpMs = mentOutroExp ? Date.parse(mentOutroExp) : NaN
                mentOutroAtivo = !isNaN(mentOutroExpMs) && mentOutroExpMs > Date.now()
              } catch (_) {
                mentOutroAtivo = false
              }
              if (mentOutroAtivo) {
                mentSlotDeOutro = true
              } else {
                mentSlotPodeVender = true
              }
            } else {
              // 'vendido' para outro booking, ou 'bloqueado' pelo admin
              mentSlotDeOutro = true
            }
          }

          function mentVender() {
            if (mentSlot) {
              mentSlot.set('status', 'vendido')
              mentSlot.set('booking', mentBookingId)
              $app.save(mentSlot)
            }
            mentBooking.set('status', 'confirmado')
            try {
              mentBooking.set('notes', 'Pagamento confirmado — sessão garantida.')
            } catch (_) {}
            $app.save(mentBooking)
            console.log(
              '[ipag-webhook][mentorship] payment=' +
                orderId +
                ' => slot=' +
                mentSlotId +
                ' vendido, booking=' +
                mentBookingId +
                ' confirmado',
            )
            mentCriarLinkMeet()
          }

          // Cria o link Google Meet da sessão. IDEMPOTENTE: se a reserva já
          // tem google_event_id, NÃO recria o evento (webhook repetido apenas
          // garante status 'confirmado', feito acima). Em falha marca
          // link_status='erro_link' e grava log_integracao SEM tokens,
          // segredos ou headers de Authorization.
          function mentCriarLinkMeet() {
            var jaTemEvento = ''
            try {
              jaTemEvento = String(mentBooking.getString('google_event_id') || '').trim()
            } catch (_) {}
            if (jaTemEvento) {
              console.log(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' já tem google_event_id — Meet não recriado (idempotente)',
              )
              return
            }
            var sessao = {
              bookingId: mentBookingId,
              mentoradoNome: '',
              mentoradoEmail: '',
              mentorNome: '',
              mentorEmail: '',
              startIso: mentStartAt,
              endIso: String(mentBooking.getString('end_at') || ''),
            }
            try {
              var mentUserRec = $app.findRecordById('users', String(userId))
              try {
                sessao.mentoradoNome = String(mentUserRec.getString('name') || '')
              } catch (_) {}
              try {
                sessao.mentoradoEmail = String(mentUserRec.getString('email') || '').trim()
              } catch (_) {
                sessao.mentoradoEmail = String(mentUserRec.email() || '').trim()
              }
            } catch (mentUsErr2) {
              console.error(
                '[ipag-webhook][mentorship] usuário do pagamento não encontrado p/ Meet: ' +
                  mentUsErr2.message,
              )
            }
            try {
              var mentMentorId = String(mentBooking.getString('mentor') || '')
              if (mentMentorId) {
                var mentMentorRec = $app.findRecordById('mentors', mentMentorId)
                sessao.mentorNome = String(mentMentorRec.getString('name') || '')
                sessao.mentorEmail = String(mentMentorRec.getString('email') || '').trim()
              }
            } catch (mentMtrErr) {
              console.error(
                '[ipag-webhook][mentorship] mentor da reserva não encontrado p/ Meet: ' +
                  mentMtrErr.message,
              )
            }
            if (!sessao.startIso || !sessao.endIso) {
              console.error(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' sem start_at/end_at — Meet não criado',
              )
              try {
                mentBooking.set('link_status', 'erro_link')
                $app.save(mentBooking)
              } catch (stErr0) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar link_status: ' + stErr0.message,
                )
              }
              return
            }
            // JSVM: meetCriarEvento/meetLogAppend são top-level de OUTRO
            // arquivo (google_meet.js) e NÃO são visíveis dentro deste
            // callback ('meetCriarEvento is not defined'). Lógica INLINADA
            // abaixo — mesmo comportamento (token com cache em $app.store(),
            // POST com conferenceDataVersion=1, retry do hangoutLink, log de
            // auditoria limitado a 30 entradas, sem segredos em log).
            function mentMeetSpinSleep(ms) {
              var t0 = Date.now()
              while (Date.now() - t0 < ms) {
                // espera
              }
            }
            function mentMeetObterTokenGoogle() {
              var st = $app.store()
              try {
                var hit = st.get('google_meet_token')
                if (hit && hit.exp && hit.exp > Date.now() && hit.v) return hit.v
              } catch (_) {}
              var clientId = String(
                $secrets.get('GOOGLE_CLIENT_ID') || $os.getenv('GOOGLE_CLIENT_ID') || '',
              ).trim()
              var clientSecret = String(
                $secrets.get('GOOGLE_CLIENT_SECRET') || $os.getenv('GOOGLE_CLIENT_SECRET') || '',
              ).trim()
              var refreshToken = String(
                $secrets.get('GOOGLE_REFRESH_TOKEN') || $os.getenv('GOOGLE_REFRESH_TOKEN') || '',
              ).trim()
              if (!clientId || !clientSecret || !refreshToken) {
                console.error(
                  '[google-meet] credencial Google ausente (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN) — sem valor logado',
                )
                throw new Error('credenciais Google ausentes')
              }
              var tokenBody =
                'grant_type=' +
                encodeURIComponent('refresh_token') +
                '&client_id=' +
                encodeURIComponent(clientId) +
                '&client_secret=' +
                encodeURIComponent(clientSecret) +
                '&refresh_token=' +
                encodeURIComponent(refreshToken)
              var tokenRes = $http.send({
                url: 'https://oauth2.googleapis.com/token',
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: tokenBody,
                timeout: 15,
              })
              if (tokenRes.statusCode < 200 || tokenRes.statusCode >= 300) {
                throw new Error('token endpoint HTTP ' + tokenRes.statusCode)
              }
              var tok = tokenRes.json
              if (!tok || !tok.access_token) throw new Error('resposta de token sem access_token')
              var expiresIn = Number(tok.expires_in) || 3600
              try {
                st.set('google_meet_token', {
                  v: String(tok.access_token),
                  exp: Date.now() + (expiresIn - 300) * 1000,
                })
              } catch (_) {}
              return String(tok.access_token)
            }
            function mentMeetToRfc3339(v) {
              var s = String(v || '').trim()
              if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) {
                return s.replace(' ', 'T')
              }
              return s
            }
            function mentMeetCriarEvento(sess) {
              try {
                var calendarId = String(
                  $secrets.get('GOOGLE_CALENDAR_ID') ||
                    $os.getenv('GOOGLE_CALENDAR_ID') ||
                    'primary',
                ).trim()
                var token = mentMeetObterTokenGoogle()
                var attendees = []
                if (sess.mentorEmail) attendees.push({ email: sess.mentorEmail })
                if (sess.mentoradoEmail) attendees.push({ email: sess.mentoradoEmail })
                var evento = {
                  summary: 'Mentoria Educação SST — ' + String(sess.mentoradoNome || 'Mentorado'),
                  description:
                    'Sessão de mentoria da plataforma Educação SST.\n\n' +
                    'Mentor: ' +
                    (sess.mentorNome || '—') +
                    '\n' +
                    'Mentorado: ' +
                    (sess.mentoradoNome || '—') +
                    '\n' +
                    'Duração: 60 minutos\n' +
                    'Plataforma: https://www.educacaosst.com.br',
                  start: {
                    dateTime: mentMeetToRfc3339(sess.startIso),
                    timeZone: 'America/Sao_Paulo',
                  },
                  end: { dateTime: mentMeetToRfc3339(sess.endIso), timeZone: 'America/Sao_Paulo' },
                  attendees: attendees,
                  conferenceData: {
                    createRequest: {
                      requestId: String(sess.bookingId),
                      conferenceSolutionKey: { type: 'hangoutsMeet' },
                    },
                  },
                  guestsCanInviteOthers: false,
                  guestsCanSeeOtherGuests: true,
                }
                // sendUpdates configurável (default 'all'): o teste [TESTE]
                // usa 'none' para não disparar convite real de agenda.
                var sendUpdates = String(sess.sendUpdates || 'all')
                var evUrl =
                  'https://www.googleapis.com/calendar/v3/calendars/' +
                  encodeURIComponent(calendarId) +
                  '/events?conferenceDataVersion=1&sendUpdates=' +
                  encodeURIComponent(sendUpdates)
                var evRes = $http.send({
                  url: evUrl,
                  method: 'POST',
                  headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                  body: JSON.stringify(evento),
                  timeout: 20,
                })
                if (evRes.statusCode < 200 || evRes.statusCode >= 300) {
                  return { ok: false, erro: 'calendar events HTTP ' + evRes.statusCode }
                }
                var data = evRes.json || {}
                var meetLink = String(data.hangoutLink || '')
                // Se a conferência não veio pronta, busca o evento de novo (até 3x, 3s).
                var tent = 0
                while (!meetLink && data.id && tent < 3) {
                  mentMeetSpinSleep(3000)
                  tent++
                  try {
                    var g = $http.send({
                      url:
                        'https://www.googleapis.com/calendar/v3/calendars/' +
                        encodeURIComponent(calendarId) +
                        '/events/' +
                        encodeURIComponent(data.id),
                      method: 'GET',
                      headers: { Authorization: 'Bearer ' + token },
                      timeout: 15,
                    })
                    if (g.statusCode >= 200 && g.statusCode < 300) {
                      var gd = g.json || {}
                      if (gd.hangoutLink) {
                        meetLink = String(gd.hangoutLink)
                        if (gd.htmlLink) data.htmlLink = gd.htmlLink
                      }
                    }
                  } catch (_) {}
                }
                return {
                  ok: true,
                  eventId: String(data.id || ''),
                  meetLink: meetLink,
                  htmlLink: String(data.htmlLink || ''),
                }
              } catch (evErr) {
                var evMsg = String(evErr && evErr.message ? evErr.message : evErr)
                return { ok: false, erro: evMsg }
              }
            }
            function mentMeetLogAppend(rec, entrada) {
              try {
                var atual = []
                try {
                  var raw = String(rec.getString('log_integracao') || '').trim()
                  if (raw !== '' && raw !== '[]' && raw !== 'null') {
                    var parsed = JSON.parse(raw)
                    if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
                  }
                } catch (_) {
                  atual = []
                }
                atual.push(entrada)
                while (atual.length > 30) atual.shift()
                try {
                  rec.set('log_integracao', atual)
                } catch (setArrErr) {
                  rec.set('log_integracao', JSON.stringify(atual))
                }
              } catch (lgErr) {
                console.error('[google-meet] falha ao registrar log_integracao: ' + lgErr.message)
              }
            }
            var resultadoMeet = mentMeetCriarEvento(sessao)
            if (resultadoMeet && resultadoMeet.ok) {
              try {
                mentBooking.set('meet_link', String(resultadoMeet.meetLink || ''))
                mentBooking.set('google_event_id', String(resultadoMeet.eventId || ''))
                mentBooking.set('event_html_link', String(resultadoMeet.htmlLink || ''))
                mentBooking.set('link_status', 'ok')
                mentBooking.set('meet_tentativas', 1)
                try {
                  mentBooking.set(
                    'notes',
                    'Pagamento confirmado — sessão garantida. Link da reunião gerado automaticamente.',
                  )
                } catch (_) {}
                $app.save(mentBooking)
                console.log(
                  '[ipag-webhook][mentorship] booking=' +
                    mentBookingId +
                    ' Meet criado (event=' +
                    String(resultadoMeet.eventId || '') +
                    (resultadoMeet.meetLink ? ', link ok' : ', SEM hangoutLink') +
                    ')',
                )
                // E-mails de confirmação (mentorado + mentor) — idempotentes
                // pela flag email_confirmacao_enviado. Disparam SÓ quando o
                // link do Meet foi gerado (link_status='ok').
                // JSVM: a lógica dos e-mails é INLINADA aqui — funções de
                // mentorship_email_lib.js NÃO são visíveis dentro do callback
                // (causa do "is not defined" de rounds anteriores).
                var mentResEmails = { ok: false, okMentorado: false, okMentor: false }
                try {
                  var mentEmailFont = 'Arial,Helvetica,sans-serif'
                  var mentEmailMuted = '#64748b'
                  var mentEmailBorder = '#e2e8f0'
                  var mentEmailAccent = '#2E9E6D'
                  var mentEmailLogoUrl = 'https://www.educacaosst.com.br/icon-192.png'
                  var mentEmailSiteUrl = 'https://www.educacaosst.com.br'
                  var mentEmailContact = 'assinante@educacaosst.com.br'
                  var mentEmailMeses = [
                    'janeiro',
                    'fevereiro',
                    'março',
                    'abril',
                    'maio',
                    'junho',
                    'julho',
                    'agosto',
                    'setembro',
                    'outubro',
                    'novembro',
                    'dezembro',
                  ]
                  var mentEmailDias = [
                    'domingo',
                    'segunda-feira',
                    'terça-feira',
                    'quarta-feira',
                    'quinta-feira',
                    'sexta-feira',
                    'sábado',
                  ]
                  function mentEmailEscape(value) {
                    return String(value == null ? '' : value)
                      .replace(/&/g, '&amp;')
                      .replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;')
                      .replace(/"/g, '&quot;')
                      .replace(/'/g, '&#39;')
                  }
                  function mentEmailToSp(d) {
                    return new Date(d.getTime() + d.getTimezoneOffset() * 60000 - 3 * 3600000)
                  }
                  function mentEmailParse(v) {
                    var d = v instanceof Date ? v : new Date(String(v || '').trim())
                    return isNaN(d.getTime()) ? null : d
                  }
                  function mentEmailDataHoraLonga(v) {
                    var d = mentEmailParse(v)
                    if (!d) return mentEmailEscape(String(v || '—'))
                    var sp = mentEmailToSp(d)
                    var dd = String(sp.getDate()).padStart(2, '0')
                    var hh = String(sp.getHours()).padStart(2, '0')
                    var mi = String(sp.getMinutes()).padStart(2, '0')
                    return (
                      mentEmailDias[sp.getDay()] +
                      ', ' +
                      dd +
                      ' de ' +
                      mentEmailMeses[sp.getMonth()] +
                      ' de ' +
                      sp.getFullYear() +
                      ' às ' +
                      hh +
                      ':' +
                      mi +
                      ' (horário de Brasília)'
                    )
                  }
                  function mentEmailDataCurta(v) {
                    var d = mentEmailParse(v)
                    if (!d) return mentEmailEscape(String(v || '—'))
                    var sp = mentEmailToSp(d)
                    var dd = String(sp.getDate()).padStart(2, '0')
                    var mm = String(sp.getMonth() + 1).padStart(2, '0')
                    return dd + '/' + mm + '/' + sp.getFullYear()
                  }
                  function mentEmailLogoHeader() {
                    return (
                      '<img src="' +
                      mentEmailLogoUrl +
                      '" alt="Educação SST" width="48" height="48" ' +
                      'style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
                      '<p style="margin:0;font-family:' +
                      mentEmailFont +
                      ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
                      '<p style="margin:4px 0 0;font-family:' +
                      mentEmailFont +
                      ';font-size:11px;color:#94a3b8;letter-spacing:1.5px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>'
                    )
                  }
                  function mentEmailButton(href, label) {
                    var bg = '#facc15'
                    var tc = '#0f172a'
                    var safeHref = mentEmailEscape(href || mentEmailSiteUrl)
                    var safeLabel = mentEmailEscape(label || 'Acessar')
                    var vml =
                      '<!--[if mso]>' +
                      '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
                      safeHref +
                      '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
                      bg +
                      '">' +
                      '<w:anchorlock />' +
                      '<center style="color:' +
                      tc +
                      ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
                      safeLabel +
                      '</center></v:roundrect><![endif]-->'
                    var html =
                      '<!--[if !mso]><!-->' +
                      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">' +
                      '<tr><td align="center" bgcolor="' +
                      bg +
                      '" style="background-color:' +
                      bg +
                      ';border-radius:10px;">' +
                      '<a href="' +
                      safeHref +
                      '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
                      mentEmailFont +
                      ';font-size:17px;font-weight:bold;color:' +
                      tc +
                      ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
                      safeLabel +
                      '</a></td></tr></table><!--<![endif]-->'
                    return vml + html
                  }
                  function mentEmailSummaryTable(rows) {
                    var list = rows || []
                    var body = ''
                    for (var i = 0; i < list.length; i++) {
                      var borderBottom =
                        i === list.length - 1 ? 'none' : '1px solid ' + mentEmailBorder
                      body +=
                        '<tr>' +
                        '<td style="padding:10px 16px;font-family:' +
                        mentEmailFont +
                        ';font-size:14px;color:#334155;border-bottom:' +
                        borderBottom +
                        ';text-align:left;">' +
                        mentEmailEscape(list[i].label) +
                        '</td>' +
                        '<td align="right" style="padding:10px 16px;font-family:' +
                        mentEmailFont +
                        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:' +
                        borderBottom +
                        ';text-align:right;">' +
                        mentEmailEscape(list[i].value) +
                        '</td></tr>'
                    }
                    return (
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid ' +
                      mentEmailBorder +
                      ';border-radius:12px;border-collapse:separate;">' +
                      body +
                      '</table>'
                    )
                  }
                  function mentEmailFooter() {
                    var year = new Date().getFullYear()
                    return (
                      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#f8fafc;border-radius:12px;margin-top:16px;">' +
                      '<tr><td align="center" style="padding:28px 40px;font-family:' +
                      mentEmailFont +
                      ';">' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      mentEmailMuted +
                      ';line-height:18px;">Educação SST LTDA — CNPJ 56.009.540/0001-90</p>' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      mentEmailMuted +
                      ';line-height:18px;">Dúvidas? Fale com a gente: <a href="mailto:' +
                      mentEmailContact +
                      '" style="color:#334155;text-decoration:underline;">' +
                      mentEmailContact +
                      '</a></p>' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      mentEmailMuted +
                      ';line-height:18px;"><a href="' +
                      mentEmailSiteUrl +
                      '/privacidade" style="color:#334155;text-decoration:underline;">Política de Privacidade</a></p>' +
                      '<p style="margin:0;font-size:11px;color:#94a3b8;">© ' +
                      year +
                      ' Educação SST — Todos os direitos reservados.</p>' +
                      '</td></tr></table>'
                    )
                  }
                  function mentEmailShell(opts) {
                    opts = opts || {}
                    var summary =
                      opts.summaryRows && opts.summaryRows.length
                        ? mentEmailSummaryTable(opts.summaryRows)
                        : ''
                    var html =
                      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
                      '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
                      '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
                      '<meta name="viewport" content="width=device-width,initial-scale=1.0" />' +
                      '<title>Educação SST</title></head>' +
                      '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
                      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
                      '<tr><td style="height:6px;background-color:' +
                      mentEmailAccent +
                      ';font-size:0;line-height:0;">&nbsp;</td></tr>' +
                      '<tr><td align="center" style="padding:32px 40px 8px;">' +
                      mentEmailLogoHeader() +
                      '</td></tr>' +
                      '<tr><td align="center" style="padding:16px 40px 0;">' +
                      '<span style="display:inline-block;padding:8px 24px;background-color:#D1FAE5;border-radius:50px;font-family:' +
                      mentEmailFont +
                      ';font-size:13px;font-weight:bold;color:#065F46;letter-spacing:1px;">' +
                      mentEmailEscape(opts.badgeText || '') +
                      '</span></td></tr>' +
                      '<tr><td align="center" style="padding:24px 40px 0;">' +
                      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
                      '<td align="center" width="72" height="72" bgcolor="#D1FAE5" style="width:72px;height:72px;border-radius:36px;font-size:34px;font-family:' +
                      mentEmailFont +
                      ';text-align:center;">' +
                      (opts.iconChar || '✓') +
                      '</td></tr></table></td></tr>' +
                      '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
                      mentEmailFont +
                      ';">' +
                      '<h2 style="margin:0;font-size:26px;line-height:32px;color:#1e293b;font-weight:bold;">' +
                      mentEmailEscape(opts.heading || '') +
                      '</h2></td></tr>' +
                      '<tr><td style="padding:20px 40px 0;font-family:' +
                      mentEmailFont +
                      ';font-size:16px;line-height:26px;color:#334155;">' +
                      '<p style="margin:0 0 16px;">Olá <strong>' +
                      mentEmailEscape(opts.userName || '') +
                      '</strong>,</p>' +
                      (opts.messageHtml || '') +
                      '</td></tr>' +
                      (summary
                        ? '<tr><td style="padding:24px 40px 0;">' + summary + '</td></tr>'
                        : '') +
                      (opts.ctaHref
                        ? '<tr><td align="center" style="padding:32px 40px 8px;">' +
                          mentEmailButton(opts.ctaHref, opts.ctaLabel || 'Entrar na mentoria') +
                          '</td></tr>'
                        : '') +
                      (opts.footerNote
                        ? '<tr><td style="padding:16px 40px 32px;font-family:' +
                          mentEmailFont +
                          ';font-size:14px;line-height:22px;color:' +
                          mentEmailMuted +
                          ';border-top:1px solid ' +
                          mentEmailBorder +
                          ';"><p style="margin:16px 0 0;">' +
                          mentEmailEscape(opts.footerNote) +
                          '</p></td></tr>'
                        : '<tr><td style="padding:16px 40px 32px;font-size:0;line-height:0;">&nbsp;</td></tr>') +
                      '</table>' +
                      mentEmailFooter() +
                      '</td></tr></table></body></html>'
                    return html
                  }
                  function mentEmailOrientacoes() {
                    return (
                      '<p style="margin:0 0 8px;font-weight:bold;">Antes da sessão:</p>' +
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
                      '<tr><td style="padding:0 0 6px;font-family:' +
                      mentEmailFont +
                      ';font-size:14px;line-height:22px;color:#334155;">• Teste sua câmera e seu microfone antes de entrar;</td></tr>' +
                      '<tr><td style="padding:0 0 6px;font-family:' +
                      mentEmailFont +
                      ';font-size:14px;line-height:22px;color:#334155;">• Entre no link 5 minutos antes do horário marcado;</td></tr>' +
                      '<tr><td style="padding:0;font-family:' +
                      mentEmailFont +
                      ';font-size:14px;line-height:22px;color:#334155;">• Escolha um ambiente silencioso, sem interrupções.</td></tr>' +
                      '</table>'
                    )
                  }
                  function mentEmailOpcoesMentorado(o, badgeText, iconChar, heading, intro) {
                    return {
                      badgeText: badgeText,
                      iconChar: iconChar,
                      heading: heading,
                      userName: o.mentoradoNome || 'Mentorado',
                      messageHtml:
                        '<p style="margin:0 0 16px;">' +
                        intro +
                        '</p>' +
                        '<p style="margin:0 0 16px;"><strong>Sessão:</strong> ' +
                        (o.mentorshipTitulo ? mentEmailEscape(o.mentorshipTitulo) + ' — ' : '') +
                        '60 minutos de mentoria individual com <strong>' +
                        mentEmailEscape(o.mentorNome || 'seu mentor') +
                        '</strong>.</p>' +
                        mentEmailOrientacoes(),
                      summaryRows: [
                        { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
                        { label: 'Duração', value: '60 minutos' },
                        { label: 'Mentor(a)', value: o.mentorNome || '—' },
                        { label: 'Link da reunião', value: o.meetLink },
                      ],
                      ctaHref: o.meetLink,
                      ctaLabel: 'Entrar na mentoria',
                      footerNote:
                        'Política de reagendamento: até 24h antes da sessão, pelo painel da plataforma (Minhas Mentorias). ' +
                        'Após esse prazo, a sessão ocorre no horário marcado.',
                    }
                  }
                  function mentEmailOpcoesMentor(o, badgeText, iconChar, heading, intro) {
                    return {
                      badgeText: badgeText,
                      iconChar: iconChar,
                      heading: heading,
                      userName: o.mentorNome || 'Mentor(a)',
                      messageHtml:
                        '<p style="margin:0 0 16px;">' +
                        intro +
                        '</p>' +
                        '<p style="margin:0 0 16px;">Duração da sessão: <strong>60 minutos</strong>.</p>',
                      summaryRows: [
                        { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
                        { label: 'Mentorado(a)', value: o.mentoradoNome || '—' },
                        { label: 'E-mail do mentorado(a)', value: o.mentoradoEmail || '—' },
                        { label: 'Link da reunião (Meet)', value: o.meetLink },
                      ],
                      ctaHref: o.meetLink,
                      ctaLabel: 'Entrar na mentoria',
                    }
                  }
                  function mentEmailEnviarBrevo(toEmail, toName, subject, html) {
                    var brevoKey = String(
                      $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
                    ).trim()
                    if (!brevoKey) {
                      console.error('[mentorship-email] BREVO_API_KEY ausente — e-mail não enviado')
                      return { ok: false, erro: 'BREVO_API_KEY ausente' }
                    }
                    var res = $http.send({
                      url: 'https://api.brevo.com/v3/smtp/email',
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'api-key': brevoKey,
                        Accept: 'application/json',
                      },
                      body: JSON.stringify({
                        sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
                        to: [{ email: toEmail, name: toName || '' }],
                        subject: subject,
                        htmlContent: html,
                      }),
                      timeout: 30,
                    })
                    var ok = res.statusCode >= 200 && res.statusCode < 300
                    if (!ok) {
                      console.error(
                        '[mentorship-email] Brevo HTTP ' +
                          res.statusCode +
                          ' para ' +
                          String(toEmail),
                      )
                    }
                    return {
                      ok: ok,
                      status: res.statusCode,
                      erro: ok ? '' : 'HTTP ' + res.statusCode,
                    }
                  }
                  function mentEmailLogar(tipo, toEmail, toName, sent, userRel, errMsg) {
                    try {
                      var col = $app.findCollectionByNameOrId('email_logs')
                      var log = new Record(col)
                      log.set('recipient_email', String(toEmail || ''))
                      log.set('recipient_name', String(toName || ''))
                      log.set('email_type', tipo)
                      log.set('sent', !!sent)
                      if (sent) log.set('sent_at', new Date().toISOString())
                      log.set('error_message', sent ? '' : String(errMsg || 'erro desconhecido'))
                      if (userRel) log.set('user', userRel)
                      $app.save(log)
                    } catch (logErr) {
                      console.error(
                        '[mentorship-email] falha ao gravar email_logs: ' + logErr.message,
                      )
                    }
                  }
                  function mentEmailLogIntegracao(booking, entrada) {
                    try {
                      var atual = []
                      var raw = String(booking.getString('log_integracao') || '').trim()
                      if (raw !== '' && raw !== '[]' && raw !== 'null') {
                        var parsed = JSON.parse(raw)
                        if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
                      }
                      atual.push(entrada)
                      while (atual.length > 30) atual.shift()
                      try {
                        booking.set('log_integracao', atual)
                      } catch (setArrErr) {
                        booking.set('log_integracao', JSON.stringify(atual))
                      }
                      $app.save(booking)
                    } catch (lgErr) {
                      console.error(
                        '[mentorship-email] falha ao gravar log_integracao: ' + lgErr.message,
                      )
                    }
                  }
                  function mentEmailMontarOpcoes(booking) {
                    var o = {
                      mentoradoNome: '',
                      mentoradoEmail: '',
                      mentorNome: '',
                      mentorEmail: '',
                      mentorshipTitulo: '',
                      startAt: String(booking.getString('start_at') || ''),
                      meetLink: String(booking.getString('meet_link') || ''),
                      bookingId: String(booking.id || ''),
                    }
                    var userId = String(booking.getString('user') || '')
                    if (userId) {
                      try {
                        var u = $app.findRecordById('users', userId)
                        try {
                          o.mentoradoNome = String(u.getString('name') || '')
                        } catch (_) {}
                        try {
                          o.mentoradoEmail = String(u.getString('email') || '').trim()
                        } catch (_) {
                          o.mentoradoEmail = String(u.email() || '').trim()
                        }
                      } catch (uErr) {
                        console.error('[mentorship-email] usuário não encontrado: ' + userId)
                      }
                    }
                    var mentorId = String(booking.getString('mentor') || '')
                    if (mentorId) {
                      try {
                        var m = $app.findRecordById('mentors', mentorId)
                        o.mentorNome = String(m.getString('name') || '')
                        o.mentorEmail = String(m.getString('email') || '').trim()
                      } catch (mErr) {
                        console.error('[mentorship-email] mentor não encontrado: ' + mentorId)
                      }
                    }
                    var msId = String(booking.getString('mentorship') || '')
                    if (msId) {
                      try {
                        o.mentorshipTitulo = String(
                          $app.findRecordById('mentorships', msId).getString('title') || '',
                        )
                      } catch (msErr) {
                        console.error('[mentorship-email] mentorship não encontrado: ' + msId)
                      }
                    }
                    return o
                  }
                  function mentEmailsConfirmacao(booking) {
                    var bookingId = String(booking.id || '')
                    try {
                      if (booking.getBool('email_confirmacao_enviado')) {
                        console.log(
                          '[mentorship-email] confirmação já enviada p/ booking=' + bookingId,
                        )
                        return { ok: true, okMentorado: true, okMentor: true, jaEnviado: true }
                      }
                    } catch (_) {}
                    if (String(booking.getString('link_status') || '') !== 'ok') {
                      console.error(
                        '[mentorship-email] confirmação NÃO enviada (link_status != ok): booking=' +
                          bookingId,
                      )
                      return {
                        ok: false,
                        okMentorado: false,
                        okMentor: false,
                        erro: 'link_status != ok',
                      }
                    }
                    var o = mentEmailMontarOpcoes(booking)
                    if (!o.meetLink) {
                      console.error(
                        '[mentorship-email] confirmação sem meet_link: booking=' + bookingId,
                      )
                      return {
                        ok: false,
                        okMentorado: false,
                        okMentor: false,
                        erro: 'sem meet_link',
                      }
                    }
                    var userRel = String(booking.getString('user') || '')
                    var okMentorado = false
                    var okMentor = false
                    if (o.mentoradoEmail) {
                      try {
                        var htmlM = mentEmailShell(
                          mentEmailOpcoesMentorado(
                            o,
                            'MENTORIA CONFIRMADA',
                            '📅',
                            'Sua mentoria está confirmada!',
                            'O pagamento foi confirmado e o link da sua sessão já está pronto. Confira os detalhes:',
                          ),
                        )
                        var rM = mentEmailEnviarBrevo(
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          'Sua mentoria está confirmada — ' +
                            mentEmailDataCurta(o.startAt) +
                            ' — Educação SST',
                          htmlM,
                        )
                        okMentorado = rM.ok
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          rM.ok,
                          userRel,
                          rM.erro,
                        )
                      } catch (eM) {
                        console.error(
                          '[mentorship-email] erro confirmação mentorado: ' + eM.message,
                        )
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          false,
                          userRel,
                          eM.message,
                        )
                      }
                    } else {
                      console.error(
                        '[mentorship-email] booking=' + bookingId + ' sem e-mail do mentorado',
                      )
                    }
                    if (o.mentorEmail) {
                      try {
                        var htmlT = mentEmailShell(
                          mentEmailOpcoesMentor(
                            o,
                            'NOVA SESSÃO CONFIRMADA',
                            '📅',
                            'Nova mentoria confirmada',
                            'Uma nova sessão de mentoria foi confirmada, com o pagamento já aprovado. Detalhes:',
                          ),
                        )
                        var rT = mentEmailEnviarBrevo(
                          o.mentorEmail,
                          o.mentorNome,
                          'Nova mentoria confirmada — ' +
                            mentEmailDataCurta(o.startAt) +
                            ' — Educação SST',
                          htmlT,
                        )
                        okMentor = rT.ok
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentorEmail,
                          o.mentorNome,
                          rT.ok,
                          userRel,
                          rT.erro,
                        )
                      } catch (eT) {
                        console.error('[mentorship-email] erro confirmação mentor: ' + eT.message)
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentorEmail,
                          o.mentorNome,
                          false,
                          userRel,
                          eT.message,
                        )
                      }
                    } else {
                      okMentor = true
                      console.log(
                        '[mentorship-email] booking=' +
                          bookingId +
                          ' mentor sem e-mail — confirmação dispensada',
                      )
                    }
                    var ambosOk = okMentorado && okMentor
                    if (ambosOk) {
                      try {
                        booking.set('email_confirmacao_enviado', true)
                        $app.save(booking)
                        console.log(
                          '[mentorship-email] confirmação enviada (mentorado+mentor) p/ booking=' +
                            bookingId,
                        )
                      } catch (flagErr) {
                        console.error(
                          '[mentorship-email] falha ao gravar email_confirmacao_enviado: ' +
                            flagErr.message,
                        )
                      }
                    } else {
                      mentEmailLogIntegracao(booking, {
                        ts: new Date().toISOString(),
                        origem: 'ipag_webhook',
                        acao: 'email_confirmacao',
                        resultado: 'erro',
                        erro:
                          'mentorado=' +
                          (okMentorado ? 'ok' : 'falha') +
                          ', mentor=' +
                          (okMentor ? 'ok' : 'falha'),
                      })
                    }
                    return { ok: ambosOk, okMentorado: okMentorado, okMentor: okMentor }
                  }
                  mentResEmails = mentEmailsConfirmacao(mentBooking)
                } catch (mentEmailErr) {
                  console.error(
                    '[ipag-webhook][mentorship] erro no envio de confirmações: ' +
                      (mentEmailErr && mentEmailErr.message ? mentEmailErr.message : mentEmailErr),
                  )
                }
                console.log(
                  '[ipag-webhook][mentorship] confirmação email mentorado=' +
                    (mentResEmails.okMentorado ? 'ok' : 'falha') +
                    ', mentor=' +
                    (mentResEmails.okMentor ? 'ok' : 'falha') +
                    (mentResEmails.jaEnviado ? ' (já enviado antes)' : ''),
                )
              } catch (saveMeetErr) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar Meet na reserva: ' +
                    saveMeetErr.message,
                )
              }
            } else {
              var mentErroMsg = String((resultadoMeet && resultadoMeet.erro) || 'erro desconhecido')
              console.error(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' FALHA ao criar Meet: ' +
                  mentErroMsg,
              )
              try {
                mentBooking.set('link_status', 'erro_link')
                $app.save(mentBooking)
              } catch (stErr1) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar link_status: ' + stErr1.message,
                )
              }
              var entradaLog = {
                ts: new Date().toISOString(),
                origem: 'ipag_webhook',
                acao: 'criar_meet',
                resultado: 'erro',
                erro: mentErroMsg,
              }
              try {
                mentMeetLogAppend(mentBooking, entradaLog)
              } catch (lgErr0) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar log_integracao: ' + lgErr0.message,
                )
              }
            }
          }

          if (!mentExpired) {
            // RAMO (a): booking 'reservado' deste pagamento, dentro da janela
            // de 30 min => slot 'vendido' + booking 'confirmado'
            mentVender()
          } else if (mentSlotDeOutro) {
            // RAMO (b): expirou e o horário já é de OUTRA pessoa (ou foi
            // bloqueado) => NÃO mexe no slot; marca reembolso e avisa o admin
            try {
              record.set('refund_flag', true)
              $app.save(record)
            } catch (mentRfErr) {
              console.error(
                '[ipag-webhook][mentorship] falha ao marcar refund_flag: ' + mentRfErr.message,
              )
            }

            // Idempotência do e-mail: um refund_alert por pagamento
            var mentJaAvisado = false
            try {
              var mentPaymentCreated = String(record.getString('created') || '')
              var mentLogFilter =
                "email_type = 'refund_alert' && user = '" +
                String(userId) +
                "'" +
                (mentPaymentCreated ? " && created >= '" + mentPaymentCreated + "'" : '')
              mentJaAvisado =
                $app.findRecordsByFilter('email_logs', mentLogFilter, '', 1, 0).length > 0
            } catch (_) {
              mentJaAvisado = false
            }

            if (!mentJaAvisado) {
              var mentUserName = ''
              var mentUserEmail = ''
              try {
                var mentUser = $app.findRecordById('users', String(userId))
                mentUserName = String(mentUser.getString('name') || '')
                try {
                  mentUserEmail = String(mentUser.getString('email') || '').trim()
                } catch (_) {
                  mentUserEmail = String(mentUser.email() || '').trim()
                }
              } catch (mentUsErr) {
                console.error(
                  '[ipag-webhook][mentorship] usuário não encontrado p/ reembolso: ' +
                    mentUsErr.message,
                )
              }

              var mentValor = 0
              try {
                mentValor = Number(record.getFloat('amount')) || 0
              } catch (_) {}
              var mentValorTxt = 'R$ ' + mentValor.toFixed(2).replace('.', ',')

              var mentHorario = mentStartAt || 'não informado'
              try {
                var mentDMs = Date.parse(mentStartAt)
                if (!isNaN(mentDMs)) {
                  var mentIso = new Date(mentDMs - 3 * 3600000).toISOString()
                  var mentP = mentIso.substring(0, 16).replace('T', ' ')
                  mentHorario =
                    mentP.substring(8, 10) +
                    '/' +
                    mentP.substring(5, 7) +
                    '/' +
                    mentP.substring(0, 4) +
                    ' às ' +
                    mentP.substring(11, 16)
                }
              } catch (_) {}

              var mentTitulo = ''
              try {
                var mentMsId = String(mentBooking.getString('mentorship') || '')
                if (mentMsId) {
                  mentTitulo = String(
                    $app.findRecordById('mentorships', mentMsId).getString('title') || '',
                  )
                }
              } catch (_) {}

              var mentBrevoKey = String(
                $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
              ).trim()
              if (!mentBrevoKey) {
                console.error(
                  '[ipag-webhook][mentorship] BREVO_API_KEY ausente — reembolso não avisado',
                )
              } else {
                var mentSent = false
                var mentErrMsg = ''
                try {
                  var mentRes = $http.send({
                    url: 'https://api.brevo.com/v3/smtp/email',
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'api-key': mentBrevoKey,
                      Accept: 'application/json',
                    },
                    body: JSON.stringify({
                      sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
                      to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
                      subject: 'Reembolso necessário — mentoria',
                      htmlContent:
                        '<p>Um pagamento de mentoria foi confirmado, mas o horário escolhido não pôde ser garantido — o slot já havia sido reservado/vendido para outra pessoa após a expiração da reserva original (30 min).</p>' +
                        '<p><strong>Comprador:</strong> ' +
                        (mentUserName || '—') +
                        (mentUserEmail ? ' (' + mentUserEmail + ')' : '') +
                        '</p>' +
                        '<p><strong>Valor a reembolsar:</strong> ' +
                        mentValorTxt +
                        '</p>' +
                        '<p><strong>Horário:</strong> ' +
                        mentHorario +
                        '</p>' +
                        (mentTitulo ? '<p><strong>Mentoria:</strong> ' + mentTitulo + '</p>' : '') +
                        '<p><strong>Pagamento (order_id):</strong> ' +
                        String(orderId) +
                        '</p>' +
                        '<p>O pagamento foi marcado para reembolso no painel (refund_flag). Nenhum horário foi alterado.</p>',
                    }),
                    timeout: 15,
                  })
                  mentSent = mentRes.statusCode >= 200 && mentRes.statusCode < 300
                  if (!mentSent) {
                    mentErrMsg =
                      'HTTP ' +
                      mentRes.statusCode +
                      ': ' +
                      (mentRes.body
                        ? String.fromCharCode.apply(null, new Uint8Array(mentRes.body))
                        : 'sem corpo')
                  }
                } catch (mentMailErr) {
                  mentErrMsg = mentMailErr.message
                }
                try {
                  var mentLogsCol = $app.findCollectionByNameOrId('email_logs')
                  var mentLog = new Record(mentLogsCol)
                  mentLog.set('recipient_email', 'mateus@educacaosst.com.br')
                  mentLog.set('recipient_name', 'Mateus')
                  mentLog.set('email_type', 'refund_alert')
                  mentLog.set('sent', mentSent)
                  if (mentSent) mentLog.set('sent_at', new Date().toISOString())
                  mentLog.set('error_message', mentErrMsg)
                  mentLog.set('user', String(userId))
                  $app.save(mentLog)
                } catch (mentLogErr) {
                  console.error(
                    '[ipag-webhook][mentorship] falha ao gravar email_log de reembolso: ' +
                      mentLogErr.message,
                  )
                }
                console.log(
                  '[ipag-webhook][mentorship] reembolso ' +
                    (mentSent ? 'avisado ao admin' : 'FALHOU ao avisar: ' + mentErrMsg) +
                    ' (payment=' +
                    orderId +
                    ')',
                )
              }
            } else {
              console.log(
                '[ipag-webhook][mentorship] refund_alert já enviado para payment=' + orderId,
              )
            }
          } else if (mentSlotPodeVender) {
            // RAMO (c): expirou mas o slot segue livre (ou preso a reserva
            // expirada/órfã, que é recapturável) => vende normalmente
            mentVender()
          } else {
            console.error(
              '[ipag-webhook][mentorship] payment=' +
                orderId +
                ': slot ' +
                (mentSlotId || 'indefinido') +
                ' indisponível para confirmação — revisão manual necessária',
            )
          }
        } else {
          console.error(
            '[ipag-webhook][mentorship] payment=' +
              orderId +
              ' sem booking vinculado — revisão manual necessária',
          )
        }
      }
    } catch (mentBlockErr) {
      console.error(
        '[ipag-webhook][mentorship] erro no bloco de mentoria: ' +
          (mentBlockErr && mentBlockErr.message ? mentBlockErr.message : mentBlockErr),
      )
    }
  }

  var tDbEnd = Date.now() - tDbStart
  console.log('[ipag-webhook] timing db_updates=' + tDbEnd + 'ms')

  // META CAPI — evento Purchase no servidor, UMA vez por pedido (flag capi_sent).
  // Só na primeira confirmação (!alreadyPaid). Falha do Facebook só loga e NÃO
  // interrompe o processamento. CONVENÇÃO JSVM: tudo inline no callback.
  if (mappedStatus === 'paid' && !alreadyPaid && !record.getBool('capi_sent')) {
    var capiTried = false
    try {
      var capiToken = String(
        $secrets.get('META_CAPI_TOKEN') || $os.getenv('META_CAPI_TOKEN') || '',
      ).trim()
      if (!capiToken) {
        console.error(
          '[meta-capi] META_CAPI_TOKEN ausente — Purchase não enviado, order=' + orderId,
        )
      } else {
        capiTried = true
        var capiUser = null
        try {
          capiUser = $app.findRecordById('users', String(userId))
        } catch (capiUsErr) {
          capiUser = null
        }
        // Normalização antes do SHA-256 (regras da Meta)
        var capiEmail = capiUser
          ? String(capiUser.getString('email') || '')
              .trim()
              .toLowerCase()
          : ''
        var capiPhone = capiUser ? String(capiUser.getString('phone') || '').replace(/\D/g, '') : ''
        if (capiPhone && (capiPhone.length === 10 || capiPhone.length === 11)) {
          capiPhone = '55' + capiPhone
        }
        var capiName = capiUser
          ? String(capiUser.getString('name') || '')
              .trim()
              .toLowerCase()
          : ''
        var capiHash = function (v) {
          return v ? $security.sha256(String(v)) : ''
        }
        var capiUserData = {}
        if (capiEmail) capiUserData.em = [capiHash(capiEmail)]
        if (capiPhone) capiUserData.ph = [capiHash(capiPhone)]
        if (capiName) capiUserData.fn = [capiHash(capiName)]
        capiUserData.country = [capiHash('br')]
        capiUserData.external_id = [capiHash(String(userId))]
        var capiFbp = String(record.getString('fbp') || '')
        var capiFbc = String(record.getString('fbc') || '')
        var capiIp = String(record.getString('client_ip') || '')
        var capiUa = String(record.getString('client_user_agent') || '')
        if (capiFbp) capiUserData.fbp = capiFbp
        if (capiFbc) capiUserData.fbc = capiFbc
        if (capiIp) capiUserData.client_ip_address = capiIp
        if (capiUa) capiUserData.client_user_agent = capiUa
        var capiValue = Math.round((Number(record.getFloat('amount')) || 0) * 100) / 100
        var capiContentName = 'Educação SST+ Prata Anual'
        if (String(productType) === 'magazine' && record.getString('magazine_id')) {
          try {
            var capiMag = $app.findRecordById('magazines', record.getString('magazine_id'))
            var capiMagTitle = String(capiMag.getString('title') || '')
            var capiMatch = capiMagTitle.match(/n[ºo°.]?\s*(\d+)/i)
            capiContentName = capiMatch
              ? 'Revista Nº ' + capiMatch[1]
              : capiMagTitle || capiContentName
          } catch (capiMagErr) {
            capiContentName = 'Revista Educação SST'
          }
        }
        var capiBody = {
          data: [
            {
              event_name: 'Purchase',
              event_time: Math.floor(Date.now() / 1000),
              event_id: String(orderId),
              action_source: 'website',
              event_source_url: 'https://www.educacaosst.com.br/planos',
              user_data: capiUserData,
              custom_data: {
                currency: 'BRL',
                value: capiValue,
                content_name: capiContentName,
              },
            },
          ],
        }
        var capiRes = $http.send({
          url:
            'https://graph.facebook.com/v21.0/1700609658388274/events?access_token=' +
            encodeURIComponent(capiToken),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(capiBody),
          timeout: 10,
        })
        if (capiRes.statusCode >= 200 && capiRes.statusCode < 300) {
          console.log('[meta-capi] Purchase enviado order=' + orderId + ' value=' + capiValue)
        } else {
          console.error(
            '[meta-capi] Graph HTTP ' +
              capiRes.statusCode +
              ' ao enviar Purchase, order=' +
              orderId,
          )
        }
      }
    } catch (capiErr) {
      console.error(
        '[meta-capi] falha ao enviar Purchase order=' +
          orderId +
          ': ' +
          (capiErr && capiErr.message ? capiErr.message : capiErr),
      )
    }
    if (capiTried) {
      try {
        record.set('capi_sent', true)
        $app.save(record)
      } catch (capiFlagErr) {
        console.error('[meta-capi] falha ao gravar capi_sent: ' + capiFlagErr.message)
      }
    }
  }

  // 3. Processamento de Brevo (e-mail e lista de contatos)
  // Executado com timeouts curtos e isolados, sem bloquear o sucesso
  if (emailDataToSend) {
    var brevoKey = $secrets.get('BREVO_API_KEY')
    if (brevoKey) {
      var isUpgrade =
        emailDataToSend.oldTier &&
        emailDataToSend.oldTier !== 'free' &&
        emailDataToSend.oldTier !== emailDataToSend.tier
      var emailType = isUpgrade ? 'upgrade' : 'payment_confirmed'
      var planLabel =
        emailDataToSend.tier === 'ouro'
          ? 'Ouro'
          : emailDataToSend.tier === 'prata'
            ? 'Prata'
            : emailDataToSend.planName || 'Premium'
      var emailSubject = isUpgrade
        ? 'Seu plano foi atualizado — Educação SST'
        : 'Pagamento Confirmado — Educação SST'

      // PARTE 1 — template de e-mail INLINE (JSVM: callback não pode chamar
      // top-level de outro arquivo; `emailLib` nem existia — ReferenceError
      // garantido). Mesmo layout 600px de email_template_lib.js: logo, badge,
      // quadro-resumo, botão bulletproof e rodapé.
      function fmtBRLInline(v) {
        var n = Number(v)
        if (!isFinite(n)) n = 0
        return 'R$ ' + n.toFixed(2).replace('.', ',')
      }
      function summaryTableInline(rows, accentColor) {
        var h =
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:24px 0;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">'
        for (var i = 0; i < rows.length; i++) {
          var bg = i % 2 === 0 ? '#ffffff' : '#f8fafc'
          h +=
            '<tr><td style="padding:10px 16px;background:' +
            bg +
            ';font-family:Arial,sans-serif;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0">' +
            rows[i].label +
            '</td><td style="padding:10px 16px;background:' +
            bg +
            ';font-family:Arial,sans-serif;font-size:13px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;text-align:right">' +
            rows[i].value +
            '</td></tr>'
        }
        return h + '</table>'
      }
      function bulletproofButtonInline(label, url, bg, fg) {
        return (
          '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto"><tr><td style="background:' +
          bg +
          ';border-radius:8px"><a href="' +
          url +
          '" style="display:inline-block;padding:14px 32px;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;color:' +
          fg +
          ';text-decoration:none">' +
          label +
          '</a></td></tr></table>'
        )
      }
      function baseLayoutInline(opts) {
        var name = opts.greetingName
          ? '<p style="margin:0 0 12px">Olá, <strong>' + opts.greetingName + '</strong>!</p>'
          : ''
        return (
          '<div style="margin:0;padding:0;background:#f1f5f9"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,sans-serif;font-size:15px;color:#0f172a;line-height:1.6"><tr><td style="background:' +
          opts.headerColor +
          ';padding:20px 32px"><table role="presentation" width="100%"><tr><td><img src="https://www.educacaosst.com.br/logo.png" alt="Educação SST" width="150" style="display:block"></td><td align="right"><span style="display:inline-block;padding:6px 12px;border-radius:999px;background:' +
          opts.badgeBg +
          ';color:' +
          opts.badgeColor +
          ';font-size:11px;font-weight:bold;letter-spacing:1px">' +
          opts.badgeText +
          '</span></td></tr></table></td></tr><tr><td style="padding:32px"><h1 style="margin:0 0 16px;font-size:22px;color:#0f172a">' +
          opts.iconChar +
          ' ' +
          opts.heading +
          '</h1>' +
          name +
          (opts.bodyHtml || '') +
          (opts.contentHtml || '') +
          '<p style="margin:16px 0 0;font-size:13px;color:#64748b">' +
          (opts.noteHtml || '') +
          '</p></td></tr><tr><td style="padding:20px 32px;background:#0f172a;color:#94a3b8;font-size:12px;text-align:center">Educação SST — Plataforma de educação em Segurança e Saúde no Trabalho<br>Este é um e-mail automático, não responda.</td></tr></table></td></tr></table></div>'
        )
      }
      var headerBadge = isUpgrade ? 'UPGRADE CONFIRMADO' : 'PAGAMENTO CONFIRMADO'
      var headerColor = isUpgrade ? '#E8792B' : '#2E9E6D'
      var badgeBg = isUpgrade ? '#FED7AA' : '#D1FAE5'
      var badgeColor = isUpgrade ? '#9A3412' : '#065F46'
      var iconChar = isUpgrade ? '⬆' : '✓'
      var headingText = isUpgrade ? 'Seu plano foi atualizado!' : 'Pagamento Confirmado!'
      var messageBody = isUpgrade
        ? 'Parabéns! Seu plano foi atualizado para o <strong>Plano ' +
          planLabel +
          '</strong>. Aproveite todos os benefícios da sua nova assinatura anual na plataforma Educação SST.'
        : 'Seu pagamento foi confirmado com sucesso! Sua <strong>assinatura anual</strong> está ativa. Você já pode acessar todos os conteúdos exclusivos da plataforma Educação SST.'

      // Quadro-resumo: plano atual + "assinatura anual" (nunca nome antigo),
      // valor pago, forma de pagamento, data do pagamento e validade (dd/mm/aaaa).
      var planDisplay = emailDataToSend.planName || 'Plano ' + planLabel
      var paymentMethod = record.getString('payment_method') || ''
      if (!paymentMethod) {
        paymentMethod = record.getString('type') || ''
      }
      var paymentMethodIsCard = paymentMethod.toLowerCase().indexOf('card') !== -1
      var paymentMethodLabel = 'Pix'
      if (paymentMethodIsCard) {
        var instCount = Math.max(1, Math.floor(Number(record.getFloat('installments')) || 1))
        paymentMethodLabel =
          'Cartão em ' + instCount + 'x de ' + fmtBRLInline(paidAmount / instCount)
      }
      var paidDateBR = ''
      try {
        var nowSp = new Date(Date.now() - 3 * 3600000)
        var pdParts = nowSp.toISOString().substring(0, 10).split('-')
        paidDateBR = pdParts[2] + '/' + pdParts[1] + '/' + pdParts[0]
      } catch (_) {
        paidDateBR = ''
      }
      var validityBRLib = ''
      if (emailDataToSend.contractEnd && /^\d{4}-\d{2}-\d{2}/.test(emailDataToSend.contractEnd)) {
        var vParts = emailDataToSend.contractEnd.substring(0, 10).split('-')
        validityBRLib = vParts[2] + '/' + vParts[1] + '/' + vParts[0]
      }
      var summaryTable = summaryTableInline(
        [
          { label: 'Plano', value: planDisplay + ' — assinatura anual' },
          { label: 'Valor pago', value: fmtBRLInline(paidAmount) },
          { label: 'Forma de pagamento', value: paymentMethodLabel },
          { label: 'Data do pagamento', value: paidDateBR },
          { label: 'Acesso válido até', value: validityBRLib },
        ],
        headerColor,
      )

      var htmlContent = baseLayoutInline({
        headerColor: headerColor,
        badgeText: headerBadge,
        badgeBg: badgeBg,
        badgeColor: badgeColor,
        iconChar: iconChar,
        heading: headingText,
        greetingName: emailDataToSend.userName,
        bodyHtml: messageBody,
        contentHtml:
          summaryTable +
          bulletproofButtonInline(
            'Acessar Plataforma',
            'https://www.educacaosst.com.br/plataforma',
            '#facc15',
            '#0f172a',
          ),
        noteHtml:
          'Aproveite todos os recursos disponíveis no seu plano. Em caso de dúvidas, entre em contato com nossa equipe de suporte.',
      })

      var emailSent = false
      var errorMsg = ''
      var tEmailStart = Date.now()
      try {
        var emailRes = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
            to: [{ email: emailDataToSend.userEmail, name: emailDataToSend.userName }],
            subject: emailSubject,
            htmlContent: htmlContent,
          }),
          timeout: 4,
        })

        var tEmailEnd = Date.now() - tEmailStart
        console.log(
          '[ipag-webhook] timing brevo_email=' + tEmailEnd + 'ms status=' + emailRes.statusCode,
        )

        if (emailRes.statusCode >= 200 && emailRes.statusCode < 300) {
          emailSent = true
          $app
            .logger()
            .info(
              '[ipag-webhook] Email de assinatura/upgrade enviado via Brevo',
              'email',
              emailDataToSend.userEmail,
              'duration_ms',
              tEmailEnd,
            )
        } else {
          var errBody = emailRes.body
            ? String.fromCharCode.apply(null, new Uint8Array(emailRes.body))
            : 'unknown'
          errorMsg = errBody
          $app
            .logger()
            .error(
              '[ipag-webhook] Falha no envio do email Brevo',
              'status',
              emailRes.statusCode,
              'body',
              errBody,
              'duration_ms',
              tEmailEnd,
            )
        }
      } catch (mailErr) {
        var tEmailFail = Date.now() - tEmailStart
        errorMsg = mailErr.message
        console.log(
          '[ipag-webhook] timing brevo_email_error=' + tEmailFail + 'ms error=' + mailErr.message,
        )
        $app
          .logger()
          .error(
            '[ipag-webhook] Erro/timeout ao enviar email via Brevo',
            'duration_ms',
            tEmailFail,
            'error',
            mailErr.message,
          )
      }

      // Sincronização secundária com contato Brevo (timeout ultra-curto de 2s)
      var brevoSynced = false
      var brevoStatus = 0
      var tContactStart = Date.now()
      try {
        var contactRes = $http.send({
          url: 'https://api.brevo.com/v3/contacts',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
          body: JSON.stringify({
            email: emailDataToSend.userEmail,
            attributes: {
              NOME: emailDataToSend.userName,
              PLAN: emailDataToSend.planName || emailDataToSend.tier,
            },
            listIds: [7],
            updateEnabled: true,
          }),
          timeout: 2,
        })
        var tContactEnd = Date.now() - tContactStart
        brevoStatus = contactRes.statusCode
        brevoSynced = contactRes.statusCode >= 200 && contactRes.statusCode < 300
        console.log(
          '[ipag-webhook] timing brevo_contact_sync=' +
            tContactEnd +
            'ms status=' +
            contactRes.statusCode,
        )
      } catch (cErr) {
        var tContactFail = Date.now() - tContactStart
        console.log(
          '[ipag-webhook] timing brevo_contact_sync_error=' +
            tContactFail +
            'ms error=' +
            cErr.message,
        )
      }

      try {
        var logsCol = $app.findCollectionByNameOrId('email_logs')
        var logRecord = new Record(logsCol)
        logRecord.set('recipient_email', emailDataToSend.userEmail)
        logRecord.set('recipient_name', emailDataToSend.userName)
        logRecord.set('email_type', emailType)
        logRecord.set('sent', emailSent)
        logRecord.set('sent_at', emailSent ? new Date().toISOString() : '')
        logRecord.set('brevo_synced', brevoSynced)
        logRecord.set('brevo_list_id', 7)
        logRecord.set('brevo_status', brevoStatus || (emailSent ? 200 : 500))
        logRecord.set('error_message', errorMsg)
        logRecord.set('user', emailDataToSend.userId)
        if (emailDataToSend.subscriptionId) {
          logRecord.set('subscription', emailDataToSend.subscriptionId)
        }
        $app.save(logRecord)
      } catch (logErr) {
        $app.logger().error('[ipag-webhook] Erro ao gravar email_log', 'error', logErr.message)
      }

      // E-mail "Nova venda" (parte 2): um aviso por pagamento, na MESMA
      // confirmação do comprador.
      try {
        var saleStore = $app.store()
        var saleKey = 'nova_venda_' + String(orderId)
        var saleExisting = saleStore.get(saleKey)
        if (!saleExisting || Date.now() - saleExisting >= 30 * 1000) {
          saleStore.set(saleKey, Date.now())
          var saleRes = $http.send({
            url: 'https://api.brevo.com/v3/smtp/email',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
            body: JSON.stringify({
              sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
              to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
              subject: 'Nova venda — ' + planDisplay + ' (Educação SST)',
              htmlContent:
                '<p>Nova venda confirmada na plataforma Educação SST.</p>' +
                '<p><strong>Comprador:</strong> ' +
                emailDataToSend.userName +
                ' (' +
                emailDataToSend.userEmail +
                ')</p>' +
                '<p><strong>Produto:</strong> ' +
                planDisplay +
                '</p>' +
                '<p><strong>Valor:</strong> ' +
                fmtBRLInline(paidAmount) +
                '</p>' +
                '<p><strong>Forma de pagamento:</strong> ' +
                paymentMethodLabel +
                '</p>',
            }),
            timeout: 4,
          })
          var saleOk = saleRes.statusCode >= 200 && saleRes.statusCode < 300
          var saleErr = ''
          if (!saleOk) {
            saleErr =
              'HTTP ' +
              saleRes.statusCode +
              ': ' +
              (saleRes.body
                ? String.fromCharCode.apply(null, new Uint8Array(saleRes.body))
                : 'sem corpo')
          }
          var saleLog = new Record(logsCol)
          saleLog.set('recipient_email', 'mateus@educacaosst.com.br')
          saleLog.set('recipient_name', 'Mateus')
          saleLog.set('email_type', 'sale_alert')
          saleLog.set('sent', saleOk)
          if (saleOk) saleLog.set('sent_at', new Date().toISOString())
          saleLog.set('error_message', saleErr)
          saleLog.set('user', emailDataToSend.userId)
          if (emailDataToSend.subscriptionId) {
            saleLog.set('subscription', emailDataToSend.subscriptionId)
          }
          $app.save(saleLog)
        }
      } catch (saleErr2) {
        console.error(
          '[ipag-webhook] Nova venda (assinatura): ' +
            (saleErr2 && saleErr2.message ? saleErr2.message : saleErr2),
        )
      }
    }
  }

  // BLOCO 4 — e-mail de confirmação de compra avulsa de revista (modelo visual dos outros)
  if (magazineEmailData) {
    var brevoKeyMag = $secrets.get('BREVO_API_KEY')
    if (brevoKeyMag) {
      try {
        var mTitle = magazineEmailData.title
        var mMatch = mTitle.match(/n[ºo°.]?\s*(\d+)/i)
        var mNum = mMatch ? mMatch[1] : ''
        var mDisplay = mNum ? 'Edição nº ' + mNum : mTitle
        var fmtBRLMag = function (v) {
          var n = Number(v) || 0
          return 'R$ ' + n.toFixed(2).replace('.', ',')
        }
        var magHtml =
          '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>' +
          '<body style="margin:0;padding:0;font-family:Georgia,serif;background:#0f172a;">' +
          '<table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:48px 0;">' +
          '<tr><td align="center">' +
          '<table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 25px 50px -12px rgba(0,0,0,.5);">' +
          '<tr><td style="padding:40px 48px 36px;text-align:center;border-top:6px solid #2E9E6D;">' +
          '<p style="margin:0;font-size:14px;color:#94a3b8;letter-spacing:1px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>' +
          '</td></tr>' +
          '<tr><td style="padding:0 48px 28px;text-align:center;">' +
          '<span style="display:inline-block;padding:8px 24px;background:#D1FAE5;border-radius:50px;font-size:13px;font-weight:700;color:#065F46;letter-spacing:1px;">COMPRA CONFIRMADA</span>' +
          '</td></tr>' +
          '<tr><td style="padding:0 48px 48px;">' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding-bottom:32px;">' +
          '<div style="width:72px;height:72px;background:#D1FAE5;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto;">' +
          '<span style="font-size:36px;">✓</span>' +
          '</div>' +
          '</td></tr></table>' +
          '<h2 style="margin:0 0 24px;font-size:26px;color:#1e293b;letter-spacing:-.3px;text-align:center;">Sua revista está liberada!</h2>' +
          '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">Olá <strong>' +
          magazineEmailData.userName +
          '</strong>,</p>' +
          '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">Seu pagamento foi confirmado e a <strong>' +
          mDisplay +
          '</strong> da Revista Educação SST já está disponível para leitura.</p>' +
          '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">' +
          '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Produto</td>' +
          '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">' +
          mDisplay +
          '</td></tr>' +
          '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;">Valor pago</td>' +
          '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;">' +
          fmtBRLMag(magazineEmailData.amount) +
          '</td></tr>' +
          '</table>' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 32px;">' +
          '<a href="https://www.educacaosst.com.br/plataforma/revista/' +
          magazineEmailData.magazineId +
          '" style="display:inline-block;padding:16px 48px;background:#facc15;color:#0f172a;font-weight:700;text-decoration:none;border-radius:10px;font-size:17px;letter-spacing:.3px;box-shadow:0 4px 14px rgba(250,204,21,.4);">Ler agora</a>' +
          '</td></tr></table>' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid #e2e8f0;padding-top:24px;">' +
          '<p style="margin:0;font-size:14px;line-height:1.6;color:#64748b;">Em caso de dúvidas, entre em contato com nossa equipe de suporte.</p>' +
          '</td></tr></table>' +
          '</td></tr>' +
          '<tr><td style="background:#f8fafc;padding:28px 48px;text-align:center;border-top:1px solid #e2e8f0;">' +
          '<p style="margin:0;font-size:13px;color:#94a3b8;">© 2024 Educação SST — Todos os direitos reservados.</p>' +
          '</td></tr>' +
          '</table></td></tr></table></body></html>'
        var magSent = false
        var magErrMsg = ''
        var magStatus = 0
        try {
          var magRes = $http.send({
            url: 'https://api.brevo.com/v3/smtp/email',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'api-key': brevoKeyMag },
            body: JSON.stringify({
              sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
              to: [{ email: magazineEmailData.userEmail, name: magazineEmailData.userName }],
              subject: 'Sua revista está liberada — Educação SST',
              htmlContent: magHtml,
            }),
            timeout: 4,
          })
          magStatus = magRes.statusCode
          magSent = magRes.statusCode >= 200 && magRes.statusCode < 300
          if (!magSent) {
            var magErrBody = magRes.body
              ? String.fromCharCode.apply(null, new Uint8Array(magRes.body))
              : 'unknown'
            magErrMsg = magErrBody
            $app
              .logger()
              .error(
                '[ipag-webhook] Falha no envio do email de revista',
                'status',
                magRes.statusCode,
                'body',
                magErrBody,
              )
          }
        } catch (magMailErr) {
          magErrMsg = magMailErr.message
          $app
            .logger()
            .error(
              '[ipag-webhook] Erro/timeout ao enviar email de revista',
              'error',
              magMailErr.message,
            )
        }
        try {
          var magLogsCol = $app.findCollectionByNameOrId('email_logs')
          var magLog = new Record(magLogsCol)
          magLog.set('recipient_email', magazineEmailData.userEmail)
          magLog.set('recipient_name', magazineEmailData.userName)
          magLog.set('email_type', 'magazine_purchase')
          magLog.set('sent', magSent)
          magLog.set('sent_at', magSent ? new Date().toISOString() : '')
          magLog.set('brevo_synced', magSent)
          magLog.set('brevo_status', magStatus || (magSent ? 200 : 500))
          magLog.set('error_message', magErrMsg)
          magLog.set('user', magazineEmailData.userId)
          $app.save(magLog)
        } catch (magLogErr) {
          $app
            .logger()
            .error('[ipag-webhook] Erro ao gravar email_log de revista', 'error', magLogErr.message)
        }
      } catch (magBlockErr) {
        $app
          .logger()
          .error('[ipag-webhook] Erro no bloco de email de revista', 'error', magBlockErr.message)
      }
    }
  }

  var totalTime = Date.now() - t0
  console.log('[ipag-webhook] <<< END order_id=' + orderId + ' total=' + totalTime + 'ms')

  return e.json(200, {
    received: true,
    verified: true,
    status: mappedStatus,
    duration_ms: totalTime,
  })
})

routerAdd('GET', '/backend/v1/ipag-webhook', (e) => {
  // REGRA (v0.0.416): utilitários de contract_end_date INLINE no callback —
  // a JSVM não enxerga declarações top-level/outro arquivo dentro de callbacks
  // (causa exata do bug "pricingLib is not defined"). Definidos em cada
  // callback que os usa.
  function contractSpToday() {
    var now = new Date()
    var utc = now.getTime() + now.getTimezoneOffset() * 60000
    var sp = new Date(utc - 3 * 3600000)
    return { year: sp.getUTCFullYear(), month: sp.getUTCMonth() + 1, day: sp.getUTCDate() }
  }
  function contractParseYMD(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(String(dateStr))) return null
    var p = String(dateStr).substring(0, 10).split('-')
    var y = parseInt(p[0], 10)
    var m = parseInt(p[1], 10)
    var d = parseInt(p[2], 10)
    if (isNaN(y) || isNaN(m) || isNaN(d)) return null
    return { year: y, month: m, day: d }
  }
  function contractToYMD(p) {
    return (
      p.year +
      '-' +
      (p.month < 10 ? '0' + p.month : '' + p.month) +
      '-' +
      (p.day < 10 ? '0' + p.day : '' + p.day)
    )
  }
  function contractIsAfter(a, base) {
    if (a.year !== base.year) return a.year > base.year
    if (a.month !== base.month) return a.month > base.month
    return a.day > base.day
  }
  function extContractEnd(currentEndDate, billingCycle, activePaidRenewal) {
    var today = contractSpToday()
    var cur = contractParseYMD(currentEndDate)
    var base = today
    if (activePaidRenewal && cur && contractIsAfter(cur, today)) {
      base = { year: cur.year, month: cur.month, day: cur.day }
    }
    if ((billingCycle || 'monthly') === 'yearly') {
      base.year += 1
    } else {
      base.month += 1
      if (base.month > 12) {
        base.year += 1
        base.month = 1
      }
    }
    var daysInMonth = new Date(Date.UTC(base.year, base.month, 0)).getUTCDate()
    if (base.day > daysInMonth) base.day = daysInMonth
    return contractToYMD(base)
  }
  function claimContractExt(paymentId) {
    try {
      var store = $app.store()
      var key = 'contract_ext_' + String(paymentId)
      var existing = store.get(key)
      var nowTs = Date.now()
      if (existing && typeof existing === 'number' && nowTs - existing < 30 * 1000) {
        return false
      }
      store.set(key, nowTs)
      return true
    } catch (_) {
      return true
    }
  }

  var t0 = Date.now()
  var method = (e.request.method || '').toUpperCase()
  var reqInfo = e.requestInfo() || {}
  var body = reqInfo.body || {}
  var query = reqInfo.query || {}

  var source = body.attributes || body
  var orderId = source.order_id || query.order_id || body.order_id || query.id || source.id || ''

  if (!orderId) {
    $app.logger().warn('[ipag-webhook] Webhook received without order_id', 'method', method)
    return e.json(200, { received: true, ignored: true, reason: 'missing_order_id' })
  }

  console.log('[ipag-webhook] >>> START order_id=' + orderId + ' method=' + method)

  // Credenciais iPag: lidas dos secrets/env do runtime, sempre com .trim()
  // (sem espaços/quebras/aspas). Sem fallback literal no código.
  // DIAGNÓSTICO: loga só 4 primeiros + 4 últimos caracteres e o tamanho — nunca a chave inteira.
  var apiId = String($secrets.get('IPAG_API_ID') || $os.getenv('IPAG_API_ID') || '').trim()
  var apiKey = String($secrets.get('IPAG_API_KEY') || $os.getenv('IPAG_API_KEY') || '').trim()
  var baseUrl = String(
    $secrets.get('IPAG_BASE_URL') || $os.getenv('IPAG_BASE_URL') || 'https://api.ipag.com.br',
  )
    .trim()
    .replace(/\/+$/, '')
  if (baseUrl.indexOf('sandbox') !== -1) {
    console.warn('[ipag-creds] IPAG_BASE_URL apontava para sandbox — forçando produção')
    baseUrl = 'https://api.ipag.com.br'
  }
  console.log(
    '[ipag-creds] baseUrl=' +
      baseUrl +
      ' apiId=' +
      apiId +
      ' apiKey=' +
      apiKey.substring(0, 4) +
      '...' +
      apiKey.substring(apiKey.length - 4) +
      ' (len=' +
      apiKey.length +
      ')',
  )

  var authString = apiId + ':' + apiKey
  var authBase64 = ''
  try {
    authBase64 = btoa(authString)
  } catch (_) {
    var bytes = []
    for (var i = 0; i < authString.length; i++) {
      bytes.push(authString.charCodeAt(i))
    }
    authBase64 = String.fromCharCode.apply(null, bytes)
  }

  // 1. Consulta síncrona ao iPag para verificar o status real
  var tConsultStart = Date.now()
  var consultRes
  try {
    consultRes = $http.send({
      url: baseUrl + '/service/consult?order_id=' + orderId,
      method: 'GET',
      headers: {
        Authorization: 'Basic ' + authBase64,
        'x-api-version': '2',
      },
      timeout: 5,
    })
  } catch (err) {
    var tConsultFail = Date.now() - tConsultStart
    console.log('[ipag-webhook] timing consult_error=' + tConsultFail + 'ms error=' + err.message)
    $app
      .logger()
      .error(
        '[ipag-webhook] Consultation request failed',
        'order_id',
        orderId,
        'duration_ms',
        tConsultFail,
        'error',
        err.message,
      )
    return e.json(502, {
      error: 'Verificação falhou: não foi possível consultar o status da transação no iPag',
    })
  }

  var tConsultEnd = Date.now() - tConsultStart
  console.log('[ipag-webhook] timing consult=' + tConsultEnd + 'ms status=' + consultRes.statusCode)

  if (consultRes.statusCode < 200 || consultRes.statusCode >= 300) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Consultation API returned error',
        'status',
        consultRes.statusCode,
        'order_id',
        orderId,
      )
    return e.json(502, {
      error: 'Verificação falhou: o iPag retornou um erro ao consultar o status da transação',
    })
  }

  var consultData
  try {
    consultData = consultRes.json
  } catch (err) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Failed to parse consultation response',
        'order_id',
        orderId,
        'error',
        err.message,
      )
    return e.json(502, {
      error: 'Verificação falhou: não foi possível processar a resposta do iPag',
    })
  }

  if (!consultData) {
    $app.logger().error('[ipag-webhook] Empty consultation response', 'order_id', orderId)
    return e.json(502, {
      error: 'Verificação falhou: o iPag retornou uma resposta vazia',
    })
  }

  var attributes = consultData.attributes || consultData
  var rawStatus = ''
  if (attributes.status && typeof attributes.status === 'object' && attributes.status.message) {
    rawStatus = attributes.status.message
  } else if (attributes.status != null) {
    rawStatus = String(attributes.status)
  }

  if (!rawStatus) {
    $app.logger().error('[ipag-webhook] No status in consultation response', 'order_id', orderId)
    return e.json(502, {
      error: 'Verificação falhou: o status da transação não foi retornado pelo iPag',
    })
  }

  var ipagId = consultData.uuid || consultData.id || source.uuid || source.id || ''

  var upper = (rawStatus || '').toUpperCase()
  var mappedStatus = 'pending'
  if (
    upper.indexOf('APPROV') !== -1 ||
    upper.indexOf('CAPTUR') !== -1 ||
    upper.indexOf('PAID') !== -1
  ) {
    mappedStatus = 'paid'
  } else if (
    upper.indexOf('DENIED') !== -1 ||
    upper.indexOf('REFUS') !== -1 ||
    upper.indexOf('FAIL') !== -1 ||
    upper.indexOf('CANCEL') !== -1
  ) {
    mappedStatus = 'failed'
  }

  // 2. Busca e atualização rápida do banco de dados (payments, users, subscriptions)
  var tDbStart = Date.now()
  var record
  try {
    record = $app.findRecordById('payments', orderId)
  } catch (err) {
    $app
      .logger()
      .error(
        '[ipag-webhook] Payment record not found for order_id: ' + orderId,
        'order_id',
        orderId,
        'error',
        err.message,
      )
    return e.json(404, {
      error: 'payment record not found',
      order_id: orderId,
    })
  }

  var previousStatus = record.getString('status')
  var alreadyPaid = previousStatus === 'paid'

  // GUARDA DE VALOR (segurança, decisão do dono): o valor cobrado pelo iPag
  // precisa bater com o amount gravado no banco. Se não bater, não altera
  // nada e registra no log. INLINE neste callback GET (a cópia do POST está
  // lá em cima; JSVM não enxerga top-level entre callbacks).
  var dbAmount2 = Math.round((Number(record.getFloat('amount')) || 0) * 100)
  var ipagAmountRaw2 = 0
  if (attributes.amount != null) {
    ipagAmountRaw2 = Number(
      typeof attributes.amount === 'object'
        ? attributes.amount.value || attributes.amount.amount || 0
        : attributes.amount,
    )
  } else if (consultData.amount != null) {
    ipagAmountRaw2 = Number(consultData.amount)
  }
  var ipagAmount2 = Math.round(ipagAmountRaw2 * 100)
  var amountOk2 = dbAmount2 > 0 && ipagAmount2 > 0 && dbAmount2 === ipagAmount2
  if (mappedStatus === 'paid' && !amountOk2) {
    console.error(
      '[ipag-webhook-get] GUARDA DE VALOR: iPag diz pago mas amount difere — db=' +
        dbAmount2 +
        ' ipag=' +
        ipagAmount2 +
        ' order_id=' +
        orderId +
        '. Nada alterado.',
    )
    $app
      .logger()
      .error(
        '[ipag-webhook-get] Guarda de valor rejeitou confirmação (amount difere do banco)',
        'order_id',
        orderId,
        'dbAmount',
        dbAmount2,
        'ipagAmount',
        ipagAmount2,
      )
    return e.json(403, {
      error: 'Verificação falhou: valor da transação no iPag difere do registro.',
      order_id: orderId,
    })
  }

  var productType = record.getString('product_type')
  var userId = record.getString('user')
  var planId = record.getString('plan_id')
  var billingCycle = record.getString('billing_cycle') || 'monthly'

  var emailDataToSend = null
  var magazineEmailData = null

  try {
    // Atualiza status do payment
    record.set('status', mappedStatus)
    if (ipagId) {
      record.set('ipag_id', ipagId)
    }
    $app.save(record)

    $app
      .logger()
      .info(
        '[ipag-webhook] Payment ' + orderId + ' verified and updated to ' + mappedStatus,
        'rawStatus',
        rawStatus,
        'ipagId',
        ipagId,
        'alreadyPaid',
        alreadyPaid,
      )

    // Se o pagamento for de assinatura e status for 'paid'
    if (mappedStatus === 'paid' && (productType === 'subscription' || planId) && userId) {
      try {
        var user = $app.findRecordById('users', userId)
        var userEmail = user.getString('email')
        var userName = user.getString('name')
        var oldTier = user.getString('plan_tier')

        var planName = ''
        var tier = 'free'
        var planFound = false
        var paidAmount = record.getFloat('amount') || 0

        if (planId) {
          try {
            var plan = $app.findRecordById('subscription_plans', planId)
            planName = plan.getString('name')
            var planNameLower = planName.toLowerCase()
            var planPrice = plan.getFloat('price')
            if (planNameLower.indexOf('ouro') !== -1) {
              tier = 'ouro'
              planFound = true
            } else if (planNameLower.indexOf('prata') !== -1) {
              tier = 'prata'
              planFound = true
            } else if (planNameLower.indexOf('free') !== -1 || planPrice === 0) {
              tier = 'free'
              planFound = true
            } else {
              tier = 'prata'
              planFound = true
            }
          } catch (_) {}
        }

        var contractEndStr = user.getString('contract_end_date')

        if (tier !== 'free') {
          // Idempotência em DUAS camadas: já-pago + guard de 30s em
          // $app.store() (claimContractExt) contra entregas CONCORRENTES,
          // que leem o status antigo antes de qualquer save — foi isso que
          // somou 2 ciclos mensais e gerou 2028 na conta de teste.
          // REGRA (v0.0.416): renovação de Prata/Ouro vigente soma a partir
          // da data atual; Free/vencido começa de hoje. Cálculo inline (JSVM
          // não enxerga declaração de outro arquivo).
          var canExtend2 = !alreadyPaid && claimContractExt(orderId)
          if (canExtend2) {
            var dateStr2 = extContractEnd(
              user.getString('contract_end_date'),
              billingCycle,
              oldTier === 'prata' || oldTier === 'ouro',
            )
            user.set('contract_end_date', dateStr2)
          }

          // Reflete a data final (nova ou pré-existente) para o e-mail de confirmação
          contractEndStr = user.getString('contract_end_date')

          user.set('plan_tier', tier)
          user.set('subscription_billing', billingCycle)
          user.set('email_verificado', true)
          $app.save(user)

          // Localiza ou cria/atualiza registro em subscriptions com status='active' e plano pago
          var subscriptionId = ''
          var subscription = null
          try {
            subscription = $app.findFirstRecordByFilter(
              'subscriptions',
              "user = '" + userId + "' && status = 'pending'",
            )
          } catch (_) {
            try {
              subscription = $app.findFirstRecordByFilter(
                'subscriptions',
                "user = '" + userId + "'",
                '-created',
              )
            } catch (_) {
              subscription = null
            }
          }

          if (subscription) {
            subscription.set('status', 'active')
            if (planId) {
              subscription.set('plan', planId)
            }
            $app.save(subscription)
            subscriptionId = subscription.id
          } else {
            var subsCol = $app.findCollectionByNameOrId('subscriptions')
            var newSub = new Record(subsCol)
            newSub.set('user', userId)
            newSub.set('status', 'active')
            if (planId) {
              newSub.set('plan', planId)
            }
            $app.save(newSub)
            subscriptionId = newSub.id
          }

          // Só agenda envio de e-mail e sync Brevo se ainda não estava pago
          if (!alreadyPaid && userEmail) {
            emailDataToSend = {
              userId: userId,
              userEmail: userEmail,
              userName: userName,
              oldTier: oldTier,
              tier: tier,
              planName: planName,
              subscriptionId: subscriptionId,
              paidAmount: paidAmount,
              contractEnd: contractEndStr,
            }
          }
        }
      } catch (postProcErr) {
        $app
          .logger()
          .error(
            '[ipag-webhook] Erro no pós-processamento da assinatura',
            'error',
            postProcErr.message,
          )
      }
    }

    // BLOCO 4 — compra avulsa de revista: dados para o e-mail de confirmação
    if (
      mappedStatus === 'paid' &&
      productType === 'magazine' &&
      userId &&
      record.getString('magazine_id') &&
      !alreadyPaid
    ) {
      try {
        var magUser2 = $app.findRecordById('users', userId)
        var mag2 = $app.findRecordById('magazines', record.getString('magazine_id'))
        var magTitle2 = String(mag2.getString('title') || '').trim()
        if (magTitle2 && magUser2.getString('email')) {
          magazineEmailData = {
            userEmail: magUser2.getString('email'),
            userName: magUser2.getString('name'),
            userId: userId,
            magazineId: record.getString('magazine_id'),
            title: magTitle2,
            amount: record.getFloat('amount') || 0,
          }
        }
      } catch (magErr2) {
        $app
          .logger()
          .error(
            '[ipag-webhook] Erro ao montar e-mail de compra de revista',
            'error',
            magErr2.message,
          )
      }
    }
  } catch (dbErr) {
    $app.logger().error('[ipag-webhook] Erro ao salvar dados no banco', 'error', dbErr.message)
    return e.json(500, { error: 'Erro ao gravar dados do pagamento' })
  }

  // BLOCO 5 — MENTORIA (Parte 2B): confirma a reserva do slot quando o
  // pagamento de mentoria vira 'paid'. Roda SOMENTE na primeira confirmação
  // (guarda alreadyPaid + claim de 30s em $app.store contra webhooks
  // concorrentes). Os e-mails de confirmação ao comprador e o aviso "Nova
  // venda" ao admin NÃO são enviados aqui: o hook on_mentorship_payment.js
  // dispara os dois a partir do save do status 'paid' (idempotente em
  // email_logs) — nenhum envio duplicado.
  // CONVENÇÃO JSVM: tudo inline — nenhuma referência a top-level.
  if (mappedStatus === 'paid' && productType === 'mentorship' && userId && !alreadyPaid) {
    try {
      var mentStore = $app.store()
      var mentGuardKey = 'mentor_paid_' + String(orderId)
      var mentGuard = mentStore.get(mentGuardKey)
      if (!mentGuard || Date.now() - mentGuard >= 30 * 1000) {
        mentStore.set(mentGuardKey, Date.now())

        var mentBooking = null
        try {
          mentBooking = $app.findFirstRecordByFilter(
            'mentorship_bookings',
            "payment = '" + String(orderId) + "'",
            '-created',
          )
        } catch (mentBkErr0) {
          mentBooking = null
        }

        if (mentBooking) {
          var mentBookingId = mentBooking.id
          var mentSlotId = String(mentBooking.getString('slot') || '')
          var mentStartAt = String(mentBooking.getString('start_at') || '')

          // A reserva de pagamento expirou? (janela de 30 min do booking)
          var mentExpired = false
          try {
            var mentExpires = String(mentBooking.getString('expires_at') || '')
            var mentExpiresMs = mentExpires ? Date.parse(mentExpires) : NaN
            mentExpired = isNaN(mentExpiresMs) || mentExpiresMs <= Date.now()
          } catch (_) {
            mentExpired = false
          }

          var mentSlot = null
          try {
            mentSlot = mentSlotId ? $app.findRecordById('mentorship_slots', mentSlotId) : null
          } catch (mentSlErr0) {
            mentSlot = null
          }

          // De quem é o slot AGORA? (pode ter sido recapturado por outra pessoa
          // depois que a reserva de 30 min expirou)
          var mentSlotDeOutro = false
          var mentSlotPodeVender = false
          if (mentSlot) {
            var mentSlotBooking = String(mentSlot.getString('booking') || '')
            var mentSlotStatus = String(mentSlot.getString('status') || '')
            if (mentSlotBooking === mentBookingId) {
              // o slot segue apontando para o NOSSO booking (reaplicar 'vendido'
              // é inofensivo — cobre reentrega com slot já marcado)
              mentSlotPodeVender = true
            } else if (mentSlotStatus === 'livre' || !mentSlotBooking) {
              mentSlotPodeVender = true
            } else if (mentSlotStatus === 'reservado') {
              // Reserva de outra pessoa: só é "de outro" se ainda estiver ATIVA;
              // reserva expirada/órfã é recapturável (mesma regra do reservar)
              var mentOutroAtivo = false
              try {
                var mentOutroBk = $app.findRecordById('mentorship_bookings', mentSlotBooking)
                var mentOutroExp = String(mentOutroBk.getString('expires_at') || '')
                var mentOutroExpMs = mentOutroExp ? Date.parse(mentOutroExp) : NaN
                mentOutroAtivo = !isNaN(mentOutroExpMs) && mentOutroExpMs > Date.now()
              } catch (_) {
                mentOutroAtivo = false
              }
              if (mentOutroAtivo) {
                mentSlotDeOutro = true
              } else {
                mentSlotPodeVender = true
              }
            } else {
              // 'vendido' para outro booking, ou 'bloqueado' pelo admin
              mentSlotDeOutro = true
            }
          }

          function mentVender() {
            if (mentSlot) {
              mentSlot.set('status', 'vendido')
              mentSlot.set('booking', mentBookingId)
              $app.save(mentSlot)
            }
            mentBooking.set('status', 'confirmado')
            try {
              mentBooking.set('notes', 'Pagamento confirmado — sessão garantida.')
            } catch (_) {}
            $app.save(mentBooking)
            console.log(
              '[ipag-webhook][mentorship] payment=' +
                orderId +
                ' => slot=' +
                mentSlotId +
                ' vendido, booking=' +
                mentBookingId +
                ' confirmado',
            )
            mentCriarLinkMeet()
          }

          // Cria o link Google Meet da sessão. IDEMPOTENTE: se a reserva já
          // tem google_event_id, NÃO recria o evento (webhook repetido apenas
          // garante status 'confirmado', feito acima). Em falha marca
          // link_status='erro_link' e grava log_integracao SEM tokens,
          // segredos ou headers de Authorization.
          function mentCriarLinkMeet() {
            var jaTemEvento = ''
            try {
              jaTemEvento = String(mentBooking.getString('google_event_id') || '').trim()
            } catch (_) {}
            if (jaTemEvento) {
              console.log(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' já tem google_event_id — Meet não recriado (idempotente)',
              )
              return
            }
            var sessao = {
              bookingId: mentBookingId,
              mentoradoNome: '',
              mentoradoEmail: '',
              mentorNome: '',
              mentorEmail: '',
              startIso: mentStartAt,
              endIso: String(mentBooking.getString('end_at') || ''),
            }
            try {
              var mentUserRec = $app.findRecordById('users', String(userId))
              try {
                sessao.mentoradoNome = String(mentUserRec.getString('name') || '')
              } catch (_) {}
              try {
                sessao.mentoradoEmail = String(mentUserRec.getString('email') || '').trim()
              } catch (_) {
                sessao.mentoradoEmail = String(mentUserRec.email() || '').trim()
              }
            } catch (mentUsErr2) {
              console.error(
                '[ipag-webhook][mentorship] usuário do pagamento não encontrado p/ Meet: ' +
                  mentUsErr2.message,
              )
            }
            try {
              var mentMentorId = String(mentBooking.getString('mentor') || '')
              if (mentMentorId) {
                var mentMentorRec = $app.findRecordById('mentors', mentMentorId)
                sessao.mentorNome = String(mentMentorRec.getString('name') || '')
                sessao.mentorEmail = String(mentMentorRec.getString('email') || '').trim()
              }
            } catch (mentMtrErr) {
              console.error(
                '[ipag-webhook][mentorship] mentor da reserva não encontrado p/ Meet: ' +
                  mentMtrErr.message,
              )
            }
            if (!sessao.startIso || !sessao.endIso) {
              console.error(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' sem start_at/end_at — Meet não criado',
              )
              try {
                mentBooking.set('link_status', 'erro_link')
                $app.save(mentBooking)
              } catch (stErr0) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar link_status: ' + stErr0.message,
                )
              }
              return
            }
            // Lógica de meetCriarEvento INLINADA (JSVM: callback não enxerga
            // top-level de outro arquivo — 'meetCriarEvento is not defined').
            // Token OAuth (cache $app.store ~55min) → POST do evento com
            // conferenceDataVersion=1 → retry do hangoutLink (3x, 3s).
            var resultadoMeet = { ok: false, erro: '' }
            try {
              var mtkCalendarId = String(
                $secrets.get('GOOGLE_CALENDAR_ID') || $os.getenv('GOOGLE_CALENDAR_ID') || 'primary',
              ).trim()
              var mtkToken = ''
              var mtkSt = $app.store()
              try {
                var mtkHit = mtkSt.get('google_meet_token')
                if (mtkHit && mtkHit.exp && mtkHit.exp > Date.now() && mtkHit.v) {
                  mtkToken = String(mtkHit.v)
                }
              } catch (_) {}
              if (!mtkToken) {
                var mtkClientId = String(
                  $secrets.get('GOOGLE_CLIENT_ID') || $os.getenv('GOOGLE_CLIENT_ID') || '',
                ).trim()
                var mtkClientSecret = String(
                  $secrets.get('GOOGLE_CLIENT_SECRET') || $os.getenv('GOOGLE_CLIENT_SECRET') || '',
                ).trim()
                var mtkRefreshToken = String(
                  $secrets.get('GOOGLE_REFRESH_TOKEN') || $os.getenv('GOOGLE_REFRESH_TOKEN') || '',
                ).trim()
                if (!mtkClientId || !mtkClientSecret || !mtkRefreshToken) {
                  console.error(
                    '[ipag-webhook][mentorship] credencial Google ausente (CLIENT_ID/SECRET/REFRESH_TOKEN) — sem valor logado',
                  )
                  throw new Error('credenciais Google ausentes')
                }
                var mtkBody =
                  'grant_type=' +
                  encodeURIComponent('refresh_token') +
                  '&client_id=' +
                  encodeURIComponent(mtkClientId) +
                  '&client_secret=' +
                  encodeURIComponent(mtkClientSecret) +
                  '&refresh_token=' +
                  encodeURIComponent(mtkRefreshToken)
                var mtkRes = $http.send({
                  url: 'https://oauth2.googleapis.com/token',
                  method: 'POST',
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: mtkBody,
                  timeout: 15,
                })
                if (mtkRes.statusCode < 200 || mtkRes.statusCode >= 300) {
                  throw new Error('token endpoint HTTP ' + mtkRes.statusCode)
                }
                var mtkTok = mtkRes.json
                if (!mtkTok || !mtkTok.access_token) {
                  throw new Error('resposta de token sem access_token')
                }
                var mtkExpiresIn = Number(mtkTok.expires_in) || 3600
                try {
                  mtkSt.set('google_meet_token', {
                    v: String(mtkTok.access_token),
                    exp: Date.now() + (mtkExpiresIn - 300) * 1000,
                  })
                } catch (_) {}
                mtkToken = String(mtkTok.access_token)
              }

              var mtkAttendees = []
              if (sessao.mentorEmail) mtkAttendees.push({ email: sessao.mentorEmail })
              if (sessao.mentoradoEmail) mtkAttendees.push({ email: sessao.mentoradoEmail })

              // Google Calendar exige RFC3339: '2026-12-21 17:00:00.000Z'
              // (formato do start_at do slot, com espaço) é rejeitado com 400.
              function mentToRfc3339(v) {
                var s = String(v || '').trim()
                if (
                  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)
                ) {
                  return s.replace(' ', 'T')
                }
                return s
              }
              var mtkEvento = {
                summary: 'Mentoria Educação SST — ' + String(sessao.mentoradoNome || 'Mentorado'),
                description:
                  'Sessão de mentoria da plataforma Educação SST.\n\n' +
                  'Mentor: ' +
                  (sessao.mentorNome || '—') +
                  '\n' +
                  'Mentorado: ' +
                  (sessao.mentoradoNome || '—') +
                  '\n' +
                  'Duração: 60 minutos\n' +
                  'Plataforma: https://www.educacaosst.com.br',
                start: { dateTime: mentToRfc3339(sessao.startIso), timeZone: 'America/Sao_Paulo' },
                end: { dateTime: mentToRfc3339(sessao.endIso), timeZone: 'America/Sao_Paulo' },
                attendees: mtkAttendees,
                conferenceData: {
                  createRequest: {
                    requestId: String(sessao.bookingId),
                    conferenceSolutionKey: { type: 'hangoutsMeet' },
                  },
                },
                guestsCanInviteOthers: false,
                guestsCanSeeOtherGuests: true,
              }
              var mtkSendUpdates = String(sessao.sendUpdates || 'all')
              var mtkRes2 = $http.send({
                url:
                  'https://www.googleapis.com/calendar/v3/calendars/' +
                  encodeURIComponent(mtkCalendarId) +
                  '/events?conferenceDataVersion=1&sendUpdates=' +
                  encodeURIComponent(mtkSendUpdates),
                method: 'POST',
                headers: {
                  Authorization: 'Bearer ' + mtkToken,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(mtkEvento),
                timeout: 20,
              })
              if (mtkRes2.statusCode < 200 || mtkRes2.statusCode >= 300) {
                throw new Error('calendar events HTTP ' + mtkRes2.statusCode)
              }
              var mtkData = mtkRes2.json || {}
              var mtkMeetLink = String(mtkData.hangoutLink || '')
              // Se a conferência não veio pronta, busca o evento de novo (3x, 3s)
              var mtkTent = 0
              while (!mtkMeetLink && mtkData.id && mtkTent < 3) {
                var mtkT0 = Date.now()
                while (Date.now() - mtkT0 < 3000) {
                  // espera ocupada (JSVM sem sleep)
                }
                mtkTent++
                try {
                  var mtkG = $http.send({
                    url:
                      'https://www.googleapis.com/calendar/v3/calendars/' +
                      encodeURIComponent(mtkCalendarId) +
                      '/events/' +
                      encodeURIComponent(mtkData.id),
                    method: 'GET',
                    headers: { Authorization: 'Bearer ' + mtkToken },
                    timeout: 15,
                  })
                  if (mtkG.statusCode >= 200 && mtkG.statusCode < 300) {
                    var mtkGd = mtkG.json || {}
                    if (mtkGd.hangoutLink) {
                      mtkMeetLink = String(mtkGd.hangoutLink)
                      if (mtkGd.htmlLink) mtkData.htmlLink = mtkGd.htmlLink
                    }
                  }
                } catch (_) {}
              }
              resultadoMeet = {
                ok: true,
                eventId: String(mtkData.id || ''),
                meetLink: mtkMeetLink,
                htmlLink: String(mtkData.htmlLink || ''),
              }
            } catch (mtkErr) {
              resultadoMeet = {
                ok: false,
                erro: String(mtkErr && mtkErr.message ? mtkErr.message : mtkErr),
              }
            }
            if (resultadoMeet && resultadoMeet.ok) {
              try {
                mentBooking.set('meet_link', String(resultadoMeet.meetLink || ''))
                mentBooking.set('google_event_id', String(resultadoMeet.eventId || ''))
                mentBooking.set('event_html_link', String(resultadoMeet.htmlLink || ''))
                mentBooking.set('link_status', 'ok')
                mentBooking.set('meet_tentativas', 1)
                try {
                  mentBooking.set(
                    'notes',
                    'Pagamento confirmado — sessão garantida. Link da reunião gerado automaticamente.',
                  )
                } catch (_) {}
                $app.save(mentBooking)
                console.log(
                  '[ipag-webhook][mentorship] booking=' +
                    mentBookingId +
                    ' Meet criado (event=' +
                    String(resultadoMeet.eventId || '') +
                    (resultadoMeet.meetLink ? ', link ok' : ', SEM hangoutLink') +
                    ')',
                )
                // E-mails de confirmação (mentorado + mentor) — idempotentes
                // pela flag email_confirmacao_enviado. Disparam SÓ quando o
                // link do Meet foi gerado (link_status='ok').
                // JSVM: lógica INLINADA (cópia da mentorship_email_lib.js) —
                // top-level de outro arquivo não é visível no callback.
                var mentResEmails = { ok: false, okMentorado: false, okMentor: false }
                try {
                  var MENT_EMAIL_FONT = 'Arial,Helvetica,sans-serif'
                  var MENT_EMAIL_BG = '#f1f5f9'
                  var MENT_EMAIL_TEXT = '#334155'
                  var MENT_EMAIL_MUTED = '#64748b'
                  var MENT_EMAIL_BORDER = '#e2e8f0'
                  var MENT_EMAIL_ACCENT = '#2E9E6D'
                  var MENT_EMAIL_LOGO_URL = 'https://www.educacaosst.com.br/icon-192.png'
                  var MENT_EMAIL_SITE_URL = 'https://www.educacaosst.com.br'
                  var MENT_EMAIL_CONTACT = 'assinante@educacaosst.com.br'
                  var MENT_EMAIL_MESES = [
                    'janeiro',
                    'fevereiro',
                    'março',
                    'abril',
                    'maio',
                    'junho',
                    'julho',
                    'agosto',
                    'setembro',
                    'outubro',
                    'novembro',
                    'dezembro',
                  ]
                  var MENT_EMAIL_DIAS = [
                    'domingo',
                    'segunda-feira',
                    'terça-feira',
                    'quarta-feira',
                    'quinta-feira',
                    'sexta-feira',
                    'sábado',
                  ]
                  function mentEmailEscape(value) {
                    return String(value == null ? '' : value)
                      .replace(/&/g, '&amp;')
                      .replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;')
                      .replace(/"/g, '&quot;')
                      .replace(/'/g, '&#39;')
                  }
                  function mentEmailToSp(d) {
                    return new Date(d.getTime() + d.getTimezoneOffset() * 60000 - 3 * 3600000)
                  }
                  function mentEmailParse(v) {
                    var d = v instanceof Date ? v : new Date(String(v || '').trim())
                    return isNaN(d.getTime()) ? null : d
                  }
                  function mentEmailDataHoraLonga(v) {
                    var d = mentEmailParse(v)
                    if (!d) return mentEmailEscape(String(v || '—'))
                    var sp = mentEmailToSp(d)
                    var dd = String(sp.getDate()).padStart(2, '0')
                    var hh = String(sp.getHours()).padStart(2, '0')
                    var mi = String(sp.getMinutes()).padStart(2, '0')
                    return (
                      MENT_EMAIL_DIAS[sp.getDay()] +
                      ', ' +
                      dd +
                      ' de ' +
                      MENT_EMAIL_MESES[sp.getMonth()] +
                      ' de ' +
                      sp.getFullYear() +
                      ' às ' +
                      hh +
                      ':' +
                      mi +
                      ' (horário de Brasília)'
                    )
                  }
                  function mentEmailDataCurta(v) {
                    var d = mentEmailParse(v)
                    if (!d) return mentEmailEscape(String(v || '—'))
                    var sp = mentEmailToSp(d)
                    var dd = String(sp.getDate()).padStart(2, '0')
                    var mm = String(sp.getMonth() + 1).padStart(2, '0')
                    return dd + '/' + mm + '/' + sp.getFullYear()
                  }
                  function mentEmailLogoHeader() {
                    return (
                      '<img src="' +
                      MENT_EMAIL_LOGO_URL +
                      '" alt="Educação SST" width="48" height="48" ' +
                      'style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
                      '<p style="margin:0;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
                      '<p style="margin:4px 0 0;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:11px;color:#94a3b8;letter-spacing:1.5px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>'
                    )
                  }
                  function mentEmailButton(href, label) {
                    var bg = '#facc15'
                    var tc = '#0f172a'
                    var safeHref = mentEmailEscape(href || MENT_EMAIL_SITE_URL)
                    var safeLabel = mentEmailEscape(label || 'Acessar')
                    var vml =
                      '<!--[if mso]>' +
                      '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
                      safeHref +
                      '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
                      bg +
                      '">' +
                      '<w:anchorlock />' +
                      '<center style="color:' +
                      tc +
                      ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
                      safeLabel +
                      '</center></v:roundrect><![endif]-->'
                    var html =
                      '<!--[if !mso]><!-->' +
                      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">' +
                      '<tr><td align="center" bgcolor="' +
                      bg +
                      '" style="background-color:' +
                      bg +
                      ';border-radius:10px;">' +
                      '<a href="' +
                      safeHref +
                      '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:17px;font-weight:bold;color:' +
                      tc +
                      ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
                      safeLabel +
                      '</a></td></tr></table><!--<![endif]-->'
                    return vml + html
                  }
                  function mentEmailSummaryTable(rows) {
                    var list = rows || []
                    var body = ''
                    for (var i = 0; i < list.length; i++) {
                      var borderBottom =
                        i === list.length - 1 ? 'none' : '1px solid ' + MENT_EMAIL_BORDER
                      body +=
                        '<tr>' +
                        '<td style="padding:10px 16px;font-family:' +
                        MENT_EMAIL_FONT +
                        ';font-size:14px;color:' +
                        MENT_EMAIL_TEXT +
                        ';border-bottom:' +
                        borderBottom +
                        ';text-align:left;">' +
                        mentEmailEscape(list[i].label) +
                        '</td>' +
                        '<td align="right" style="padding:10px 16px;font-family:' +
                        MENT_EMAIL_FONT +
                        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:' +
                        borderBottom +
                        ';text-align:right;">' +
                        mentEmailEscape(list[i].value) +
                        '</td></tr>'
                    }
                    return (
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid ' +
                      MENT_EMAIL_BORDER +
                      ';border-radius:12px;border-collapse:separate;">' +
                      body +
                      '</table>'
                    )
                  }
                  function mentEmailFooter() {
                    var year = new Date().getFullYear()
                    return (
                      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#f8fafc;border-radius:12px;margin-top:16px;">' +
                      '<tr><td align="center" style="padding:28px 40px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';">' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      MENT_EMAIL_MUTED +
                      ';line-height:18px;">Educação SST LTDA — CNPJ 56.009.540/0001-90</p>' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      MENT_EMAIL_MUTED +
                      ';line-height:18px;">Dúvidas? Fale com a gente: <a href="mailto:' +
                      MENT_EMAIL_CONTACT +
                      '" style="color:' +
                      MENT_EMAIL_TEXT +
                      ';text-decoration:underline;">' +
                      MENT_EMAIL_CONTACT +
                      '</a></p>' +
                      '<p style="margin:0 0 8px;font-size:12px;color:' +
                      MENT_EMAIL_MUTED +
                      ';line-height:18px;"><a href="' +
                      MENT_EMAIL_SITE_URL +
                      '/privacidade" style="color:' +
                      MENT_EMAIL_TEXT +
                      ';text-decoration:underline;">Política de Privacidade</a></p>' +
                      '<p style="margin:0;font-size:11px;color:#94a3b8;">© ' +
                      year +
                      ' Educação SST — Todos os direitos reservados.</p>' +
                      '</td></tr></table>'
                    )
                  }
                  function mentEmailShell(opts) {
                    opts = opts || {}
                    var summary =
                      opts.summaryRows && opts.summaryRows.length
                        ? mentEmailSummaryTable(opts.summaryRows)
                        : ''
                    var html =
                      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
                      '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
                      '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
                      '<meta name="viewport" content="width=device-width,initial-scale=1.0" />' +
                      '<title>Educação SST</title></head>' +
                      '<body style="margin:0;padding:0;background-color:' +
                      MENT_EMAIL_BG +
                      ';">' +
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:' +
                      MENT_EMAIL_BG +
                      ';"><tr><td align="center" style="padding:32px 12px;">' +
                      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
                      '<tr><td style="height:6px;background-color:' +
                      MENT_EMAIL_ACCENT +
                      ';font-size:0;line-height:0;">&nbsp;</td></tr>' +
                      '<tr><td align="center" style="padding:32px 40px 8px;">' +
                      mentEmailLogoHeader() +
                      '</td></tr>' +
                      '<tr><td align="center" style="padding:16px 40px 0;">' +
                      '<span style="display:inline-block;padding:8px 24px;background-color:#D1FAE5;border-radius:50px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:13px;font-weight:bold;color:#065F46;letter-spacing:1px;">' +
                      mentEmailEscape(opts.badgeText || '') +
                      '</span></td></tr>' +
                      '<tr><td align="center" style="padding:24px 40px 0;">' +
                      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
                      '<td align="center" width="72" height="72" bgcolor="#D1FAE5" style="width:72px;height:72px;border-radius:36px;font-size:34px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';text-align:center;">' +
                      (opts.iconChar || '✓') +
                      '</td></tr></table></td></tr>' +
                      '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
                      MENT_EMAIL_FONT +
                      ';">' +
                      '<h2 style="margin:0;font-size:26px;line-height:32px;color:#1e293b;font-weight:bold;">' +
                      mentEmailEscape(opts.heading || '') +
                      '</h2></td></tr>' +
                      '<tr><td style="padding:20px 40px 0;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:16px;line-height:26px;color:' +
                      MENT_EMAIL_TEXT +
                      ';">' +
                      '<p style="margin:0 0 16px;">Olá <strong>' +
                      mentEmailEscape(opts.userName || '') +
                      '</strong>,</p>' +
                      (opts.messageHtml || '') +
                      '</td></tr>' +
                      (summary
                        ? '<tr><td style="padding:24px 40px 0;">' + summary + '</td></tr>'
                        : '') +
                      (opts.ctaHref
                        ? '<tr><td align="center" style="padding:32px 40px 8px;">' +
                          mentEmailButton(opts.ctaHref, opts.ctaLabel || 'Entrar na mentoria') +
                          '</td></tr>'
                        : '') +
                      (opts.footerNote
                        ? '<tr><td style="padding:16px 40px 32px;font-family:' +
                          MENT_EMAIL_FONT +
                          ';font-size:14px;line-height:22px;color:' +
                          MENT_EMAIL_MUTED +
                          ';border-top:1px solid ' +
                          MENT_EMAIL_BORDER +
                          ';"><p style="margin:16px 0 0;">' +
                          mentEmailEscape(opts.footerNote) +
                          '</p></td></tr>'
                        : '<tr><td style="padding:16px 40px 32px;font-size:0;line-height:0;">&nbsp;</td></tr>') +
                      '</table>' +
                      mentEmailFooter() +
                      '</td></tr></table></body></html>'
                    return html
                  }
                  function mentEmailOrientacoes() {
                    return (
                      '<p style="margin:0 0 8px;font-weight:bold;">Antes da sessão:</p>' +
                      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
                      '<tr><td style="padding:0 0 6px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:14px;line-height:22px;color:' +
                      MENT_EMAIL_TEXT +
                      ';">• Teste sua câmera e seu microfone antes de entrar;</td></tr>' +
                      '<tr><td style="padding:0 0 6px;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:14px;line-height:22px;color:' +
                      MENT_EMAIL_TEXT +
                      ';">• Entre no link 5 minutos antes do horário marcado;</td></tr>' +
                      '<tr><td style="padding:0;font-family:' +
                      MENT_EMAIL_FONT +
                      ';font-size:14px;line-height:22px;color:' +
                      MENT_EMAIL_TEXT +
                      ';">• Escolha um ambiente silencioso, sem interrupções.</td></tr>' +
                      '</table>'
                    )
                  }
                  function mentEmailOpcoesMentorado(o, badgeText, iconChar, heading, intro) {
                    return {
                      badgeText: badgeText,
                      iconChar: iconChar,
                      heading: heading,
                      userName: o.mentoradoNome || 'Mentorado',
                      messageHtml:
                        '<p style="margin:0 0 16px;">' +
                        intro +
                        '</p>' +
                        '<p style="margin:0 0 16px;"><strong>Sessão:</strong> ' +
                        (o.mentorshipTitulo ? mentEmailEscape(o.mentorshipTitulo) + ' — ' : '') +
                        '60 minutos de mentoria individual com <strong>' +
                        mentEmailEscape(o.mentorNome || 'seu mentor') +
                        '</strong>.</p>' +
                        mentEmailOrientacoes(),
                      summaryRows: [
                        { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
                        { label: 'Duração', value: '60 minutos' },
                        { label: 'Mentor(a)', value: o.mentorNome || '—' },
                        { label: 'Link da reunião', value: o.meetLink },
                      ],
                      ctaHref: o.meetLink,
                      ctaLabel: 'Entrar na mentoria',
                      footerNote:
                        'Política de reagendamento: até 24h antes da sessão, pelo painel da plataforma (Minhas Mentorias). ' +
                        'Após esse prazo, a sessão ocorre no horário marcado.',
                    }
                  }
                  function mentEmailOpcoesMentor(o, badgeText, iconChar, heading, intro) {
                    return {
                      badgeText: badgeText,
                      iconChar: iconChar,
                      heading: heading,
                      userName: o.mentorNome || 'Mentor(a)',
                      messageHtml:
                        '<p style="margin:0 0 16px;">' +
                        intro +
                        '</p>' +
                        '<p style="margin:0 0 16px;">Duração da sessão: <strong>60 minutos</strong>.</p>',
                      summaryRows: [
                        { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
                        { label: 'Mentorado(a)', value: o.mentoradoNome || '—' },
                        { label: 'E-mail do mentorado(a)', value: o.mentoradoEmail || '—' },
                        { label: 'Link da reunião (Meet)', value: o.meetLink },
                      ],
                      ctaHref: o.meetLink,
                      ctaLabel: 'Entrar na mentoria',
                    }
                  }
                  function mentEmailEnviarBrevo(toEmail, toName, subject, html) {
                    var brevoKey = String(
                      $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
                    ).trim()
                    if (!brevoKey) {
                      console.error('[mentorship-email] BREVO_API_KEY ausente — e-mail não enviado')
                      return { ok: false, erro: 'BREVO_API_KEY ausente' }
                    }
                    var res = $http.send({
                      url: 'https://api.brevo.com/v3/smtp/email',
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'api-key': brevoKey,
                        Accept: 'application/json',
                      },
                      body: JSON.stringify({
                        sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
                        to: [{ email: toEmail, name: toName || '' }],
                        subject: subject,
                        htmlContent: html,
                      }),
                      timeout: 30,
                    })
                    var ok = res.statusCode >= 200 && res.statusCode < 300
                    if (!ok) {
                      console.error(
                        '[mentorship-email] Brevo HTTP ' +
                          res.statusCode +
                          ' para ' +
                          String(toEmail),
                      )
                    }
                    return {
                      ok: ok,
                      status: res.statusCode,
                      erro: ok ? '' : 'HTTP ' + res.statusCode,
                    }
                  }
                  function mentEmailLogar(tipo, toEmail, toName, sent, userRel, errMsg) {
                    try {
                      var col = $app.findCollectionByNameOrId('email_logs')
                      var log = new Record(col)
                      log.set('recipient_email', String(toEmail || ''))
                      log.set('recipient_name', String(toName || ''))
                      log.set('email_type', tipo)
                      log.set('sent', !!sent)
                      if (sent) log.set('sent_at', new Date().toISOString())
                      log.set('error_message', sent ? '' : String(errMsg || 'erro desconhecido'))
                      if (userRel) log.set('user', userRel)
                      $app.save(log)
                    } catch (logErr) {
                      console.error(
                        '[mentorship-email] falha ao gravar email_logs: ' + logErr.message,
                      )
                    }
                  }
                  function mentEmailLogIntegracao(booking, entrada) {
                    try {
                      var atual = []
                      var raw = String(booking.getString('log_integracao') || '').trim()
                      if (raw !== '' && raw !== '[]' && raw !== 'null') {
                        var parsed = JSON.parse(raw)
                        if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
                      }
                      atual.push(entrada)
                      while (atual.length > 30) atual.shift()
                      try {
                        booking.set('log_integracao', atual)
                      } catch (setArrErr) {
                        booking.set('log_integracao', JSON.stringify(atual))
                      }
                      $app.save(booking)
                    } catch (lgErr) {
                      console.error(
                        '[mentorship-email] falha ao gravar log_integracao: ' + lgErr.message,
                      )
                    }
                  }
                  function mentEmailMontarOpcoes(booking) {
                    var o = {
                      mentoradoNome: '',
                      mentoradoEmail: '',
                      mentorNome: '',
                      mentorEmail: '',
                      mentorshipTitulo: '',
                      startAt: String(booking.getString('start_at') || ''),
                      meetLink: String(booking.getString('meet_link') || ''),
                      bookingId: String(booking.id || ''),
                    }
                    var userId = String(booking.getString('user') || '')
                    if (userId) {
                      try {
                        var u = $app.findRecordById('users', userId)
                        try {
                          o.mentoradoNome = String(u.getString('name') || '')
                        } catch (_) {}
                        try {
                          o.mentoradoEmail = String(u.getString('email') || '').trim()
                        } catch (_) {
                          o.mentoradoEmail = String(u.email() || '').trim()
                        }
                      } catch (uErr) {
                        console.error('[mentorship-email] usuário não encontrado: ' + userId)
                      }
                    }
                    var mentorId = String(booking.getString('mentor') || '')
                    if (mentorId) {
                      try {
                        var m = $app.findRecordById('mentors', mentorId)
                        o.mentorNome = String(m.getString('name') || '')
                        o.mentorEmail = String(m.getString('email') || '').trim()
                      } catch (mErr) {
                        console.error('[mentorship-email] mentor não encontrado: ' + mentorId)
                      }
                    }
                    var msId = String(booking.getString('mentorship') || '')
                    if (msId) {
                      try {
                        o.mentorshipTitulo = String(
                          $app.findRecordById('mentorships', msId).getString('title') || '',
                        )
                      } catch (msErr) {
                        console.error('[mentorship-email] mentorship não encontrado: ' + msId)
                      }
                    }
                    return o
                  }
                  function mentEmailsConfirmacao(booking) {
                    var bookingId = String(booking.id || '')
                    try {
                      if (booking.getBool('email_confirmacao_enviado')) {
                        console.log(
                          '[mentorship-email] confirmação já enviada p/ booking=' + bookingId,
                        )
                        return { ok: true, okMentorado: true, okMentor: true, jaEnviado: true }
                      }
                    } catch (_) {}
                    if (String(booking.getString('link_status') || '') !== 'ok') {
                      console.error(
                        '[mentorship-email] confirmação NÃO enviada (link_status != ok): booking=' +
                          bookingId,
                      )
                      return {
                        ok: false,
                        okMentorado: false,
                        okMentor: false,
                        erro: 'link_status != ok',
                      }
                    }
                    var o = mentEmailMontarOpcoes(booking)
                    if (!o.meetLink) {
                      console.error(
                        '[mentorship-email] confirmação sem meet_link: booking=' + bookingId,
                      )
                      return {
                        ok: false,
                        okMentorado: false,
                        okMentor: false,
                        erro: 'sem meet_link',
                      }
                    }
                    var userRel = String(booking.getString('user') || '')
                    var okMentorado = false
                    var okMentor = false
                    if (o.mentoradoEmail) {
                      try {
                        var htmlM = mentEmailShell(
                          mentEmailOpcoesMentorado(
                            o,
                            'MENTORIA CONFIRMADA',
                            '📅',
                            'Sua mentoria está confirmada!',
                            'O pagamento foi confirmado e o link da sua sessão já está pronto. Confira os detalhes:',
                          ),
                        )
                        var rM = mentEmailEnviarBrevo(
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          'Sua mentoria está confirmada — ' +
                            mentEmailDataCurta(o.startAt) +
                            ' — Educação SST',
                          htmlM,
                        )
                        okMentorado = rM.ok
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          rM.ok,
                          userRel,
                          rM.erro,
                        )
                      } catch (eM) {
                        console.error(
                          '[mentorship-email] erro confirmação mentorado: ' + eM.message,
                        )
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentoradoEmail,
                          o.mentoradoNome,
                          false,
                          userRel,
                          eM.message,
                        )
                      }
                    } else {
                      console.error(
                        '[mentorship-email] booking=' + bookingId + ' sem e-mail do mentorado',
                      )
                    }
                    if (o.mentorEmail) {
                      try {
                        var htmlT = mentEmailShell(
                          mentEmailOpcoesMentor(
                            o,
                            'NOVA SESSÃO CONFIRMADA',
                            '📅',
                            'Nova mentoria confirmada',
                            'Uma nova sessão de mentoria foi confirmada, com o pagamento já aprovado. Detalhes:',
                          ),
                        )
                        var rT = mentEmailEnviarBrevo(
                          o.mentorEmail,
                          o.mentorNome,
                          'Nova mentoria confirmada — ' +
                            mentEmailDataCurta(o.startAt) +
                            ' — Educação SST',
                          htmlT,
                        )
                        okMentor = rT.ok
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentorEmail,
                          o.mentorNome,
                          rT.ok,
                          userRel,
                          rT.erro,
                        )
                      } catch (eT) {
                        console.error('[mentorship-email] erro confirmação mentor: ' + eT.message)
                        mentEmailLogar(
                          'mentoria_confirmacao',
                          o.mentorEmail,
                          o.mentorNome,
                          false,
                          userRel,
                          eT.message,
                        )
                      }
                    } else {
                      okMentor = true
                      console.log(
                        '[mentorship-email] booking=' +
                          bookingId +
                          ' mentor sem e-mail — confirmação dispensada',
                      )
                    }
                    var ambosOk = okMentorado && okMentor
                    if (ambosOk) {
                      try {
                        booking.set('email_confirmacao_enviado', true)
                        $app.save(booking)
                        console.log(
                          '[mentorship-email] confirmação enviada (mentorado+mentor) p/ booking=' +
                            bookingId,
                        )
                      } catch (flagErr) {
                        console.error(
                          '[mentorship-email] falha ao gravar email_confirmacao_enviado: ' +
                            flagErr.message,
                        )
                      }
                    } else {
                      mentEmailLogIntegracao(booking, {
                        ts: new Date().toISOString(),
                        origem: 'ipag_webhook',
                        acao: 'email_confirmacao',
                        resultado: 'erro',
                        erro:
                          'mentorado=' +
                          (okMentorado ? 'ok' : 'falha') +
                          ', mentor=' +
                          (okMentor ? 'ok' : 'falha'),
                      })
                    }
                    return { ok: ambosOk, okMentorado: okMentorado, okMentor: okMentor }
                  }
                  mentResEmails = mentEmailsConfirmacao(mentBooking)
                } catch (mentEmailErr) {
                  console.error(
                    '[ipag-webhook][mentorship] erro no envio de confirmações: ' +
                      (mentEmailErr && mentEmailErr.message ? mentEmailErr.message : mentEmailErr),
                  )
                }
                console.log(
                  '[ipag-webhook][mentorship] confirmação email mentorado=' +
                    (mentResEmails.okMentorado ? 'ok' : 'falha') +
                    ', mentor=' +
                    (mentResEmails.okMentor ? 'ok' : 'falha') +
                    (mentResEmails.jaEnviado ? ' (já enviado antes)' : ''),
                )
              } catch (saveMeetErr) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar Meet na reserva: ' +
                    saveMeetErr.message,
                )
              }
            } else {
              var mentErroMsg = String((resultadoMeet && resultadoMeet.erro) || 'erro desconhecido')
              console.error(
                '[ipag-webhook][mentorship] booking=' +
                  mentBookingId +
                  ' FALHA ao criar Meet: ' +
                  mentErroMsg,
              )
              try {
                mentBooking.set('link_status', 'erro_link')
                $app.save(mentBooking)
              } catch (stErr1) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar link_status: ' + stErr1.message,
                )
              }
              // JSVM: mentMeetLogAppend do callback POST não é visível aqui
              // (não é top-level) — mesma função, definida neste callback.
              function mentMeetLogAppend(rec, entrada) {
                var atual = []
                try {
                  var raw = String(rec.getString('log_integracao') || '').trim()
                  if (raw !== '' && raw !== '[]' && raw !== 'null') {
                    var parsed = JSON.parse(raw)
                    if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
                  }
                } catch (_) {
                  atual = []
                }
                atual.push(entrada)
                while (atual.length > 30) atual.shift()
                try {
                  rec.set('log_integracao', atual)
                } catch (setArrErr) {
                  rec.set('log_integracao', JSON.stringify(atual))
                }
              }
              var entradaLog = {
                ts: new Date().toISOString(),
                origem: 'ipag_webhook',
                acao: 'criar_meet',
                resultado: 'erro',
                erro: mentErroMsg,
              }
              try {
                mentMeetLogAppend(mentBooking, entradaLog)
              } catch (lgErr0) {
                console.error(
                  '[ipag-webhook][mentorship] falha ao gravar log_integracao: ' + lgErr0.message,
                )
              }
            }
          }

          if (!mentExpired) {
            // RAMO (a): booking 'reservado' deste pagamento, dentro da janela
            // de 30 min => slot 'vendido' + booking 'confirmado'
            mentVender()
          } else if (mentSlotDeOutro) {
            // RAMO (b): expirou e o horário já é de OUTRA pessoa (ou foi
            // bloqueado) => NÃO mexe no slot; marca reembolso e avisa o admin
            try {
              record.set('refund_flag', true)
              $app.save(record)
            } catch (mentRfErr) {
              console.error(
                '[ipag-webhook][mentorship] falha ao marcar refund_flag: ' + mentRfErr.message,
              )
            }

            // Idempotência do e-mail: um refund_alert por pagamento
            var mentJaAvisado = false
            try {
              var mentPaymentCreated = String(record.getString('created') || '')
              var mentLogFilter =
                "email_type = 'refund_alert' && user = '" +
                String(userId) +
                "'" +
                (mentPaymentCreated ? " && created >= '" + mentPaymentCreated + "'" : '')
              mentJaAvisado =
                $app.findRecordsByFilter('email_logs', mentLogFilter, '', 1, 0).length > 0
            } catch (_) {
              mentJaAvisado = false
            }

            if (!mentJaAvisado) {
              var mentUserName = ''
              var mentUserEmail = ''
              try {
                var mentUser = $app.findRecordById('users', String(userId))
                mentUserName = String(mentUser.getString('name') || '')
                try {
                  mentUserEmail = String(mentUser.getString('email') || '').trim()
                } catch (_) {
                  mentUserEmail = String(mentUser.email() || '').trim()
                }
              } catch (mentUsErr) {
                console.error(
                  '[ipag-webhook][mentorship] usuário não encontrado p/ reembolso: ' +
                    mentUsErr.message,
                )
              }

              var mentValor = 0
              try {
                mentValor = Number(record.getFloat('amount')) || 0
              } catch (_) {}
              var mentValorTxt = 'R$ ' + mentValor.toFixed(2).replace('.', ',')

              var mentHorario = mentStartAt || 'não informado'
              try {
                var mentDMs = Date.parse(mentStartAt)
                if (!isNaN(mentDMs)) {
                  var mentIso = new Date(mentDMs - 3 * 3600000).toISOString()
                  var mentP = mentIso.substring(0, 16).replace('T', ' ')
                  mentHorario =
                    mentP.substring(8, 10) +
                    '/' +
                    mentP.substring(5, 7) +
                    '/' +
                    mentP.substring(0, 4) +
                    ' às ' +
                    mentP.substring(11, 16)
                }
              } catch (_) {}

              var mentTitulo = ''
              try {
                var mentMsId = String(mentBooking.getString('mentorship') || '')
                if (mentMsId) {
                  mentTitulo = String(
                    $app.findRecordById('mentorships', mentMsId).getString('title') || '',
                  )
                }
              } catch (_) {}

              var mentBrevoKey = String(
                $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
              ).trim()
              if (!mentBrevoKey) {
                console.error(
                  '[ipag-webhook][mentorship] BREVO_API_KEY ausente — reembolso não avisado',
                )
              } else {
                var mentSent = false
                var mentErrMsg = ''
                try {
                  var mentRes = $http.send({
                    url: 'https://api.brevo.com/v3/smtp/email',
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'api-key': mentBrevoKey,
                      Accept: 'application/json',
                    },
                    body: JSON.stringify({
                      sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
                      to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
                      subject: 'Reembolso necessário — mentoria',
                      htmlContent:
                        '<p>Um pagamento de mentoria foi confirmado, mas o horário escolhido não pôde ser garantido — o slot já havia sido reservado/vendido para outra pessoa após a expiração da reserva original (30 min).</p>' +
                        '<p><strong>Comprador:</strong> ' +
                        (mentUserName || '—') +
                        (mentUserEmail ? ' (' + mentUserEmail + ')' : '') +
                        '</p>' +
                        '<p><strong>Valor a reembolsar:</strong> ' +
                        mentValorTxt +
                        '</p>' +
                        '<p><strong>Horário:</strong> ' +
                        mentHorario +
                        '</p>' +
                        (mentTitulo ? '<p><strong>Mentoria:</strong> ' + mentTitulo + '</p>' : '') +
                        '<p><strong>Pagamento (order_id):</strong> ' +
                        String(orderId) +
                        '</p>' +
                        '<p>O pagamento foi marcado para reembolso no painel (refund_flag). Nenhum horário foi alterado.</p>',
                    }),
                    timeout: 15,
                  })
                  mentSent = mentRes.statusCode >= 200 && mentRes.statusCode < 300
                  if (!mentSent) {
                    mentErrMsg =
                      'HTTP ' +
                      mentRes.statusCode +
                      ': ' +
                      (mentRes.body
                        ? String.fromCharCode.apply(null, new Uint8Array(mentRes.body))
                        : 'sem corpo')
                  }
                } catch (mentMailErr) {
                  mentErrMsg = mentMailErr.message
                }
                try {
                  var mentLogsCol = $app.findCollectionByNameOrId('email_logs')
                  var mentLog = new Record(mentLogsCol)
                  mentLog.set('recipient_email', 'mateus@educacaosst.com.br')
                  mentLog.set('recipient_name', 'Mateus')
                  mentLog.set('email_type', 'refund_alert')
                  mentLog.set('sent', mentSent)
                  if (mentSent) mentLog.set('sent_at', new Date().toISOString())
                  mentLog.set('error_message', mentErrMsg)
                  mentLog.set('user', String(userId))
                  $app.save(mentLog)
                } catch (mentLogErr) {
                  console.error(
                    '[ipag-webhook][mentorship] falha ao gravar email_log de reembolso: ' +
                      mentLogErr.message,
                  )
                }
                console.log(
                  '[ipag-webhook][mentorship] reembolso ' +
                    (mentSent ? 'avisado ao admin' : 'FALHOU ao avisar: ' + mentErrMsg) +
                    ' (payment=' +
                    orderId +
                    ')',
                )
              }
            } else {
              console.log(
                '[ipag-webhook][mentorship] refund_alert já enviado para payment=' + orderId,
              )
            }
          } else if (mentSlotPodeVender) {
            // RAMO (c): expirou mas o slot segue livre (ou preso a reserva
            // expirada/órfã, que é recapturável) => vende normalmente
            mentVender()
          } else {
            console.error(
              '[ipag-webhook][mentorship] payment=' +
                orderId +
                ': slot ' +
                (mentSlotId || 'indefinido') +
                ' indisponível para confirmação — revisão manual necessária',
            )
          }
        } else {
          console.error(
            '[ipag-webhook][mentorship] payment=' +
              orderId +
              ' sem booking vinculado — revisão manual necessária',
          )
        }
      }
    } catch (mentBlockErr) {
      console.error(
        '[ipag-webhook][mentorship] erro no bloco de mentoria: ' +
          (mentBlockErr && mentBlockErr.message ? mentBlockErr.message : mentBlockErr),
      )
    }
  }

  var tDbEnd = Date.now() - tDbStart
  console.log('[ipag-webhook] timing db_updates=' + tDbEnd + 'ms')

  // 3. Processamento de Brevo (e-mail e lista de contatos)
  if (emailDataToSend) {
    var brevoKey = $secrets.get('BREVO_API_KEY')
    if (brevoKey) {
      var isUpgrade =
        emailDataToSend.oldTier &&
        emailDataToSend.oldTier !== 'free' &&
        emailDataToSend.oldTier !== emailDataToSend.tier
      var emailType = isUpgrade ? 'upgrade' : 'payment_confirmed'
      var planLabel =
        emailDataToSend.tier === 'ouro'
          ? 'Ouro'
          : emailDataToSend.tier === 'prata'
            ? 'Prata'
            : emailDataToSend.planName || 'Premium'
      var emailSubject = isUpgrade
        ? 'Seu plano foi atualizado — Educação SST'
        : 'Pagamento Confirmado — Educação SST'

      var headerBadge = isUpgrade ? 'UPGRADE CONFIRMADO' : 'PAGAMENTO CONFIRMADO'
      var headerColor = isUpgrade ? '#E8792B' : '#2E9E6D'
      var badgeBg = isUpgrade ? '#FED7AA' : '#D1FAE5'
      var badgeColor = isUpgrade ? '#9A3412' : '#065F46'
      var iconChar = isUpgrade ? '⬆' : '✓'
      var headingText = isUpgrade ? 'Seu plano foi atualizado!' : 'Pagamento Confirmado!'
      var messageBody = isUpgrade
        ? 'Parabéns! Seu plano foi atualizado para o <strong>Plano ' +
          planLabel +
          '</strong>. Aproveite todos os benefícios da sua nova assinatura anual na plataforma Educação SST.'
        : 'Seu pagamento foi confirmado com sucesso! Sua <strong>assinatura anual</strong> do plano <strong>' +
          (emailDataToSend.planName || 'Plano ' + planLabel) +
          '</strong> está ativa. Você já pode acessar todos os conteúdos exclusivos da plataforma Educação SST.'

      // BLOCO 2 — resumo da assinatura anual: plano, validade (dd/mm/aaaa) e valor pago
      var formatBRLHook = function (v) {
        var n = Number(v) || 0
        return 'R$ ' + n.toFixed(2).replace('.', ',')
      }
      var validityBR = ''
      if (emailDataToSend.contractEnd && /^\d{4}-\d{2}-\d{2}/.test(emailDataToSend.contractEnd)) {
        var vParts = emailDataToSend.contractEnd.substring(0, 10).split('-')
        validityBR = vParts[2] + '/' + vParts[1] + '/' + vParts[0]
      }
      var summaryRows = ''
      summaryRows +=
        '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Plano</td>' +
        '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">' +
        (emailDataToSend.planName || 'Plano ' + planLabel) +
        '</td></tr>'
      summaryRows +=
        '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Modalidade</td>' +
        '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">Assinatura anual</td></tr>'
      if (validityBR) {
        summaryRows +=
          '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Válido até</td>' +
          '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">' +
          validityBR +
          '</td></tr>'
      }
      summaryRows +=
        '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;">Valor pago</td>' +
        '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;">' +
        formatBRLHook(emailDataToSend.paidAmount) +
        '</td></tr>'
      var summaryTable =
        '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">' +
        summaryRows +
        '</table>'

      var htmlContent =
        '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>' +
        '<body style="margin:0;padding:0;font-family:Georgia,serif;background:#0f172a;">' +
        '<table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:48px 0;">' +
        '<tr><td align="center">' +
        '<table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 25px 50px -12px rgba(0,0,0,.5);">' +
        '<tr><td style="padding:40px 48px 36px;text-align:center;border-top:6px solid ' +
        headerColor +
        ';">' +
        '<p style="margin:0;font-size:14px;color:#94a3b8;letter-spacing:1px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>' +
        '</td></tr>' +
        '<tr><td style="padding:0 48px 28px;text-align:center;">' +
        '<span style="display:inline-block;padding:8px 24px;background:' +
        badgeBg +
        ';border-radius:50px;font-size:13px;font-weight:700;color:' +
        badgeColor +
        ';letter-spacing:1px;">' +
        headerBadge +
        '</span>' +
        '</td></tr>' +
        '<tr><td style="padding:0 48px 48px;">' +
        '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding-bottom:32px;">' +
        '<div style="width:72px;height:72px;background:' +
        badgeBg +
        ';border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto;">' +
        '<span style="font-size:36px;">' +
        iconChar +
        '</span>' +
        '</div>' +
        '</td></tr></table>' +
        '<h2 style="margin:0 0 24px;font-size:26px;color:#1e293b;letter-spacing:-.3px;text-align:center;">' +
        headingText +
        '</h2>' +
        '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">Olá <strong>' +
        emailDataToSend.userName +
        '</strong>,</p>' +
        '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">' +
        messageBody +
        '</p>' +
        summaryTable +
        '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 32px;">' +
        '<a href="https://www.educacaosst.com.br/plataforma" style="display:inline-block;padding:16px 48px;background:#facc15;color:#0f172a;font-weight:700;text-decoration:none;border-radius:10px;font-size:17px;letter-spacing:.3px;box-shadow:0 4px 14px rgba(250,204,21,.4);">Acessar Plataforma</a>' +
        '</td></tr></table>' +
        '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid #e2e8f0;padding-top:24px;">' +
        '<p style="margin:0;font-size:14px;line-height:1.6;color:#64748b;">Aproveite todos os recursos disponíveis no seu plano. Em caso de dúvidas, entre em contato com nossa equipe de suporte.</p>' +
        '</td></tr></table>' +
        '</td></tr>' +
        '<tr><td style="background:#f8fafc;padding:28px 48px;text-align:center;border-top:1px solid #e2e8f0;">' +
        '<p style="margin:0;font-size:13px;color:#94a3b8;">© 2024 Educação SST — Todos os direitos reservados.</p>' +
        '</td></tr>' +
        '</table></td></tr></table></body></html>'

      var emailSent = false
      var errorMsg = ''
      var tEmailStart = Date.now()
      try {
        var emailRes = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
            to: [{ email: emailDataToSend.userEmail, name: emailDataToSend.userName }],
            subject: emailSubject,
            htmlContent: htmlContent,
          }),
          timeout: 4,
        })

        var tEmailEnd = Date.now() - tEmailStart
        console.log(
          '[ipag-webhook] timing brevo_email=' + tEmailEnd + 'ms status=' + emailRes.statusCode,
        )

        if (emailRes.statusCode >= 200 && emailRes.statusCode < 300) {
          emailSent = true
          $app
            .logger()
            .info(
              '[ipag-webhook] Email de assinatura/upgrade enviado via Brevo',
              'email',
              emailDataToSend.userEmail,
              'duration_ms',
              tEmailEnd,
            )
        } else {
          var errBody = emailRes.body
            ? String.fromCharCode.apply(null, new Uint8Array(emailRes.body))
            : 'unknown'
          errorMsg = errBody
          $app
            .logger()
            .error(
              '[ipag-webhook] Falha no envio do email Brevo',
              'status',
              emailRes.statusCode,
              'body',
              errBody,
              'duration_ms',
              tEmailEnd,
            )
        }
      } catch (mailErr) {
        var tEmailFail = Date.now() - tEmailStart
        errorMsg = mailErr.message
        console.log(
          '[ipag-webhook] timing brevo_email_error=' + tEmailFail + 'ms error=' + mailErr.message,
        )
        $app
          .logger()
          .error(
            '[ipag-webhook] Erro/timeout ao enviar email via Brevo',
            'duration_ms',
            tEmailFail,
            'error',
            mailErr.message,
          )
      }

      // Sincronização secundária com contato Brevo (timeout ultra-curto de 2s)
      var brevoSynced = false
      var brevoStatus = 0
      var tContactStart = Date.now()
      try {
        var contactRes = $http.send({
          url: 'https://api.brevo.com/v3/contacts',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
          body: JSON.stringify({
            email: emailDataToSend.userEmail,
            attributes: {
              NOME: emailDataToSend.userName,
              PLAN: emailDataToSend.planName || emailDataToSend.tier,
            },
            listIds: [7],
            updateEnabled: true,
          }),
          timeout: 2,
        })
        var tContactEnd = Date.now() - tContactStart
        brevoStatus = contactRes.statusCode
        brevoSynced = contactRes.statusCode >= 200 && contactRes.statusCode < 300
        console.log(
          '[ipag-webhook] timing brevo_contact_sync=' +
            tContactEnd +
            'ms status=' +
            contactRes.statusCode,
        )
      } catch (cErr) {
        var tContactFail = Date.now() - tContactStart
        console.log(
          '[ipag-webhook] timing brevo_contact_sync_error=' +
            tContactFail +
            'ms error=' +
            cErr.message,
        )
      }

      try {
        var logsCol = $app.findCollectionByNameOrId('email_logs')
        var logRecord = new Record(logsCol)
        logRecord.set('recipient_email', emailDataToSend.userEmail)
        logRecord.set('recipient_name', emailDataToSend.userName)
        logRecord.set('email_type', emailType)
        logRecord.set('sent', emailSent)
        logRecord.set('sent_at', emailSent ? new Date().toISOString() : '')
        logRecord.set('brevo_synced', brevoSynced)
        logRecord.set('brevo_list_id', 7)
        logRecord.set('brevo_status', brevoStatus || (emailSent ? 200 : 500))
        logRecord.set('error_message', errorMsg)
        logRecord.set('user', emailDataToSend.userId)
        if (emailDataToSend.subscriptionId) {
          logRecord.set('subscription', emailDataToSend.subscriptionId)
        }
        $app.save(logRecord)
      } catch (logErr) {
        $app.logger().error('[ipag-webhook] Erro ao gravar email_log', 'error', logErr.message)
      }
    }
  }

  // BLOCO 4 — e-mail de confirmação de compra avulsa de revista
  if (magazineEmailData) {
    var brevoKeyMag2 = $secrets.get('BREVO_API_KEY')
    if (brevoKeyMag2) {
      try {
        var mTitle2 = magazineEmailData.title
        var mMatch2 = mTitle2.match(/n[ºo°.]?\s*(\d+)/i)
        var mNum2 = mMatch2 ? mMatch2[1] : ''
        var mDisplay2 = mNum2 ? 'Edição nº ' + mNum2 : mTitle2
        var fmtBRLMag2 = function (v) {
          var n = Number(v) || 0
          return 'R$ ' + n.toFixed(2).replace('.', ',')
        }
        var magHtml2 =
          '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>' +
          '<body style="margin:0;padding:0;font-family:Georgia,serif;background:#0f172a;">' +
          '<table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:48px 0;">' +
          '<tr><td align="center">' +
          '<table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 25px 50px -12px rgba(0,0,0,.5);">' +
          '<tr><td style="padding:40px 48px 36px;text-align:center;border-top:6px solid #2E9E6D;">' +
          '<p style="margin:0;font-size:14px;color:#94a3b8;letter-spacing:1px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>' +
          '</td></tr>' +
          '<tr><td style="padding:0 48px 28px;text-align:center;">' +
          '<span style="display:inline-block;padding:8px 24px;background:#D1FAE5;border-radius:50px;font-size:13px;font-weight:700;color:#065F46;letter-spacing:1px;">COMPRA CONFIRMADA</span>' +
          '</td></tr>' +
          '<tr><td style="padding:0 48px 48px;">' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding-bottom:32px;">' +
          '<div style="width:72px;height:72px;background:#D1FAE5;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto;">' +
          '<span style="font-size:36px;">✓</span>' +
          '</div>' +
          '</td></tr></table>' +
          '<h2 style="margin:0 0 24px;font-size:26px;color:#1e293b;letter-spacing:-.3px;text-align:center;">Sua revista está liberada!</h2>' +
          '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">Olá <strong>' +
          magazineEmailData.userName +
          '</strong>,</p>' +
          '<p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#334155;">Seu pagamento foi confirmado e a <strong>' +
          mDisplay2 +
          '</strong> da Revista Educação SST já está disponível para leitura.</p>' +
          '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">' +
          '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Produto</td>' +
          '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;border-bottom:1px solid #e2e8f0;">' +
          mDisplay2 +
          '</td></tr>' +
          '<tr><td style="padding:8px 16px;font-size:14px;color:#334155;">Valor pago</td>' +
          '<td style="padding:8px 16px;font-size:14px;color:#0f172a;font-weight:700;text-align:right;">' +
          fmtBRLMag2(magazineEmailData.amount) +
          '</td></tr>' +
          '</table>' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 32px;">' +
          '<a href="https://www.educacaosst.com.br/plataforma/revista/' +
          magazineEmailData.magazineId +
          '" style="display:inline-block;padding:16px 48px;background:#facc15;color:#0f172a;font-weight:700;text-decoration:none;border-radius:10px;font-size:17px;letter-spacing:.3px;box-shadow:0 4px 14px rgba(250,204,21,.4);">Ler agora</a>' +
          '</td></tr></table>' +
          '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid #e2e8f0;padding-top:24px;">' +
          '<p style="margin:0;font-size:14px;line-height:1.6;color:#64748b;">Em caso de dúvidas, entre em contato com nossa equipe de suporte.</p>' +
          '</td></tr></table>' +
          '</td></tr>' +
          '<tr><td style="background:#f8fafc;padding:28px 48px;text-align:center;border-top:1px solid #e2e8f0;">' +
          '<p style="margin:0;font-size:13px;color:#94a3b8;">© 2024 Educação SST — Todos os direitos reservados.</p>' +
          '</td></tr>' +
          '</table></td></tr></table></body></html>'
        var magSent2 = false
        var magErrMsg2 = ''
        var magStatus2 = 0
        try {
          var magRes2 = $http.send({
            url: 'https://api.brevo.com/v3/smtp/email',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'api-key': brevoKeyMag2 },
            body: JSON.stringify({
              sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
              to: [{ email: magazineEmailData.userEmail, name: magazineEmailData.userName }],
              subject: 'Sua revista está liberada — Educação SST',
              htmlContent: magHtml2,
            }),
            timeout: 4,
          })
          magStatus2 = magRes2.statusCode
          magSent2 = magRes2.statusCode >= 200 && magRes2.statusCode < 300
          if (!magSent2) {
            var magErrBody2 = magRes2.body
              ? String.fromCharCode.apply(null, new Uint8Array(magRes2.body))
              : 'unknown'
            magErrMsg2 = magErrBody2
            $app
              .logger()
              .error(
                '[ipag-webhook] Falha no envio do email de revista',
                'status',
                magRes2.statusCode,
                'body',
                magErrBody2,
              )
          }
        } catch (magMailErr2) {
          magErrMsg2 = magMailErr2.message
          $app
            .logger()
            .error(
              '[ipag-webhook] Erro/timeout ao enviar email de revista',
              'error',
              magMailErr2.message,
            )
        }
        try {
          var magLogsCol2 = $app.findCollectionByNameOrId('email_logs')
          var magLog2 = new Record(magLogsCol2)
          magLog2.set('recipient_email', magazineEmailData.userEmail)
          magLog2.set('recipient_name', magazineEmailData.userName)
          magLog2.set('email_type', 'magazine_purchase')
          magLog2.set('sent', magSent2)
          magLog2.set('sent_at', magSent2 ? new Date().toISOString() : '')
          magLog2.set('brevo_synced', magSent2)
          magLog2.set('brevo_status', magStatus2 || (magSent2 ? 200 : 500))
          magLog2.set('error_message', magErrMsg2)
          magLog2.set('user', magazineEmailData.userId)
          $app.save(magLog2)
        } catch (magLogErr2) {
          $app
            .logger()
            .error(
              '[ipag-webhook] Erro ao gravar email_log de revista',
              'error',
              magLogErr2.message,
            )
        }
      } catch (magBlockErr2) {
        $app
          .logger()
          .error('[ipag-webhook] Erro no bloco de email de revista', 'error', magBlockErr2.message)
      }
    }
  }

  var totalTime = Date.now() - t0
  console.log('[ipag-webhook] <<< END order_id=' + orderId + ' total=' + totalTime + 'ms')

  return e.json(200, {
    received: true,
    verified: true,
    status: mappedStatus,
    duration_ms: totalTime,
  })
})
