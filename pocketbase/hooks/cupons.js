// ---------------------------------------------------------------------------
// PAINEL DE CUPONS — hooks das coleções coupons
//
// Rotas:
//   GET /backend/v1/admin/cupons — (admin) lista de cupons + usos + receita
//   GET /backend/v1/cupom/validar — (usuário logado) valida um cupom para o
//     frontend exibir o desconto no checkout (query: code, product_type).
//     Resposta 200: {ok:true, code, discount_type, discount_value, label}
//     Erros 400/500: {ok:false, message:"..."} COM a mesma mensagem em "error"
//     (contrato antigo do front: extrairErroCupom lê err.response.error).
//     message ∈ {"Cupom inválido","Cupom vencido","Cupom esgotado",
//                "Cupom não vale para este produto"}
//     A cobrança real (create_payment/ipag_payment/mentorship_reservar)
//     REvalida tudo no servidor — aqui é só a validação de exibição.
//
// v0.0.566 — causa raiz do 500: a agregação via $app.db().newQuery(...).one()
// sobe um panic do JSVM que ATRAVESSA try/catch (nenhum console.error sai),
// matando o handler na 1ª query e devolvendo o 500 genérico do PocketBase.
// Toda a leitura de pagamentos passou a usar $app.findRecordsByFilter — a
// mesma mecânica de vouchers.js (contagem de usos), que já roda sem panics.
//
// Toda a lógica INLINE no callback (convenção JSVM: declaração top-level é
// invisível dentro do callback — "Hook scoping error").
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/cupom/validar', (e) => {
  // --- autenticação: usuário LOGADO (qualquer papel) ---
  var eLogado = false
  try {
    eLogado = !!(e.auth && e.auth.id)
  } catch (_) {}
  try {
    if (!eLogado && e.hasSuperuserAuth && e.hasSuperuserAuth()) eLogado = true
  } catch (_) {}
  if (!eLogado) {
    throw new UnauthorizedError('Faça login para usar o cupom.')
  }

  // Envoltória geral: qualquer exceção que escape volta como 500 COM mensagem
  // específica em português (não no panic genérico do PocketBase).
  try {
    var q = {}
    try {
      q = e.requestInfo().query || {}
    } catch (_) {}

    var code = String(q.code || '')
      .trim()
      .toUpperCase()
    var productType = String(q.product_type || '')
      .trim()
      .toLowerCase()

    // erro: {ok:false, message, error} — "error" com a MESMA mensagem, contrato
    // do frontend (extrairErroCupom lê err.response.error || err.data.error);
    // "message" atende a especificação da rota.
    var erro = function (status, msg) {
      return e.json(status, { ok: false, message: msg, error: msg })
    }

    // formato: só letras, números, hífen e underline, até 30 caracteres
    // (mesma regra das rotas de cobrança) — filtro SEMPRE parametrizado
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(code)) {
      return erro(400, 'Cupom inválido')
    }
    if (!productType) {
      return erro(400, 'Cupom inválido')
    }

    // 1) cupom existe e está ativo
    var cupomRec = null
    try {
      var ach = $app.findRecordsByFilter('coupons', 'code = {:code}', '', 1, 0, { code: code })
      if (ach.length) cupomRec = ach[0]
    } catch (qErr) {
      console.error('[cupom/validar] falha ao buscar cupom: ' + qErr.message)
      return e.json(500, { ok: false, message: 'Erro ao validar o cupom. Tente novamente.' })
    }
    if (!cupomRec || !cupomRec.getBool('active')) {
      return erro(400, 'Cupom inválido')
    }

    // 2) não vencido
    var expS = ''
    try {
      expS = String(cupomRec.get('expires_at') || '').trim()
    } catch (_) {}
    if (expS && !isNaN(Date.parse(expS)) && Date.parse(expS) <= Date.now()) {
      return erro(400, 'Cupom vencido')
    }

    // 3) applies_to (select múltiplo) cobre o product_type recebido
    var aplica = []
    try {
      aplica = cupomRec.get('applies_to') || []
    } catch (_) {}
    var cobre = false
    for (var ca = 0; ca < aplica.length; ca++) {
      if (String(aplica[ca]) === productType) {
        cobre = true
        break
      }
    }
    if (!cobre) {
      return erro(400, 'Cupom não vale para este produto')
    }

    // 4) usos < max_uses quando max_uses > 0 — contagem EM MEMÓRIA via
    // findRecordsByFilter (paid + pendentes <24h). newQuery com COUNT/SUM
    // panica no JSVM e atravessa try/catch — nunca usar (padrão v0.0.565/566).
    var maxUses = 0
    try {
      maxUses = Number(cupomRec.getFloat('max_uses') || 0)
      if (isNaN(maxUses) || maxUses < 0) maxUses = 0
    } catch (_) {}
    if (maxUses > 0) {
      var limiteIso =
        new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19) +
        '.000Z'
      var usados = 0
      try {
        var nPagos = 0
        for (;;) {
          var pg = $app.findRecordsByFilter(
            'payments',
            "coupon_code = {:code} && status = 'paid'",
            '-created',
            500,
            nPagos,
            { code: code },
          )
          nPagos += pg.length
          if (pg.length < 500) break
        }
        var nPend = 0
        for (;;) {
          var pq = $app.findRecordsByFilter(
            'payments',
            "coupon_code = {:code} && status = 'pending' && created >= {:limite}",
            '-created',
            500,
            nPend,
            { code: code, limite: limiteIso },
          )
          nPend += pq.length
          if (pq.length < 500) break
        }
        usados = nPagos + nPend
      } catch (dbErr) {
        console.error('[cupom/validar] falha ao contar usos de ' + code + ': ' + dbErr.message)
        return erro(500, 'Erro ao validar o cupom. Tente novamente.')
      }
      if (usados >= maxUses) {
        return erro(400, 'Cupom esgotado')
      }
    }

    // sucesso: {ok:true, code, discount_type, discount_value, label}
    var tipo = ''
    try {
      tipo = String(cupomRec.getString('discount_type') || '')
    } catch (_) {}
    var valor = 0
    try {
      valor = Number(cupomRec.getFloat('discount_value') || 0)
      if (isNaN(valor)) valor = 0
    } catch (_) {}
    var label = code
    if (tipo === 'percent') {
      label = (Math.round(valor * 10) / 10).toString().replace('.', ',') + '% de desconto'
    } else if (tipo === 'fixed') {
      var inteira = Math.floor(valor)
      var centavos = Math.round((valor - inteira) * 100)
      var centsStr = centavos > 0 ? ',' + (centavos < 10 ? '0' : '') + centavos : ''
      label = 'R$ ' + inteira.toString() + centsStr + ' de desconto'
    }

    return e.json(200, {
      ok: true,
      code: code,
      discount_type: tipo === 'fixed' ? 'fixed' : 'percent',
      discount_value: valor,
      label: label,
    })
  } catch (panicErr) {
    var msgPanic = 'desconhecido'
    try {
      msgPanic = String(panicErr && panicErr.message ? panicErr.message : panicErr)
    } catch (_) {}
    console.error('[cupom/validar] erro inesperado: ' + msgPanic)
    return e.json(500, {
      ok: false,
      message: 'Erro ao validar o cupom. Tente novamente.',
      error: 'Erro ao validar o cupom. Tente novamente.',
    })
  }
})

routerAdd('GET', '/backend/v1/admin/cupons', (e) => {
  // --- gate de admin (regras da coleção já blidam; a rota custom blinda aqui) ---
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

  // Envoltória geral: QUALQUER exceção que escape volta como 500 COM mensagem
  // específica em português — nunca mais o panic genérico "Something went
  // wrong while processing your request".
  try {
    var cupons = []
    try {
      cupons = $app.findRecordsByFilter('coupons', '', '-created', 200, 0)
    } catch (cErr) {
      console.error('[admin/cupons] falha ao listar cupons: ' + cErr.message)
      return e.json(500, { error: 'Erro ao listar cupons: ' + cErr.message })
    }

    // Corte de 24h para "usos pendentes" (hora de SP = UTC-3 fixo).
    var limiteIso =
      new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19) +
      '.000Z'

    var out = []
    for (var i = 0; i < cupons.length; i++) {
      var cup = cupons[i]
      var code = ''
      try {
        code = String(cup.getString('code') || '')
      } catch (_) {}
      if (!code) continue

      // --- usos pagos + pendentes + receita: via findRecordsByFilter ---
      // (newQuery().one() panica no JSVM e atravessa try/catch — ver topo)
      var usosPagos = 0
      var usosPendentes = 0
      var receita = 0
      var usos = []
      try {
        for (;;) {
          var pg = $app.findRecordsByFilter(
            'payments',
            "coupon_code = {:code} && status = 'paid'",
            '-created',
            500,
            usosPagos,
            { code: code },
          )
          for (var j = 0; j < pg.length; j++) {
            var p = pg[j]
            var uid = ''
            try {
              uid = String(p.getString('user') || '')
            } catch (_) {}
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
            var uData = ''
            var uAmount = 0
            var uDesc = 0
            try {
              uData = String(p.get('created') || '')
            } catch (_) {}
            try {
              uAmount = Number(p.getFloat('amount') || 0)
              if (isNaN(uAmount)) uAmount = 0
            } catch (_) {}
            try {
              uDesc = Number(p.getFloat('discount_amount') || 0)
              if (isNaN(uDesc)) uDesc = 0
            } catch (_) {}
            receita += uDesc
            if (usos.length < 50) {
              usos.push({
                nome: nome,
                email: email,
                data: uData,
                amount: uAmount,
                discount_amount: uDesc,
              })
            }
          }
          usosPagos += pg.length
          if (pg.length < 500) break
        }
      } catch (dbErr2) {
        console.error('[admin/cupons] usos pagos falhou para ' + code + ': ' + dbErr2.message)
      }

      try {
        for (;;) {
          var pq = $app.findRecordsByFilter(
            'payments',
            "coupon_code = {:code} && status = 'pending' && created >= {:limite}",
            '-created',
            500,
            usosPendentes,
            { code: code, limite: limiteIso },
          )
          usosPendentes += pq.length
          if (pq.length < 500) break
        }
      } catch (dbErr3) {
        console.error('[admin/cupons] pendentes falhou para ' + code + ': ' + dbErr3.message)
      }

      // --- campos do cupom, cada um blindado ---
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
        valor = Number(cup.getFloat('discount_value') || 0)
        if (isNaN(valor)) valor = 0
      } catch (_) {}
      var maxUses = 0
      try {
        maxUses = Number(cup.getFloat('max_uses') || 0)
        if (isNaN(maxUses) || maxUses < 0) maxUses = 0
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

      // applies_to (select múltiplo) -> array de strings serializável
      var aplOut = []
      try {
        if (aplica && aplica.length) {
          for (var k = 0; k < aplica.length; k++) {
            aplOut.push(String(aplica[k] || ''))
          }
        }
      } catch (_) {
        aplOut = []
      }

      out.push({
        id: String(cup.id || ''),
        code: code,
        discount_type: tipo,
        discount_value: valor,
        applies_to: aplOut,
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
  } catch (panicErr) {
    // Qualquer exceção que escape dos try/catch internos volta aqui: 500 COM
    // mensagem específica em português, nunca mais o panic genérico.
    var msgPanic = 'desconhecido'
    try {
      msgPanic = String(panicErr && panicErr.message ? panicErr.message : panicErr)
    } catch (_) {}
    console.error('[admin/cupons] erro na listagem de cupons: ' + msgPanic)
    return e.json(500, { error: 'Erro ao listar cupons: ' + msgPanic })
  }
})
