// ---------------------------------------------------------------------------
// vouchers.js — PASSO 1 dos vouchers (só backend).
//
//   POST /backend/v1/voucher/resgatar   (usuário logado, body {code})
//   GET  /backend/v1/admin/vouchers     (role admin: vouchers + usos)
//
// Voucher = código que dá acesso grátis a um plano por X dias (colunistas e
// convidados). Coleções "vouchers" e "voucher_redemptions" (migração 0209) têm
// regras null (só admin/superuser) — o resgate é pela rota custom abaixo.
//
// REGRAS do resgate (decisão do dono):
//   - Voucher válido: existe, active=true, não vencido (expires_at, fuso SP),
//     usos < max_uses (0 = ilimitado) e usuário ainda NÃO resgatou este code.
//   - Data final = MAIOR entre hoje e a contract_end_date atual, + days.
//   - NUNCA rebaixa plano: se o usuário tem Ouro vigente e o voucher é Prata,
//     mantém Ouro e só soma os dias. Prata→Ouro sobe o plano.
//   - Este passo torna o voucher o TERCEIRO escritor legítimo de
//     contract_end_date (antes: webhook iPag + edição manual do admin) —
//     sem alterar o webhook, cadastro, preços ou telas.
//   - Invalida o cache do access_guard (chave access:<userId> em $app.store(),
//     mesmo padrão de access_guard_invalidate.js / ipag_webhook.js).
//
// JSVM (padrão do projeto): TODO helper é declarado DENTRO de cada callback —
// declaração top-level não é visível dentro de callbacks; sem imports; só
// globals $app/$secrets/console. Unicidade do code é checada NOS HOOKS de
// create/update da coleção (sem índice, pedido explícito).
// ---------------------------------------------------------------------------

// --- UNICIDADE DO CODE (sem índice): create + update na coleção vouchers ---
// Guarda em MAIÚSCULAS e bloqueia outro voucher vivo com o mesmo code. Voucher
// apagado libera o code de novo (sem índice, a checagem ignora registros de
// resgates; voucher_redemptions não guarda code).
onRecordCreateRequest((e) => {
  var rec = e.record
  if (!rec) return e.next()
  try {
    if (rec.collection().name !== 'vouchers') return e.next()
  } catch (_) {
    return e.next()
  }
  var code = String(rec.getString('code') || '')
    .trim()
    .toUpperCase()
  if (!code) return e.badRequestError('O código do voucher é obrigatório.')
  rec.set('code', code)
  try {
    var dup = $app.findFirstRecordByFilter('vouchers', 'code = {:code}', { code: code })
    if (dup && dup.id !== rec.id) {
      return e.badRequestError('Já existe um voucher com este código.')
    }
  } catch (_) {
    // findFirstRecordByFilter sem resultado entra aqui — não existe duplicado.
  }
  return e.next()
}, 'vouchers')

onRecordUpdateRequest((e) => {
  var rec = e.record
  if (!rec) return e.next()
  try {
    if (rec.collection().name !== 'vouchers') return e.next()
  } catch (_) {
    return e.next()
  }
  var codeUp = String(rec.getString('code') || '')
    .trim()
    .toUpperCase()
  if (!codeUp) return e.badRequestError('O código do voucher é obrigatório.')
  rec.set('code', codeUp)
  try {
    var dupUp = $app.findFirstRecordByFilter('vouchers', 'code = {:code}', { code: codeUp })
    if (dupUp && dupUp.id !== rec.id) {
      return e.badRequestError('Já existe um voucher com este código.')
    }
  } catch (_) {}
  return e.next()
}, 'vouchers')

// --- POST /backend/v1/voucher/resgatar (usuário logado) ---
routerAdd(
  'POST',
  '/backend/v1/voucher/resgatar',
  (e) => {
    // --- helpers INLINE (JSVM: nada de top-level referenciado no callback) ---
    // Hoje em SP (UTC-3 fixo), como string YYYY-MM-DD — mesmo padrão do guard.
    function hojeSpDate() {
      return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
    }
    // Soma dias a uma data YYYY-MM-DD sem cruzar problemas de fuso:
    // parse civil -> Date.UTC -> soma -> volta para partes UTC.
    function somaDias(ymd, days) {
      var p = String(ymd).slice(0, 10).split('-')
      var ms = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) + days * 24 * 3600 * 1000
      var d = new Date(ms)
      return d.toISOString().slice(0, 10)
    }
    // Invalida o cache do access_guard do usuário (mesma mecânica de
    // access_guard_invalidate.js — declarada inline: JSVM, pool separado).
    function limparCacheDe(userId) {
      try {
        var st = $app.store()
        if (userId) st.remove('access:' + userId)
      } catch (err) {
        console.warn('[vouchers] falha ao invalidar cache de acesso: ' + (err && err.message))
      }
    }

    var userId = ''
    try {
      userId = e.auth ? String(e.auth.id || '') : ''
    } catch (_) {}
    if (!userId) {
      return e.unauthorizedError('Sessão expirada. Faça login para resgatar o voucher.')
    }

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {
      body = {}
    }
    var code = String(body.code || '')
      .trim()
      .toUpperCase()
    if (!code) {
      return e.badRequestError('Informe o código do voucher.')
    }
    // Formato: só letras, números, hífen e underline, até 30 caracteres
    // (mesma regex dos cupons) — nada fora do padrão chega ao banco.
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(code)) {
      return e.json(404, { ok: false, error: 'Código inválido' })
    }

    // 1) voucher existe (filtro parametrizado, padrão dos cupons)
    var voucher = null
    try {
      voucher = $app.findFirstRecordByFilter('vouchers', 'code = {:code}', { code: code })
    } catch (_) {
      voucher = null
    }
    if (!voucher) {
      return e.json(404, { ok: false, error: 'Código inválido' })
    }

    // 2) ativo
    var ativo = false
    try {
      ativo = voucher.getBool('active')
    } catch (_) {}
    if (!ativo) {
      return e.json(400, { ok: false, error: 'Código inválido' })
    }

    // 3) não vencido (fuso SP)
    var hoje = hojeSpDate()
    var expira = ''
    try {
      expira = String(voucher.get('expires_at') || '').trim()
    } catch (_) {}
    if (expira !== '' && expira.slice(0, 10) < hoje) {
      return e.json(400, { ok: false, error: 'Voucher vencido' })
    }

    // 4) usuário ainda não resgatou este voucher (uma vez por usuário, mesmo
    //    que o voucher ainda tenha usos sobrando) — filtro parametrizado.
    try {
      $app.findFirstRecordByFilter(
        'voucher_redemptions',
        'voucher = {:voucher} && user = {:user}',
        { voucher: voucher.id, user: userId },
      )
      return e.json(400, { ok: false, error: 'Você já usou este voucher' })
    } catch (_) {
      // não encontrou — segue
    }

    // 5) usos < max_uses (0 = ilimitado). Contagem paginada — countRecords
    //    lança TypeError no JSVM com string (padrão admin_students.js).
    var maxUses = 0
    try {
      maxUses = Number(voucher.getFloat('max_uses') || 0)
    } catch (_) {}
    var usos = 0
    try {
      for (;;) {
        var pg = $app.findRecordsByFilter(
          'voucher_redemptions',
          'voucher = {:voucher}',
          '-created',
          500,
          usos,
          { voucher: voucher.id },
        )
        usos += pg.length
        if (pg.length < 500) break
      }
    } catch (cErr) {
      console.error('[vouchers] falha ao contar usos: ' + (cErr && cErr.message))
      return e.json(500, { ok: false, error: 'Erro ao validar o voucher. Tente novamente.' })
    }
    if (maxUses > 0 && usos >= maxUses) {
      return e.json(400, { ok: false, error: 'Voucher esgotado' })
    }

    // 6) usuário atual — lido do banco ($app), não do token (pode estar velho)
    var user = null
    try {
      user = $app.findRecordById('users', userId)
    } catch (uErr) {
      console.error('[vouchers] usuário não encontrado: ' + (uErr && uErr.message))
      return e.json(500, { ok: false, error: 'Erro ao resgatar o voucher. Tente novamente.' })
    }

    // 7) NOVA DATA: maior entre hoje e a contract_end_date atual, + days.
    var tierVoucher = String(voucher.getString('plan_tier') || 'prata').toLowerCase()
    var curEnd = ''
    try {
      curEnd = String(user.getString('contract_end_date') || '').trim()
    } catch (_) {}
    var curYmd = curEnd !== '' ? curEnd.slice(0, 10) : ''
    var baseYmd = hoje
    if (curYmd !== '' && curYmd > hoje) {
      baseYmd = curYmd
    }
    var novaData = somaDias(baseYmd, Number(voucher.getFloat('days') || 0))

    // 8) NUNCA rebaixa: Ouro vigente + voucher Prata = mantém Ouro (só soma os
    //    dias). Prata→Ouro sobe. Data vencida/vazia = o voucher manda.
    var curTier = ''
    try {
      curTier = String(user.getString('plan_tier') || '').toLowerCase()
    } catch (_) {}
    var contratoVigente = curYmd !== '' && curYmd >= hoje
    var novoTier = tierVoucher
    if (contratoVigente && curTier === 'ouro' && tierVoucher === 'prata') {
      novoTier = 'ouro'
    }

    user.set('plan_tier', novoTier)
    user.set('contract_end_date', novaData)
    $app.save(user)

    // 9) registro da redenção + invalidação do cache do access_guard
    var redCol = $app.findCollectionByNameOrId('voucher_redemptions')
    var red = new Record(redCol)
    red.set('voucher', voucher.id)
    red.set('user', userId)
    red.set('granted_until', novaData)
    $app.save(red)

    limparCacheDe(userId)

    $app
      .logger()
      .info(
        '[vouchers] resgatado code=' +
          code +
          ' user=' +
          userId +
          ' tier=' +
          novoTier +
          ' until=' +
          novaData,
      )

    return e.json(200, {
      ok: true,
      plan_tier: novoTier,
      until: novaData,
    })
  },
  $apis.requireAuth(),
)

// --- GET /backend/v1/admin/vouchers (role admin) ---
// Lista de vouchers com contagem de usos e quem usou (nome, e-mail, data).
routerAdd(
  'GET',
  '/backend/v1/admin/vouchers',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }

    try {
      var vouchers = $app.findRecordsByFilter('vouchers', '', '-created', 500, 0)
      var hojeAdm = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

      var items = []
      for (var i = 0; i < vouchers.length; i++) {
        var v = vouchers[i]
        var usos = 0
        var usadosPor = []
        try {
          for (;;) {
            var pg = $app.findRecordsByFilter(
              'voucher_redemptions',
              'voucher = {:voucher}',
              '-created',
              500,
              usos,
              { voucher: v.id },
            )
            for (var j = 0; j < pg.length; j++) {
              var rUser = ''
              var rData = ''
              try {
                rUser = String(pg[j].getString('user') || '')
              } catch (_) {}
              try {
                rData = String(pg[j].get('created') || '')
              } catch (_) {}
              var nome = ''
              var email = ''
              if (rUser) {
                try {
                  var u = $app.findRecordById('users', rUser)
                  nome = String(u.getString('name') || '')
                  email = String(u.getString('email') || '')
                } catch (_) {}
              }
              usadosPor.push({ name: nome, email: email, redeemed_at: rData })
            }
            usos += pg.length
            if (pg.length < 500) break
          }
        } catch (cErr) {
          console.error('[vouchers] falha ao listar usos: ' + (cErr && cErr.message))
        }

        var expiraAdm = ''
        try {
          expiraAdm = String(v.get('expires_at') || '').trim()
        } catch (_) {}

        items.push({
          id: v.id,
          code: v.getString('code'),
          plan_tier: v.getString('plan_tier'),
          days: v.getFloat('days'),
          max_uses: v.getFloat('max_uses'),
          expires_at: expiraAdm,
          active: v.getBool('active'),
          note: v.getString('note'),
          created: v.getString('created'),
          uses: usos,
          exhausted: v.getFloat('max_uses') > 0 && usos >= v.getFloat('max_uses'),
          expired: expiraAdm !== '' && expiraAdm.slice(0, 10) < hojeAdm,
          used_by: usadosPor,
        })
      }

      return e.json(200, { items: items })
    } catch (err) {
      console.error('[vouchers] falha na listagem admin:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao carregar vouchers' })
    }
  },
  $apis.requireAuth(),
)
