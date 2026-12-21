// ---------------------------------------------------------------------------
// ADMIN — PAINEL DE CUPONS (aba "Cupons" de /admin/cupons)
//
// Rotas (somente admin; gate de papel DENTRO do handler, sem middleware):
//   GET /backend/v1/admin/cupons — lista de cupons + usos + receita gerada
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
