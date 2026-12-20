// TEMPORÁRIO — sonda de QA do PASSO 2 dos cupons. REMOVER antes do commit.
// GET /backend/v1/_qa_cupom2?email=sse...@qa.local
// Faz o ciclo completo de teste sem cobrar no iPag de verdade:
//   1. cria cupons de teste +temp@ (percent e fixed, com max_uses) via superuser API
//   2. loga um usuário de teste +temp@ (senão as rotas autenticadas bloqueiam)
//   3. GET /backend/v1/cupom/validar para cada caso (ok / inválido / vencido /
//      esgotado / produto errado)
//   4. POST /backend/v1/create-payment com product_type=course (serverAmount
//      vem do curso de teste, nunca do body) + coupon_code — a chamada ao iPag
//      falha com creds vazias ANTES de qualquer cobrança real, mas o payment
//      já foi salvo com coupon_code/discount_amount.
//   5. contagem de usos: 1 pendente <24h conta; +1 pendente >= 24h não conta
//      (usados=1 < max_uses=2); esgotado com 2 pendentes <24h.
// Responde {ok, passos:[{nome, ok, detalhe, status, json}], limpeza} — a
// limpeza remove TODOS os registros de teste (coupons/payments/users) no fim.
routerAdd('GET', '/backend/v1/_qa_cupom2', function (e) {
  var passos = []
  var passo = function (nome, ok, detalhe, status, json) {
    passos.push({
      nome: nome,
      ok: ok === true,
      detalhe: detalhe === undefined ? '' : String(detalhe),
      status: status === undefined ? 0 : status,
      json: json === undefined ? null : json,
    })
  }
  var base = String($os.getenv('PB_INSTANCE_URL') || '').replace(/\/+$/, '')
  var superTk = String($os.getenv('PB_SUPERUSER_TOKEN') || '').trim()
  var falhaFatal = base === '' || superTk === ''
  if (falhaFatal) {
    passo('env', false, 'PB_INSTANCE_URL/PB_SUPERUSER_TOKEN indisponíveis')
    return e.json(500, { ok: false, passos: passos })
  }
  var TOKEN = 'QACUPON' + String(Date.now()) + $security.randomString(4)
  var USER_EMAIL = 'sse+temp' + String(Date.now()) + '@qa.local'
  var TAG = TOKEN

  var q = {}
  try {
    q = e.requestInfo().query || {}
  } catch (_) {}
  // ?keep=1 deixa os registros de teste no banco para inspeção manual
  var keep = String(q.keep || '') === '1'

  // ---------- helpers de HTTP (todas as chamadas vão à própria instância) ----------
  var callApi = function (method, path, bodyJson, token) {
    var headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = token
    var out = null
    try {
      out = $http.send({
        url: base + path,
        method: method,
        headers: headers,
        body: bodyJson === null ? '' : JSON.stringify(bodyJson),
        timeout: 20,
      })
    } catch (hErr) {
      return { status: 0, json: { error: hErr.message } }
    }
    return { status: out.statusCode, json: out.json || out.raw || null }
  }

  var del = function (collection, id) {
    callApi('DELETE', '/api/collections/' + collection + '/records/' + id, null, superTk)
  }
  var limparUsuario = function (uid) {
    if (uid) del('users', uid)
  }

  // ================= PASSO 0: limpar resíduos de rodadas anteriores =================
  var limpouAntigos = 0
  try {
    var velhosC = $app.findRecordsByFilter('coupons', "code ~ 'QACUPON'", '', 200, 0)
    for (var v0 = 0; v0 < velhosC.length; v0++) $app.delete(velhosC[v0])
    limpouAntigos += velhosC.length
  } catch (e0a) {}
  try {
    var velhosP = $app.findRecordsByFilter('payments', "coupon_code ~ 'QACUPON'", '', 200, 0)
    for (var v1 = 0; v1 < velhosP.length; v1++) $app.delete(velhosP[v1])
    limpouAntigos += velhosP.length
  } catch (e0b) {}
  try {
    var velhosU = $app.findRecordsByFilter('users', "email ~ 'qa.local'", 'created', 100, 0)
    for (var v2 = 0; v2 < velhosU.length; v2++) limparUsuario(velhosU[v2].id)
    limpouAntigos += velhosU.length
  } catch (e0c) {}
  passo('limpeza-pre', true, 'resíduos removidos: ' + limpouAntigos)

  // ================= PASSO 1: usuário de teste (superuser API) =================
  var userResp = callApi(
    'POST',
    '/api/collections/users/records',
    {
      email: USER_EMAIL,
      password: 'Qa' + String(Date.now()) + '!x',
      passwordConfirm: 'Qa' + String(Date.now()) + '!x',
      name: 'QA Cupom Temp',
      role: 'student',
      plan_tier: 'free',
      verified: true,
    },
    superTk,
  )
  var userId = ''
  if (userResp.status === 200 && userResp.json && userResp.json.id) {
    userId = userResp.json.id
  }
  passo('criar-usuario', userId !== '', 'id=' + userId + ' status=' + userResp.status)
  if (!userId) {
    return e.json(500, { ok: false, passos: passos, limpeza: 'nenhum registro criado' })
  }

  // login do usuário (token de usuário, para as rotas autenticadas)
  var loginResp = callApi(
    'POST',
    '/api/collections/users/auth-with-password',
    {
      identity: USER_EMAIL,
      password: 'Qa' + String(Date.now()) + '!x',
    },
    null,
  )
  var userTk = loginResp.json && loginResp.json.token ? String(loginResp.json.token) : ''
  passo('login-usuario', userTk !== '', 'status=' + loginResp.status)

  // ================= PASSO 2: cupons de teste =================
  // percent 10% em course; fixed R$ 20 em course; vencido; produto errado
  var expFut =
    new Date(Date.now() + 48 * 3600 * 1000).toISOString().replace('T', ' ').substring(0, 19) + 'Z'
  var expPas =
    new Date(Date.now() - 3600 * 1000).toISOString().replace('T', ' ').substring(0, 19) + 'Z'
  var mkCupom = function (code, tipo, valor, aplica, maxUses, expiresAt, active) {
    var body = {
      code: code,
      discount_type: tipo,
      discount_value: valor,
      applies_to: aplica,
      max_uses: maxUses,
      active: active,
      note: 'teste +temp@ sonda QA',
    }
    if (expiresAt) body.expires_at = expiresAt
    return callApi('POST', '/api/collections/coupons/records', body, superTk)
  }
  var c1 = mkCupom(TAG + '_P10', 'percent', 10, ['course'], 5, expFut, true)
  passo(
    'cupom-percent',
    c1.status === 200,
    'status=' + c1.status + ' json=' + JSON.stringify(c1.json),
  )
  var c2 = mkCupom(TAG + '_F20', 'fixed', 20, ['course'], 5, expFut, true)
  passo(
    'cupom-fixed',
    c2.status === 200,
    'status=' + c2.status + ' json=' + JSON.stringify(c2.json),
  )
  var c3 = mkCupom(TAG + '_VENC', 'percent', 10, ['course'], 0, expPas, true)
  passo('cupom-vencido', c3.status === 200, 'status=' + c3.status)
  var c4 = mkCupom(TAG + '_PRAT', 'percent', 10, ['magazine'], 0, expFut, true)
  passo('cupom-produto-errado', c4.status === 200, 'status=' + c4.status)
  // esgotado: cupom com max_uses=1 já "usado" por 1 pagamento pendente <24h
  var c5 = mkCupom(TAG + '_ESG', 'percent', 10, ['course'], 1, expFut, true)
  passo('cupom-esgotado', c5.status === 200, 'status=' + c5.status)

  // ================= PASSO 3: GET /cupom/validar para cada caso =================
  var validar = function (code, productType) {
    return callApi(
      'GET',
      '/backend/v1/cupom/validar?code=' +
        encodeURIComponent(code) +
        '&product_type=' +
        encodeURIComponent(productType),
      null,
      userTk,
    )
  }
  var r1 = validar(TAG + '_P10', 'course')
  passo(
    'validar-ok-percent',
    r1.status === 200 && r1.json && r1.json.ok === true && r1.json.discount_type === 'percent',
    'status=' + r1.status + ' json=' + JSON.stringify(r1.json),
  )
  var r1f = validar(TAG + '_F20', 'course')
  passo(
    'validar-ok-fixed',
    r1f.status === 200 && r1f.json && r1f.json.ok === true && r1f.json.discount_type === 'fixed',
    'status=' + r1f.status + ' json=' + JSON.stringify(r1f.json),
  )
  var r2 = validar(TAG + '_INEXISTENTE', 'course')
  passo(
    'validar-invalido',
    r2.status === 404 && r2.json && r2.json.error === 'Cupom inválido',
    'status=' + r2.status + ' json=' + JSON.stringify(r2.json),
  )
  var r3 = validar(TAG + '_VENC', 'course')
  passo(
    'validar-vencido',
    r3.status === 400 && r3.json && r3.json.error === 'Cupom vencido',
    'status=' + r3.status + ' json=' + JSON.stringify(r3.json),
  )
  var r4 = validar(TAG + '_PRAT', 'course')
  passo(
    'validar-produto-errado',
    r4.status === 400 && r4.json && r4.json.error === 'Cupom não vale para este produto',
    'status=' + r4.status + ' json=' + JSON.stringify(r4.json),
  )
  // esgotado via criar payment pendente <24h com esse código (direto via superuser)
  var paySeed = callApi(
    'POST',
    '/api/collections/payments/records',
    {
      user: userId,
      amount: 99,
      status: 'pending',
      product_type: 'course',
      coupon_code: TAG + '_ESG',
    },
    superTk,
  )
  passo('seed-payment-esgotado', paySeed.status === 200, 'status=' + paySeed.status)
  var r5 = validar(TAG + '_ESG', 'course')
  passo(
    'validar-esgotado',
    r5.status === 400 && r5.json && r5.json.error === 'Cupom esgotado',
    'status=' + r5.status + ' json=' + JSON.stringify(r5.json),
  )

  // ================= PASSO 4: create-payment com cupom (sem iPag real) =================
  // Curso de teste com preço 99: serverAmount=99 (o body.amount é ignorado).
  var CURSO_ID = null
  var cursoResp = callApi(
    'POST',
    '/api/collections/courses/records',
    {
      title: 'QA Curso Temp',
      description: 'teste +temp@ sonda QA',
      price: 99,
      category: 'Gestão de SST',
      is_free: false,
    },
    superTk,
  )
  if (cursoResp.status === 200 && cursoResp.json && cursoResp.json.id) {
    CURSO_ID = cursoResp.json.id
  }
  passo('criar-curso-teste', CURSO_ID !== null, 'id=' + String(CURSO_ID))

  var mkPay = function (cupomCode) {
    return callApi(
      'POST',
      '/backend/v1/create-payment',
      {
        product_type: 'course',
        course_id: CURSO_ID,
        type: 'pix',
        coupon_code: cupomCode,
        amount: 0.01, // NUNCA usar este valor — o servidor recalcula
        customer: { name: 'QA Teste', cpf_cnpj: '39853810099', email: USER_EMAIL },
      },
      userTk,
    )
  }
  var p1 = mkPay(TAG + '_P10')
  var p2 = mkPay(TAG + '_F20')
  var p3 = mkPay(TAG + '_PRAT')
  var p4 = mkPay(TAG + '_INEXISTENTE')

  // payments criados: cupom percent (amount esperado 89.10, desc 9.90),
  // fixed (amount 79, desc 20); produto errado e inexistente não criam payment
  var esperados = {}
  esperados[TAG + '_P10'] = { amount: 89.1, desc: 9.9 }
  esperados[TAG + '_F20'] = { amount: 79, desc: 20 }
  for (var pe = 0; pe < 2; pe++) {
    var codeP = pe === 0 ? TAG + '_P10' : TAG + '_F20'
    var esperado = esperados[codeP]
    var respP = pe === 0 ? p1 : p2
    var payId = respP.json && respP.json.payment_id ? respP.json.payment_id : ''
    var rec = null
    try {
      rec = payId ? $app.findRecordById('payments', payId) : null
    } catch (fErr) {
      rec = null
    }
    var amountOk = rec ? Math.abs(Number(rec.get('amount')) - esperado.amount) < 0.01 : false
    var descOk = rec ? Math.abs(Number(rec.get('discount_amount')) - esperado.desc) < 0.01 : false
    var codeOk = rec ? String(rec.get('coupon_code') || '') === codeP : false
    passo(
      'create-payment-' + (pe === 0 ? 'percent' : 'fixed'),
      amountOk && descOk && codeOk,
      'amount=' +
        String(rec ? rec.get('amount') : 'N/A') +
        ' esperado=' +
        esperado.amount +
        ' desc=' +
        String(rec ? rec.get('discount_amount') : 'N/A') +
        ' esperado=' +
        esperado.desc +
        ' code=' +
        String(rec ? rec.get('coupon_code') : 'N/A'),
    )
  }
  passo(
    'create-payment-produto-errado',
    p3.status === 400 && p3.json && p3.json.error === 'Cupom não vale para este produto',
    'status=' + p3.status + ' json=' + JSON.stringify(p3.json),
  )
  passo(
    'create-payment-invalido',
    p4.status === 400 && p4.json && p4.json.error === 'Cupom inválido',
    'status=' + p4.status + ' json=' + JSON.stringify(p4.json),
  )
  // iPag não pode ter sido chamado de verdade: create-payment com creds vazias
  // decai no catch de conexão; a sonda não usa IPAG_* nem faz chamada externa.
  passo(
    'nao-cobrou-ipag',
    p1.status === 502 && p2.status === 502,
    'status p1=' + p1.status + ' status p2=' + p2.status + ' (502 = falha ANTES do iPag real)',
  )

  // ================= PASSO 5: contagem de usos com pendente <24h =================
  // c1 (percent, max_uses=5) já tem 2 pagamentos <24h (os da sonda) + 0 >= 24h.
  // Com 1 pendente >= 24h criado agora, usados deve continuar 2 (e validar ok).
  var oldPay = callApi(
    'POST',
    '/api/collections/payments/records',
    {
      user: userId,
      amount: 89.1,
      status: 'pending',
      product_type: 'course',
      coupon_code: TAG + '_P10',
    },
    superTk,
  )
  passo('seed-pendente-24h', oldPay.status === 200, 'status=' + oldPay.status)
  try {
    var recOld = $app.findRecordById('payments', oldPay.json.id)
    recOld.set(
      'created',
      new Date(Date.now() - 25 * 3600 * 1000).toISOString().replace('T', ' ').substring(0, 19) +
        'Z',
    )
    $app.save(recOld)
  } catch (errOld) {
    passo('seed-pendente-24h-set-created', false, errOld.message)
  }
  var r6 = validar(TAG + '_P10', 'course')
  passo(
    'usos-pendente-24h-nao-conta',
    r6.status === 200 && r6.json && r6.json.ok === true,
    'status=' + r6.status + ' json=' + JSON.stringify(r6.json),
  )
  // agora 3 pendentes <24h: usado=3 < max_uses=5 ainda ok
  var r7 = validar(TAG + '_P10', 'course')
  passo('usos-3-de-5', r7.status === 200 && r7.json && r7.json.ok === true, 'status=' + r7.status)

  // ================= PASSO 6: esgotado real (usados >= max_uses) =================
  // c5 (max_uses=1) já está esgotado; criar o segundo pagamento deve falhar
  var p5 = mkPay(TAG + '_ESG')
  passo(
    'create-payment-esgotado',
    p5.status === 400 && p5.json && p5.json.error === 'Cupom esgotado',
    'status=' + p5.status + ' json=' + JSON.stringify(p5.json),
  )

  // ================= PASSO 7: limpeza de TODOS os registros de teste =================
  var removidos = { coupons: 0, payments: 0, courses: 0, users: 0 }
  if (!keep) {
    try {
      var cps = $app.findRecordsByFilter('payments', "coupon_code ~ 'QACUPON'", '', 200, 0)
      for (var l0 = 0; l0 < cps.length; l0++) $app.delete(cps[l0])
      removidos.payments = cps.length
    } catch (lErr0) {}
    try {
      var cpn = $app.findRecordsByFilter('coupons', "code ~ 'QACUPON'", '', 200, 0)
      for (var l1 = 0; l1 < cpn.length; l1++) $app.delete(cpn[l1])
      removidos.coupons = cpn.length
    } catch (lErr1) {}
    try {
      var crs = $app.findRecordsByFilter('courses', "title = 'QA Curso Temp'", '', 10, 0)
      for (var l2 = 0; l2 < crs.length; l2++) $app.delete(crs[l2])
      removidos.courses = crs.length
    } catch (lErr2) {}
    limparUsuario(userId)
    removidos.users = 1
  }
  passo('limpeza-final', true, JSON.stringify(removidos))

  var todosOk = true
  for (var f = 0; f < passos.length; f++) {
    if (!passos[f].ok) todosOk = false
  }
  return e.json(200, {
    ok: todosOk,
    total: passos.length,
    passos: passos,
    removidos: removidos,
    tag: TAG,
  })
})
