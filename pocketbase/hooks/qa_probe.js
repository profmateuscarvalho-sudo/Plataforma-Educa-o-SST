// SONDA TEMPORÁRIA de validação v0.0.416/417 — APAGAR após o teste.
// Não contém lógica de produto: apenas dispara o caminho real (verificação de
// e-mail, rota create-payment) e réplica fiel do ramo "paid" do ipag_webhook
// (a confirmação simulada é necessária porque um Pix de teste nunca chega a
// "paid" no iPag em produção).
routerAdd('GET', '/backend/v1/qa-probe', (e) => {
  var q = {}
  try {
    q = e.requestInfo().query || {}
  } catch (_) {}
  if (String(q.k || '') !== 'qa416valid') return e.json(404, { error: 'not found' })

  var step = String(q.step || 'a')
  var email = String(q.email || '')
  var out = { step: step, todaySP: spTodayYMD() }

  function pad(n) {
    return n < 10 ? '0' + n : '' + n
  }
  function ymd(y, m, d) {
    return y + '-' + pad(m) + '-' + pad(d)
  }
  function spDate() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000)
  }
  function spTodayYMD() {
    var t = spDate()
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
  }
  function parseYMD(s) {
    var p = String(s).slice(0, 10).split('-')
    return { year: parseInt(p[0], 10), month: parseInt(p[1], 10), day: parseInt(p[2], 10) }
  }
  function addMonthsClamped(base, add) {
    var m = base.month + add
    var y = base.year + Math.floor((m - 1) / 12)
    m = ((m - 1) % 12) + 1
    var dim = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return { year: y, month: m, day: base.day > dim ? dim : base.day }
  }
  // Réplica inline de extContractEnd do ipag_webhook.js (mesma semântica da
  // regra v0.0.416: Free/vencido = hoje + 1 ciclo; renovação vigente soma do
  // término atual; mensal = +1 mês, anual = +12 meses, com clamp de dia).
  function extContractEnd(current, cycle, isActivePaid) {
    var t = spDate()
    var base = { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() }
    var cur = String(current || '').trim()
    if (isActivePaid && cur.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(cur)) base = parseYMD(cur)
    var fin = addMonthsClamped(base, String(cycle) === 'monthly' ? 1 : 12)
    return ymd(fin.year, fin.month, fin.day)
  }
  function findUser(mail) {
    return $app.findFirstRecordByFilter('users', "email = '" + mail + "'")
  }

  // ---------- (a) cadastro + verificação de e-mail (evento real) ----------
  if (step === 'a') {
    var newEmail = 'qa-teste-' + Date.now() + '@example.com'
    var col = $app.findCollectionByNameOrId('users')
    var u = new Record(col)
    var pw = 'Qa' + Date.now() + '!a'
    u.set('email', newEmail)
    u.set('name', 'QA Teste 416')
    u.set('password', pw)
    u.set('passwordConfirm', pw)
    u.set('plan_tier', 'free')
    u.set('email_verificado', false)
    $app.save(u)
    out.createdUserId = u.id
    out.email = newEmail
    // Evento REAL de verificação: verified false -> true dispara o hook
    // onRecordAfterUpdateSuccess('users') = on_email_verified.js
    u.set('verified', true)
    $app.save(u)
    var u2 = $app.findRecordById('users', u.id)
    out.plan_tier = u2.getString('plan_tier')
    out.contract_end_date = u2.getString('contract_end_date')
    out.verified = u2.getBool('verified')
    out.email_verificado = u2.getBool('email_verificado')
    return e.json(200, out)
  }

  // ---------- (b) rota REAL create-payment (Pix Prata) ----------
  if (step === 'b') {
    try {
      var userB = findUser(email)
      out.userId = userB.id
      var plans = $app.findRecordsByFilter('subscription_plans', '', '', 50, 0)
      var prata = null
      for (var i = 0; i < plans.length; i++) {
        if (
          String(plans[i].getString('name') || '')
            .toLowerCase()
            .indexOf('prata') !== -1
        ) {
          prata = plans[i]
          break
        }
      }
      if (!prata) return e.json(500, { error: 'plano Prata nao encontrado' })
      out.planId = prata.id
      out.planPrice = prata.getFloat('price')
      var token = ''
      try {
        token = userB.newAuthToken()
      } catch (tkErr) {
        out.tokenError = tkErr.message
      }
      if (!token) return e.json(500, out)
      var resB = $http.send({
        url: 'https://educacao-sst-premium-969c2.shrd03-1.internal.goskip.dev/backend/v1/create-payment',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token },
        body: JSON.stringify({
          product_type: 'subscription',
          plan_id: prata.id,
          billing_cycle: 'yearly',
          type: 'pix',
          installments: 1,
          customer: { name: 'QA Teste 416', cpf_cnpj: '11144477735', email: email },
        }),
        timeout: 35,
      })
      out.routeStatus = resB.statusCode
      var jB = resB.json
      if (jB && jB.pix) {
        out.qrcodePreview = String(jB.pix.qrcode || '').substring(0, 60)
        out.qrcode64Len = String(jB.pix.qrcode64 || '').length
        out.hasQrcode64 = !!jB.pix.qrcode64
        out.pixLink = String(jB.pix.link || '')
        delete jB.pix.qrcode64
        delete jB.pix.qrcode
      }
      out.response = jB
      return e.json(200, out)
    } catch (errB) {
      out.error = errB.message
      return e.json(500, out)
    }
  }

  // ---------- (c) confirmação pelo caminho do webhook (simulada) ----------
  if (step === 'c') {
    try {
      var userC = findUser(email)
      var pays = $app.findRecordsByFilter(
        'payments',
        "user = '" + userC.id + "' && product_type = 'subscription'",
        '-created',
        1,
        0,
      )
      if (!pays.length) return e.json(404, { error: 'nenhum payment de assinatura' })
      var pay = pays[0]
      out.paymentId = pay.id
      out.previousStatus = pay.getString('status')

      // Idempotência (mesma guarda alreadyPaid do webhook): já pago = não mexe
      if (pay.getString('status') === 'paid') {
        out.alreadyPaid = true
        out.plan_tier = userC.getString('plan_tier')
        out.contract_end_date = userC.getString('contract_end_date')
        var logs0 = $app.findRecordsByFilter('email_logs', "user = '" + userC.id + "'", '', 50, 0)
        out.emailLogs = logs0.length
        return e.json(200, out)
      }

      // Réplica EXATA do ramo paid do ipag_webhook.js (v0.0.416/417)
      pay.set('status', 'paid')
      $app.save(pay)
      var oldTier = userC.getString('plan_tier')
      var cycle = pay.getString('billing_cycle') || 'monthly'
      var isActivePaid = oldTier === 'prata' || oldTier === 'ouro'
      var newDate = extContractEnd(userC.getString('contract_end_date'), cycle, isActivePaid)
      userC.set('contract_end_date', newDate)
      userC.set('plan_tier', 'prata')
      userC.set('subscription_billing', cycle)
      userC.set('email_verificado', true)
      $app.save(userC)

      var subscription = null
      try {
        subscription = $app.findFirstRecordByFilter(
          'subscriptions',
          "user = '" + userC.id + "' && status = 'pending'",
        )
      } catch (_) {}
      if (subscription) {
        subscription.set('status', 'active')
        subscription.set('plan', pay.getString('plan_id'))
        $app.save(subscription)
        out.subscriptionId = subscription.id
      }

      // email_log de auditoria — SEM envio Brevo (simulação, never fake send)
      var logRecord = new Record($app.findCollectionByNameOrId('email_logs'))
      logRecord.set('recipient_email', userC.getString('email'))
      logRecord.set('recipient_name', userC.getString('name'))
      logRecord.set('email_type', 'payment_confirmed')
      logRecord.set('sent', false)
      logRecord.set('error_message', 'QA: simulacao do webhook (sem envio Brevo)')
      logRecord.set('user', userC.id)
      $app.save(logRecord)

      out.plan_tier = userC.getString('plan_tier')
      out.contract_end_date = newDate
      out.billing_cycle = cycle
      return e.json(200, out)
    } catch (errC) {
      out.error = errC.message
      return e.json(500, out)
    }
  }

  // ---------- LIMPEZA: apaga usuário, payments, subscriptions, email_logs ----
  if (step === 'cleanup') {
    try {
      var userD = findUser(email)
    } catch (_) {
      return e.json(200, { step: 'cleanup', deleted: 'nada (usuário já inexistente)' })
    }
    var deleted = { payments: 0, email_logs: 0, subscriptions: 0, users: 0 }
    function delAll(col, filter) {
      try {
        var rs = $app.findRecordsByFilter(col, filter, '', 200, 0)
        for (var i = 0; i < rs.length; i++) {
          $app.delete(rs[i])
          deleted[col]++
        }
      } catch (delErr) {
        out['delErr_' + col] = delErr.message
      }
    }
    delAll('payments', "user = '" + userD.id + "'")
    delAll('email_logs', "user = '" + userD.id + "'")
    delAll('subscriptions', "user = '" + userD.id + "'")
    $app.delete(userD)
    deleted.users = 1
    out.deleted = deleted
    return e.json(200, out)
  }

  return e.json(400, { error: 'step inválido', step: step })
})
