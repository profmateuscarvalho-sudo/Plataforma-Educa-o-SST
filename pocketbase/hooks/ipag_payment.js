// Checkout de cursos/mentorias via iPag com tokenização server-side.
//
// Fluxo: o frontend primeiro chama POST /backend/v1/ipag/tokenize-card
// (ipag_tokenize_card.js) e depois envia aqui APENAS o token + bandeira.
// Este hook valida o payload, chama POST /service/payment do iPag com o
// token e grava o pagamento.
//
// SEGURANÇA: este endpoint NUNCA recebe número de cartão nem CVV — apenas
// o token gerado server-side. Nada sensível é gravado em banco ou logado.
// Quando o iPag recusa, a razão real retornada por ele (sanitizada) é
// repassada ao frontend.
//
// BLOCO 3 — desconto de 30% em mentorias para Prata/Ouro, calculado AQUI no
// servidor; o amount vindo do navegador é ignorado.
//
// IMPORTANTE (limitação da JSVM desta plataforma): callbacks executam em pool
// separado — NÃO referencie declarações top-level dentro deles. Todo helper é
// declarado DENTRO do corpo do callback.
routerAdd(
  'POST',
  '/backend/v1/ipag/pay',
  (e) => {
    const body = e.requestInfo().body || {}
    const userId = e.auth ? e.auth.id : ''
    if (!userId) throw new UnauthorizedError('auth required')

    if (!body.card_token) {
      throw new BadRequestError(
        'Token do cartão ausente. Tokenize o cartão via /backend/v1/ipag/tokenize-card antes de pagar.',
      )
    }

    // --- tier efetivo (inline — JSVM: nada de top-level) ---
    // 1 = Free, 2 = Prata, 3 = Ouro, 4 = admin. Tier do usuário SÓ vale com
    // contract_end_date >= hoje (fuso SP, UTC-3 fixo); vencido = Free. Um
    // subscription 'active' de plano Prata/Ouro com contrato vigente também
    // conta (o webhook pode atualizar apenas um dos lugares).
    function nivelEfetivo(uid) {
      if (!uid) return 1
      var rec = null
      try {
        rec = $app.findRecordById('users', uid)
      } catch (_) {
        return 1
      }
      var hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
      var best = 1
      var role = ''
      try {
        role = String(rec.getString('role') || '')
      } catch (_) {}
      if (role === 'admin') return 4
      var fim = ''
      try {
        fim = String(rec.getString('contract_end_date') || '').trim()
      } catch (_) {}
      var contratoOk = !fim || fim.slice(0, 10) >= hoje
      var t = ''
      try {
        t = String(rec.getString('plan_tier') || '').toLowerCase()
      } catch (_) {}
      if (contratoOk && t === 'ouro') best = 3
      else if (contratoOk && t === 'prata') best = 2
      try {
        var subs = $app.findRecordsByFilter(
          'subscriptions',
          "user = '" + uid + "' && status = 'active'",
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
          if (nome.indexOf('ouro') !== -1) best = Math.max(best, 3)
          else if (nome.indexOf('prata') !== -1) best = Math.max(best, 2)
        }
      } catch (_) {}
      return best
    }

    // Preço resolvido no SERVIDOR a partir do cadastro (nunca confiar no amount
    // enviado pelo frontend). Cursos vêm de courses.price; mentorias de
    // mentorships.price. BLOCO 4: revista avulsa — preço via magazine_lib
    // (magazine_landing_page), cobrando cada edição pelo seu preço correto.
    var productType = body.product_type || 'course'
    var serverAmount = 0
    if (productType === 'magazine') {
      if (!body.magazine_id) {
        throw new BadRequestError('magazine_id é obrigatório para compra avulsa de revista')
      }
      try {
        $app.findRecordById('magazines', body.magazine_id)
      } catch (magErr) {
        throw new NotFoundError('Revista não encontrada.')
      }
      // INLINE OBRIGATÓRIO (JSVM): `magazineLib` (top-level de outro arquivo)
      // dava ReferenceError dentro do callback. Mesma lógica de
      // magazine_lib.js: edição do mês = revista mais recente; preços de
      // magazine_landing_page (atual 29.90 / anteriores 14.90 como fallback).
      var precoMag = (function () {
        function round2m(n) {
          return Math.round((n + Number.EPSILON) * 100) / 100
        }
        var latestId = ''
        try {
          var latest = $app.findRecordsByFilter('magazines', '', '-created', 1, 0)
          latestId = latest.length > 0 ? latest[0].id : ''
        } catch (_) {}
        var cur = 29.9
        var prev = 14.9
        try {
          var lp = $app.findRecordsByFilter('magazine_landing_page', '', '-created', 1, 0)
          if (lp.length > 0) {
            var c = Number(lp[0].get('current_issue_price')) || 0
            var p = Number(lp[0].get('previous_issue_price')) || 0
            if (c > 0) cur = c
            if (p > 0) prev = p
          }
        } catch (_) {}
        var isCurrent = !body.magazine_id || body.magazine_id === latestId
        var price = isCurrent ? cur : prev
        if (!(price > 0)) price = isCurrent ? 29.9 : 14.9
        return { price: round2m(price), isCurrent: isCurrent, latestId: latestId }
      })()
      serverAmount = precoMag.price
      console.log(
        '[ipag-pay][magazine] magazine_id=' +
          body.magazine_id +
          ' isCurrent=' +
          precoMag.isCurrent +
          ' serverAmount=' +
          serverAmount +
          ' (amount do frontend ignorado: ' +
          JSON.stringify(body.amount || null) +
          ')',
      )
    } else if (productType === 'course') {
      if (!body.course_id) {
        throw new BadRequestError('course_id é obrigatório para compra avulsa de curso')
      }
      var courseRec
      try {
        courseRec = $app.findRecordById('courses', body.course_id)
      } catch (courseErr) {
        throw new NotFoundError('Curso não encontrado.')
      }
      serverAmount = Number(courseRec.get('price') || 0)
      if (!(serverAmount > 0)) {
        throw new BadRequestError('Curso sem preço válido para compra avulsa.')
      }
    } else if (productType === 'mentorship') {
      if (!body.mentorship_id) {
        throw new BadRequestError('mentorship_id é obrigatório para compra avulsa de mentoria')
      }
      var mentorshipRec
      try {
        mentorshipRec = $app.findRecordById('mentorships', body.mentorship_id)
      } catch (mentErr) {
        throw new NotFoundError('Mentoria não encontrada.')
      }
      serverAmount = Number(mentorshipRec.get('price') || 0)
      // 30% de desconto para Prata/Ouro (nível >= 2). Free paga o preço cheio.
      var nivelPagador = nivelEfetivo(userId)
      if (nivelPagador >= 2) {
        var cheio = serverAmount
        serverAmount = Math.max(0.01, Math.round(cheio * 0.7 * 100) / 100)
        console.log(
          '[ipag-pay][mentorship] desconto 30% (nivel ' +
            nivelPagador +
            '): ' +
            cheio +
            ' -> ' +
            serverAmount,
        )
      }
      if (!(serverAmount > 0)) {
        throw new BadRequestError('Mentoria sem preço válido para compra avulsa.')
      }
    } else {
      if (!body.amount || body.amount <= 0) {
        throw new BadRequestError('amount is required and must be greater than 0')
      }
      serverAmount = body.amount
    }

    // CUPOM DE DESCONTO (opcional; sem cupom, NADA muda). REvalidação no
    // servidor DEPOIS de todo o cálculo (30% de mentoria etc.): ativo, não
    // vencido, usos < max_uses (pagos + pendentes <24h), applies_to cobrindo o
    // product_type. % sobre o total; fixo em R$; final nunca < R$ 5,00.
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
        console.error('[ipag-pay][cupom] falha ao buscar cupom: ' + cupQErr.message)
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
        if (String(cupAplica[ca]) === String(productType)) {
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
          console.error('[ipag-pay][cupom] falha ao contar usos: ' + cupDbErr.message)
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
          '[ipag-pay][cupom] ' +
            couponCode +
            ' (' +
            cupTipo +
            ' ' +
            cupValor +
            ') sobre ' +
            productType +
            ': desconto=' +
            couponDiscount +
            ' total=' +
            serverAmount,
        )
      }
    }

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
    var authBase64
    try {
      authBase64 = btoa(authString)
    } catch (_) {
      var bytes = []
      for (var i = 0; i < authString.length; i++) {
        bytes.push(authString.charCodeAt(i))
      }
      authBase64 = String.fromCharCode.apply(null, bytes)
    }

    // LIMITE DE TENTATIVAS DE CARTÃO (v0.0.440): no máximo 3 tentativas
    // recusadas por usuário a cada 30 minutos (contagem server-side em
    // payments: status='failed' criados na janela — toda cobrança deste
    // endpoint é cartão). Na 4ª, recusa ANTES de chamar o iPag e orienta Pix.
    var cutoffCard =
      new Date(Date.now() - 30 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 23) + 'Z'
    var recentFails = []
    try {
      recentFails = $app.findRecordsByFilter(
        'payments',
        "user = '" + userId + "' && status = 'failed' && created >= '" + cutoffCard + "'",
        '-created',
        10,
        0,
      )
    } catch (limErr) {
      console.error('[ipag-pay][limite] falha ao contar tentativas: ' + limErr.message)
    }
    if (recentFails.length >= 3) {
      console.log(
        '[ipag-pay][limite] ' +
          recentFails.length +
          ' recusas de cartão nos últimos 30min — bloqueando 4ª tentativa p/ user=' +
          userId,
      )
      throw new ApiError(
        429,
        'Limite de tentativas de cartão atingido. Por segurança, o pagamento com cartão está temporariamente indisponível para você. Pague no Pix à vista — a liberação é imediata.',
      )
    }

    // Cria o registro de pagamento pendente (order_id vem do próprio registro)
    var paymentsCol = $app.findCollectionByNameOrId('payments')
    var paymentRecord = new Record(paymentsCol)
    paymentRecord.set('user', userId)
    paymentRecord.set('amount', serverAmount)
    paymentRecord.set('status', 'pending')
    paymentRecord.set('product_type', productType)
    if (productType === 'course' && body.course_id) {
      paymentRecord.set('course_id', body.course_id)
    }
    // BLOCO 4 — grava a edição comprada (access_guard libera por este vínculo)
    if (productType === 'magazine' && body.magazine_id) {
      paymentRecord.set('magazine_id', body.magazine_id)
    }
    if (body.mentorship_id) {
      paymentRecord.set('mentorship_id', body.mentorship_id)
    }
    if (body.selected_slots) {
      paymentRecord.set('selected_slots', body.selected_slots)
    }
    // CUPOM — grava no payment o código e o desconto em R$ (0 = sem cupom)
    if (couponCode && couponDiscount > 0) {
      paymentRecord.set('coupon_code', couponCode)
      paymentRecord.set('discount_amount', couponDiscount)
    }
    try {
      $app.save(paymentRecord)
    } catch (err) {
      $app.logger().error('Failed to create payment record', 'error', err.message)
      throw new ApiError(500, 'Erro do servidor ao registrar o pagamento.')
    }
    var paymentRecordId = paymentRecord.id

    var customer = body.customer || {}

    // --- ANTIFRAUDE iPag (v0.0.438): payload completo do comprador ---
    // Antes enviávamos só name/cpf_cnpj/email/phone do customer. O antifraude
    // do iPag cancelava cartões APROVADOS pelo banco (cód. F1, score 0.09)
    // por falta de dados. Agora enviamos:
    //  - customer.billing_address (checkout do cartão coleta CEP, rua, número,
    //    bairro, cidade, UF via ViaCEP) — formato da doc: street, number,
    //    district, city, state, zipcode;
    //  - customer.ip — IP REAL do cliente, lido server-side do header
    //    X-Forwarded-For (primeiro IP); NUNCA do frontend;
    //  - antifraud.fingerprint — session_id gerado no checkout (doc iPag:
    //    campo aceito; provedores ClearSale/Cybersource/Konduto usam
    //    session id coletado no checkout);
    //  - payment.softdescriptor — descrição curta do produto na fatura;
    //  - campos ausentes: omitidos do JSON (nunca strings vazias no lugar).
    var custName = String(customer.name || '').trim()
    var custCpf = String(customer.cpf_cnpj || '').replace(/\D/g, '')
    var custEmail = String(customer.email || '').trim()
    var custPhone = String(customer.phone || '').replace(/\D/g, '')

    // Telefone com DDD: 10-11 dígitos é o formato aceito pela doc. Se o
    // usuário não tem telefone no cadastro, envia sem o campo.
    var phoneField = {}
    if (custPhone.length >= 10 && custPhone.length <= 11) {
      phoneField.phone = custPhone
    }

    // Endereço de cobrança: só monta com os campos que vierem preenchidos.
    // Aceita tanto customer.address (formato do checkout-address.ts:
    // zip_code/street/number/district/city/state) quanto chaves soltas.
    var addr = customer.address || customer.billing_address || body.address || {}
    var billing = {}
    if (addr.zip_code) billing.zipcode = String(addr.zip_code).replace(/\D/g, '')
    if (addr.street) billing.street = String(addr.street).trim().slice(0, 100)
    if (addr.number) billing.number = String(addr.number).trim().slice(0, 10)
    if (addr.district) billing.district = String(addr.district).trim().slice(0, 80)
    if (addr.city) billing.city = String(addr.city).trim().slice(0, 80)
    if (addr.state) billing.state = String(addr.state).trim().toUpperCase().slice(0, 2)

    // IP real do cliente: X-Forwarded-For pode ter "client, proxy1, proxy2" —
    // o primeiro é o cliente. Fallback X-Real-IP. Sem IP válido, omite o campo.
    var clientIp = ''
    var xff = ''
    try {
      xff = String(e.request.header.get('X-Forwarded-For') || '')
    } catch (xffErr) {
      console.error('[ipag-pay][antifraude] falha ao ler X-Forwarded-For: ' + xffErr.message)
      xff = ''
    }
    if (xff) {
      clientIp = xff.split(',')[0].trim()
    }
    if (!clientIp) {
      clientIp = String(e.request.header.get('X-Real-IP') || '').trim()
    }
    if (!clientIp) {
      clientIp = String(e.request.remoteAddr || '').trim()
    }
    clientIp = clientIp.replace(/^::ffff:/, '').replace(/^(::1|f[cde][0-9a-f]{2}:.*)$/, '')
    var ipField = {}
    if (clientIp && clientIp.indexOf(':') === -1 && /\d+\.\d+\.\d+\.\d+/.test(clientIp)) {
      ipField.ip = clientIp
    }

    // Fingerprint do antifraude: session_id coletado no checkout do cartão
    // (sessionStorage, id anônimo). Envia só se existir — campo opcional.
    var fingerprint = String(
      body.fingerprint || body.session_id || body.antifraud_fingerprint || '',
    ).trim()
    if (!fingerprint && typeof customer.fingerprint === 'string') {
      fingerprint = customer.fingerprint.trim()
    }

    // Descrição do produto (softdescriptor, máx 16 caracteres sem espaço) e
    // título real do produto comprado, resolvido server-side.
    var productTitle = ''
    try {
      if (productType === 'course' && body.course_id) {
        productTitle = String(
          $app.findRecordById('courses', body.course_id).getString('title') || '',
        )
      } else if (productType === 'mentorship' && body.mentorship_id) {
        productTitle = String(
          $app.findRecordById('mentorships', body.mentorship_id).getString('title') || '',
        )
      } else if (productType === 'magazine' && body.magazine_id) {
        productTitle = String(
          $app.findRecordById('magazines', body.magazine_id).getString('title') || '',
        )
      }
    } catch (_) {}
    productTitle = productTitle.trim().slice(0, 60)
    // FATURA DO CARTÃO (v0.0.440): SEMPRE o fixo "EDUCACAOSST" — curto, sem
    // acento/espaço. A descrição do produto NÃO vai para a fatura (só no log
    // server-side acima), para não estourar o limite do softdescriptor.
    var soft = 'EDUCACAOSST'

    // Monta o customer somente com os campos presentes (ausente ≠ string vazia)
    var custPayload = {}
    if (custName) custPayload.name = custName
    if (custCpf) custPayload.cpf_cnpj = custCpf
    if (custEmail) custPayload.email = custEmail
    for (var pf in phoneField) {
      if (Object.prototype.hasOwnProperty.call(phoneField, pf)) custPayload[pf] = phoneField[pf]
    }
    for (var ipf in ipField) {
      if (Object.prototype.hasOwnProperty.call(ipField, ipf)) custPayload[ipf] = ipField[ipf]
    }
    var hasBilling = false
    for (var bk in billing) {
      if (Object.prototype.hasOwnProperty.call(billing, bk)) {
        hasBilling = true
        break
      }
    }
    if (hasBilling) custPayload.billing_address = billing

    var paymentData = {
      amount: serverAmount,
      order_id: paymentRecordId,
      callback_url:
        'https://educacao-sst-premium-969c2.shrd00.internal.goskip.dev/backend/v1/ipag-webhook',
      customer: custPayload,
      payment: {
        type: 'card',
        method: body.card_method || 'visa',
        capture: true,
        installments: body.installments || 1,
        softdescriptor: soft,
        card: {
          token: body.card_token,
        },
      },
    }
    if (productTitle) {
      // Título real do produto: a doc v2 não lista `description` no topo do
      // payload — o que chega ao antifraude como item é o softdescriptor + o
      // valor. productTitle fica só no log (sem dado sensível).
      console.log('[ipag-pay][antifraude] productTitle=' + productTitle)
    }
    if (fingerprint) {
      paymentData.antifraud = { fingerprint: fingerprint }
    }
    console.log(
      '[ipag-pay][antifraude] productType=' +
        productType +
        ' amount=' +
        serverAmount +
        ' softdescriptor=' +
        soft +
        ' billingCampos=' +
        Object.keys(billing).join(',') +
        ' ip=' +
        (ipField.ip || 'ausente') +
        ' fingerprint=' +
        (fingerprint ? 'presente(len=' + fingerprint.length + ')' : 'ausente'),
    )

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
    } catch (httpErr) {
      console.error('[ipag-pay] falha de conexão com iPag: ' + httpErr.message)
      try {
        var recFail = $app.findRecordById('payments', paymentRecordId)
        recFail.set('status', 'failed')
        $app.save(recFail)
      } catch (_) {}
      throw new ApiError(502, 'Erro do servidor ao processar o pagamento. Tente novamente.')
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      var rawFail = ''
      if (res.raw) {
        rawFail = String(res.raw)
      } else if (res.body) {
        try {
          rawFail = String.fromCharCode.apply(null, new Uint8Array(res.body))
        } catch (_) {
          rawFail = String(res.body)
        }
      }
      // Nunca logar o corpo bruto (pode ecoar dados do pagador); só o status.
      console.error('[ipag-pay] iPag recusou o pagamento, status=' + res.statusCode)

      // Razão real do iPag, sanitizada (sem cartão/CVV/credenciais).
      var reason = ''
      try {
        var errData = JSON.parse(rawFail)
        var errMsg = errData.message || ''
        if (typeof errMsg === 'string' && errMsg.trim()) {
          reason = errMsg
        } else if (errMsg && typeof errMsg === 'object') {
          var parts = []
          for (var fk in errMsg) {
            if (
              Object.prototype.hasOwnProperty.call(errMsg, fk) &&
              errMsg[fk] &&
              errMsg[fk].length
            ) {
              for (var pj = 0; pj < errMsg[fk].length; pj++) {
                parts.push(String(errMsg[fk][pj]))
              }
            }
          }
          reason = parts.join('; ')
        }
      } catch (_) {}
      reason = String(reason || '')
        .replace(/\d{12,}/g, function (m) {
          return '****' + m.slice(-4)
        })
        .replace(/[`'\"]\s*\d{3,4}\s*[`'\"]/g, '`****`')
        .replace(/\b\d{3,4}\b/g, '****')
        .trim()
      if (apiKey) {
        reason = reason.split(apiKey).join('****')
      }

      // Grava código + mensagem da recusa no payment (painel Vendas exibe).
      var fraudCode = ''
      try {
        if (/F1|antifraude|anti-fraude|antifraud|fraud/i.test(reason) || /F1/.test(rawFail)) {
          fraudCode = 'F1'
        }
      } catch (_) {}
      try {
        var recRefused = $app.findRecordById('payments', paymentRecordId)
        recRefused.set('status', 'failed')
        recRefused.set('payment_code', fraudCode || 'HTTP_' + res.statusCode)
        recRefused.set('payment_message', reason || 'Pagamento recusado pelo iPag.')
        $app.save(recRefused)
      } catch (_) {}

      // E-MAIL AO ADMIN em recusa por ANTIFRAUDE (F1): nome, e-mail, telefone,
      // produto, valor e motivo. Brevo direto ($secrets BREVO_API_KEY — mesmo
      // padrão do painel de Vendas). Idempotência: no máximo 1 aviso por
      // cliente a cada 30 minutos, via email_logs (email_type='antifraud_alert').
      if (fraudCode) {
        var alreadyAlerted = false
        var cutoffAlert =
          new Date(Date.now() - 30 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 23) + 'Z'
        try {
          alreadyAlerted =
            $app.findRecordsByFilter(
              'email_logs',
              "user = '" +
                userId +
                "' && email_type = 'antifraud_alert' && created >= '" +
                cutoffAlert +
                "'",
              '-created',
              1,
              0,
            ).length > 0
        } catch (alDupErr) {
          console.error('[ipag-pay][antifraude] falha ao checar duplicidade: ' + alDupErr.message)
        }
        if (!alreadyAlerted) {
          var brevoKeyA = String(
            $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
          ).trim()
          var alertSent = false
          var alertErrMsg = ''
          if (brevoKeyA) {
            var alertHtml =
              '<p>Um pagamento com cartão foi recusado pela análise de segurança (código ' +
              fraudCode +
              ').</p><ul>' +
              '<li><b>Cliente:</b> ' +
              (custName || '—') +
              '</li>' +
              '<li><b>E-mail:</b> ' +
              (custEmail || '—') +
              '</li>' +
              '<li><b>Telefone:</b> ' +
              (custPhone || '—') +
              '</li>' +
              '<li><b>Produto:</b> ' +
              (productTitle || productType) +
              '</li>' +
              '<li><b>Valor:</b> R$ ' +
              serverAmount.toFixed(2).replace('.', ',') +
              '</li>' +
              '<li><b>Motivo (iPag):</b> ' +
              reason +
              '</li></ul>'
            try {
              var alertRes = $http.send({
                url: 'https://api.brevo.com/v3/smtp/email',
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'api-key': brevoKeyA },
                body: JSON.stringify({
                  sender: { name: 'Educação SST', email: 'noreply@educacaosst.com.br' },
                  to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
                  subject: '[ANTIFRAUDE] Cartão recusado na análise de segurança',
                  htmlContent: alertHtml,
                }),
                timeout: 8,
              })
              alertSent = alertRes.statusCode >= 200 && alertRes.statusCode < 300
              if (!alertSent) alertErrMsg = 'Brevo status=' + alertRes.statusCode
            } catch (alertHttpErr) {
              alertErrMsg = alertHttpErr.message
            }
          } else {
            alertErrMsg = 'BREVO_API_KEY ausente'
          }
          try {
            var logsColA = $app.findCollectionByNameOrId('email_logs')
            var logA = new Record(logsColA)
            logA.set('recipient_email', 'mateus@educacaosst.com.br')
            logA.set('recipient_name', 'Mateus')
            logA.set('email_type', 'antifraud_alert')
            logA.set('sent', alertSent)
            if (alertSent) logA.set('sent_at', new Date().toISOString())
            logA.set('error_message', alertErrMsg)
            logA.set('user', String(userId))
            $app.save(logA)
          } catch (logAErr) {
            console.error('[ipag-pay][antifraude] falha ao gravar email_log: ' + logAErr.message)
          }
          console.log(
            '[ipag-pay][antifraude] alerta admin: sent=' + alertSent + ' err=' + alertErrMsg,
          )
        }
      }
      throw new ApiError(402, reason || 'Pagamento recusado, tente outro cartão.')
    }

    var data = res.json || {}
    var attributes = data.attributes || data
    var rawStatus = ''
    if (attributes.status && typeof attributes.status === 'object' && attributes.status.message) {
      rawStatus = attributes.status.message
    } else if (attributes.status != null) {
      rawStatus = String(attributes.status)
    }
    var mappedStatus = mapStatus(rawStatus)
    var ipagUuid = data.uuid || attributes.uuid || ''

    try {
      var recOk = $app.findRecordById('payments', paymentRecordId)
      recOk.set('status', mappedStatus)
      if (ipagUuid) {
        recOk.set('ipag_id', ipagUuid)
      }
      $app.save(recOk)
    } catch (updErr) {
      $app
        .logger()
        .error(
          'Failed to update payment record',
          'recordId',
          paymentRecordId,
          'error',
          updErr.message,
        )
    }

    if (mappedStatus === 'failed') {
      // Transação enviada mas recusada pelo iPag: grava código + mensagem.
      try {
        var recFailSt = $app.findRecordById('payments', paymentRecordId)
        recFailSt.set('payment_code', rawStatus || 'failed')
        recFailSt.set('payment_message', rawStatus || 'Pagamento recusado pelo iPag.')
        $app.save(recFailSt)
      } catch (failStErr) {
        console.error(
          '[ipag-pay] falha ao gravar motivo da recusa: ' +
            (failStErr && failStErr.message ? failStErr.message : failStErr),
        )
      }
      if (String(rawStatus).toUpperCase().indexOf('F1') !== -1) {
        throw new ApiError(
          402,
          'Seu pagamento não foi aprovado na análise de segurança do cartão. Pague no Pix à vista — a liberação é imediata.',
        )
      }
      throw new ApiError(
        402,
        'Pagamento recusado pelo banco. Verifique o limite ou use outro meio.',
      )
    }
    if (mappedStatus === 'pending') {
      return e.json(200, {
        status: 'pending',
        payment_id: paymentRecordId,
        message: 'Pagamento em processamento.',
      })
    }

    return e.json(200, {
      status: 'approved',
      payment_id: paymentRecordId,
      transaction_id: ipagUuid,
      message: 'Pagamento processado com sucesso via iPag.',
    })
  },
  $apis.requireAuth(),
)
