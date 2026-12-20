// ---------------------------------------------------------------------------
// CUPONS DE DESCONTO — PASSO 2 (só backend). vouchers.js NÃO é tocado.
//
// Rotas:
//   GET  /backend/v1/cupom/validar?code=&product_type=   (usuário logado)
//        -> { ok, discount_type, discount_value, label }
//        erros: "Cupom inválido" / "Cupom vencido" / "Cupom esgotado" /
//               "Cupom não vale para este produto"
//   GET  /backend/v1/admin/cupons   (padrão do admin_vendas.js: gate de role
//        admin dentro do handler) -> lista com usos pagos, receita gerada e
//        quem usou (nome, e-mail, data)
//
// Hook de create/update em "coupons": code em MAIÚSCULAS + unicidade sem
// índice (mesma técnica dos vouchers).
//
// Regra de contagem de usos (compartilhada pelas rotas que cobram, copiada
// inline nelas): usados = payments 'paid' com o code + payments 'pending'
// criados há menos de 24h. max_uses = 0 é ilimitado.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro de cada callback —
// declarações top-level são invisíveis nos callbacks; sem imports; usar
// apenas $app/$secrets/console; console.error para erros.
// ---------------------------------------------------------------------------

// ---- GET /backend/v1/cupom/validar (autenticado) ----
routerAdd(
  'GET',
  '/backend/v1/cupom/validar',
  (e) => {
    var userId = ''
    try {
      userId = String(e.auth ? e.auth.id : '')
    } catch (_) {}
    if (!userId) {
      throw new UnauthorizedError('Sessão expirada. Faça login para validar o cupom.')
    }

    var q = {}
    try {
      q = e.requestInfo().query || {}
    } catch (_) {}
    var rawCode = String(q.code || '')
      .trim()
      .toUpperCase()
    var productType = String(q.product_type || '')
      .trim()
      .toLowerCase()
    var tiposValidos = ['subscription', 'magazine', 'course', 'mentorship']
    if (!rawCode) {
      return e.json(400, { ok: false, error: 'Informe o código do cupom.' })
    }
    // formato: só letras, números, hífen e underline, até 30 caracteres
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(rawCode)) {
      return e.json(404, { ok: false, error: 'Cupom inválido' })
    }
    if (tiposValidos.indexOf(productType) === -1) {
      return e.json(400, {
        ok: false,
        error: 'Tipo de produto inválido (subscription | magazine | course | mentorship).',
      })
    }

    // --- localiza o cupom (code em MAIÚSCULAS) ---
    var achados = []
    try {
      achados = $app.findRecordsByFilter('coupons', 'code = {:code}', '-created', 1, 0, {
        code: rawCode,
      })
    } catch (qErr) {
      console.error('[cupom/validar] falha ao buscar cupom: ' + qErr.message)
      return e.json(500, { ok: false, error: 'Erro ao validar o cupom. Tente novamente.' })
    }
    if (!achados.length) {
      return e.json(404, { ok: false, error: 'Cupom inválido' })
    }
    var cupom = achados[0]

    var ativo = false
    try {
      ativo = cupom.getBool('active')
    } catch (_) {}
    if (!ativo) return e.json(404, { ok: false, error: 'Cupom inválido' })

    // --- vencimento ---
    var expStr = ''
    try {
      expStr = String(cupom.get('expires_at') || '').trim()
    } catch (_) {}
    if (expStr) {
      var expMs = Date.parse(expStr)
      if (!isNaN(expMs) && expMs <= Date.now()) {
        return e.json(400, { ok: false, error: 'Cupom vencido' })
      }
    }

    // --- cobre este produto? ---
    var aplica = []
    try {
      aplica = cupom.get('applies_to') || []
    } catch (_) {}
    var cobre = false
    for (var i = 0; i < aplica.length; i++) {
      if (String(aplica[i]) === productType) {
        cobre = true
        break
      }
    }
    if (!cobre) {
      return e.json(400, { ok: false, error: 'Cupom não vale para este produto' })
    }

    // --- esgotado? (usados = pagos + pendentes <24h; max_uses 0 = ilimitado) ---
    var maxUses = 0
    try {
      maxUses = Number(cupom.get('max_uses') || 0)
      if (isNaN(maxUses) || maxUses < 0) maxUses = 0
    } catch (_) {}
    if (maxUses > 0) {
      var limiteIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      var usados = 0
      try {
        // contagem real via expressão ($dbx.exp, sem countRecords)
        var resPaid = $app
          .db()
          .newQuery(
            "SELECT COUNT(*) AS n FROM payments WHERE coupon_code = {:code} AND status = 'paid'",
          )
          .bind({ code: rawCode })
          .one()
        var resPend = $app
          .db()
          .newQuery(
            "SELECT COUNT(*) AS n FROM payments WHERE coupon_code = {:code} AND status = 'pending' AND created >= {:limite}",
          )
          .bind({ code: rawCode, limite: limiteIso })
          .one()
        usados = Number(resPaid.n || 0) + Number(resPend.n || 0)
      } catch (dbErr) {
        console.error('[cupom/validar] falha ao contar usos: ' + dbErr.message)
      }
      if (usados >= maxUses) {
        return e.json(400, { ok: false, error: 'Cupom esgotado' })
      }
    }

    // --- label legível ---
    var tipo = ''
    try {
      tipo = String(cupom.getString('discount_type') || '')
    } catch (_) {}
    var valor = 0
    try {
      valor = Number(cupom.get('discount_value') || 0)
    } catch (_) {}
    var label = ''
    if (tipo === 'percent') {
      label = String(valor).replace('.', ',') + '% de desconto'
    } else {
      label = 'R$ ' + String(valor.toFixed(2)).replace('.', ',') + ' de desconto'
    }

    return e.json(200, {
      ok: true,
      discount_type: tipo,
      discount_value: valor,
      label: label,
    })
  },
  $apis.requireAuth(),
)

// ---- GET /backend/v1/admin/cupons (padrão admin_vendas.js: gate no handler) ----
routerAdd('GET', '/backend/v1/admin/cupons', (e) => {
  // --- gate de admin (listRule null já blinda a coleção; a rota custom blinda aqui) ---
  var eAdmin = false
  try {
    eAdmin = e.auth && String(e.auth.getString('role') || '') === 'admin'
  } catch (_) {}
  try {
    if (!eAdmin && e.hasSuperuserAuth && e.hasSuperuserAuth()) eAdmin = true
  } catch (_) {}
  if (!eAdmin) {
    throw new UnauthorizedError('Somente administradores.')
  }

  // --- cupons ---
  var cupons = []
  try {
    cupons = $app.findRecordsByFilter('coupons', '', '-created', 200, 0)
  } catch (cErr) {
    console.error('[admin/cupons] falha ao listar cupons: ' + cErr.message)
    return e.json(500, { error: 'Erro ao listar cupons.' })
  }

  var limiteIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  var out = []
  for (var i = 0; i < cupons.length; i++) {
    var cup = cupons[i]
    var code = ''
    try {
      code = String(cup.get('code') || '')
    } catch (_) {}
    if (!code) continue

    var usosPagos = 0
    var receita = 0
    try {
      var rp = $app
        .db()
        .newQuery(
          "SELECT COUNT(*) AS n, COALESCE(SUM(discount_amount),0) AS receita FROM payments WHERE coupon_code = {:code} AND status = 'paid'",
        )
        .bind({ code: code })
        .one()
      usosPagos = Number(rp.n || 0)
      receita = Number(rp.receita || 0)
    } catch (dbErr2) {
      console.error('[admin/cupons] agregação falhou para ' + code + ': ' + dbErr2.message)
    }

    var usosPendentes = 0
    try {
      var rq = $app
        .db()
        .newQuery(
          "SELECT COUNT(*) AS n FROM payments WHERE coupon_code = {:code} AND status = 'pending' AND created >= {:limite}",
        )
        .bind({ code: code, limite: limiteIso })
        .one()
      usosPendentes = Number(rq.n || 0)
    } catch (dbErr3) {
      console.error('[admin/cupons] pendentes falhou para ' + code + ': ' + dbErr3.message)
    }

    // --- quem usou (pagos): nome, e-mail, data; sem operador 'in' — join manual ---
    var usos = []
    try {
      var rows = $app
        .db()
        .newQuery(
          "SELECT user, created, amount, discount_amount FROM payments WHERE coupon_code = {:code} AND status = 'paid' ORDER BY created DESC LIMIT 50",
        )
        .bind({ code: code })
        .all()
      for (var j = 0; j < rows.length; j++) {
        var uid = String(rows[j].user || '')
        var nome = ''
        var email = ''
        if (uid) {
          try {
            var u = $app.findRecordById('users', uid)
            try {
              nome = String(u.getString('name') || '')
            } catch (_) {}
            try {
              email = String(u.getString('email') || '')
            } catch (_) {}
          } catch (_) {}
        }
        usos.push({
          nome: nome,
          email: email,
          data: String(rows[j].created || ''),
          amount: Number(rows[j].amount || 0),
          discount_amount: Number(rows[j].discount_amount || 0),
        })
      }
    } catch (dbErr4) {
      console.error('[admin/cupons] usos falhou para ' + code + ': ' + dbErr4.message)
    }

    var aplica = []
    try {
      aplica = cup.get('applies_to') || []
    } catch (_) {}
    var tipo = ''
    try {
      tipo = String(cup.getString('discount_type') || '')
    } catch (_) {}
    var valor = 0
    try {
      valor = Number(cup.get('discount_value') || 0)
    } catch (_) {}
    var maxUses = 0
    try {
      maxUses = Number(cup.get('max_uses') || 0)
    } catch (_) {}
    var ativo = false
    try {
      ativo = cup.getBool('active')
    } catch (_) {}
    var expS = ''
    try {
      expS = String(cup.get('expires_at') || '')
    } catch (_) {}
    var nota = ''
    try {
      nota = String(cup.getString('note') || '')
    } catch (_) {}

    out.push({
      id: String(cup.id || ''),
      code: code,
      discount_type: tipo,
      discount_value: valor,
      applies_to: aplica,
      max_uses: maxUses,
      active: ativo,
      expires_at: expS,
      note: nota,
      usos_pagos: usosPagos,
      usos_pendentes_24h: usosPendentes,
      receita_gerada: Math.round(receita * 100) / 100,
      usos: usos,
    })
  }

  return e.json(200, { cupons: out })
})

// ---- create/update em "coupons": code MAIÚSCULO + unicidade (sem índice) ----
onRecordCreateRequest(function (e) {
  var code = ''
  try {
    code = String(e.record.get('code') || '')
      .trim()
      .toUpperCase()
  } catch (_) {}
  if (!code) {
    throw new BadRequestError('O código do cupom é obrigatório.')
  }
  var dup = []
  try {
    dup = $app.findRecordsByFilter('coupons', 'code = {:code}', '', 1, 0, { code: code })
  } catch (qErr) {
    console.error('[coupons] falha ao checar duplicidade: ' + qErr.message)
  }
  if (dup.length) {
    throw new BadRequestError('Já existe um cupom com este código.')
  }
  e.record.set('code', code)
  e.next()
}, 'coupons')

onRecordUpdateRequest(function (e) {
  var code = ''
  try {
    code = String(e.record.get('code') || '')
      .trim()
      .toUpperCase()
  } catch (_) {}
  if (!code) {
    throw new BadRequestError('O código do cupom é obrigatório.')
  }
  var dup2 = []
  try {
    dup2 = $app.findRecordsByFilter('coupons', 'code = {:code}', '', 2, 0, { code: code })
  } catch (qErr2) {
    console.error('[coupons] falha ao checar duplicidade (update): ' + qErr2.message)
  }
  for (var i = 0; i < dup2.length; i++) {
    if (String(dup2[i].id || '') !== String(e.record.id || '')) {
      throw new BadRequestError('Já existe um cupom com este código.')
    }
  }
  e.record.set('code', code)
  e.next()
}, 'coupons')
