// ---------------------------------------------------------------------------
// columnist_assistentes.js — ASSISTENTE DO COLUNISTA (Passo 1A, só backend).
//
// Rotas (todas com $apis.requireAuth() como middleware + checagem de papel
// DENTRO do handler):
//   POST   /backend/v1/colunista/assistentes        → vincula assistente por
//        e-mail ao colunista. Quem age: o próprio colunista (users.columnist =
//        true) ou admin (aí exige columnist_id no body). Erros em português:
//        e-mail inexistente ("Não há conta com este e-mail na plataforma"),
//        auto-vínculo recusado, vínculo já ativo não duplica; vínculo
//        desativado é reativado (active=true). added_by = quem agiu.
//   DELETE /backend/v1/colunista/assistentes/{id}   → só o colunista dono do
//        vínculo ou admin; marca active=false (nunca apaga o registro).
//   GET    /backend/v1/colunista/minhas-colunas     → para o logado, vínculos
//        ATIVOS onde ele é o assistente; devolve {columnist_id, nome do
//        colunista, column_name (de users), termo_aceito (sim/não via
//        users.columnist_terms_accepted_at)}.
//   GET    /backend/v1/colunista/assistentes?columnist_id= → lista os
//        assistentes (ativos e inativos) do colunista — só o próprio
//        colunista ou admin.
//
// REGRAS JSVM: declarações top-level NÃO são visíveis dentro dos callbacks —
// toda a lógica vive INLINE em cada rota. Sem imports, sem $os. Filtros SEMPRE
// parametrizados ({:p}); sem newQuery com COUNT/SUM (panic atravessa
// try/catch) — tudo com findRecordsByFilter + loop em memória.
// ---------------------------------------------------------------------------

// --- POST /backend/v1/colunista/assistentes ----------------------------------
routerAdd(
  'POST',
  '/backend/v1/colunista/assistentes',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')
    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {
      body = {}
    }

    var admin = false
    try {
      admin = String(e.auth.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (e.auth.isSuperuser && e.auth.isSuperuser()) admin = true
    } catch (_) {}

    // Colunista age por si (flag users.columnist); admin precisa columnist_id.
    var ehCol = false
    try {
      ehCol = e.auth.getBool('columnist') === true
    } catch (_) {}

    var columnistId = ''
    if (admin && !ehCol) {
      columnistId = String(body.columnist_id || '').trim()
      if (!columnistId)
        return e.json(400, { error: 'columnist_id é obrigatório quando um admin vincula' })
    } else if (!ehCol) {
      return e.json(403, { error: 'Acesso restrito a colunistas' })
    } else {
      columnistId = uid
      // Admin que também é colunista pode vincular a outra coluna via body.
      if (admin && body.columnist_id) columnistId = String(body.columnist_id).trim()
    }
    if (!columnistId) return e.json(400, { error: 'columnist_id inválido' })

    var email = String(body.email || '')
      .trim()
      .toLowerCase()
    if (!email) return e.json(400, { error: 'E-mail do assistente é obrigatório' })
    if (email.indexOf('@') < 1) return e.json(400, { error: 'E-mail inválido' })

    try {
      // O colunista dono precisa existir (admin pode ter informado id errado).
      var colunista = null
      try {
        colunista = $app.findRecordById('users', columnistId)
      } catch (_) {
        return e.json(404, { error: 'Colunista não encontrado' })
      }
      if (colunista.getBool('columnist') !== true) {
        return e.json(400, { error: 'Usuário informado não é colunista' })
      }

      // Acha o assistente pelo e-mail — filtro SEMPRE parametrizado.
      var achados = $app.findRecordsByFilter('users', 'email = {:em}', '', 1, 0, { em: email })
      if (!achados || achados.length === 0) {
        return e.json(400, { error: 'Não há conta com este e-mail na plataforma' })
      }
      var assistente = achados[0]
      var assistenteId = String(assistente.id || '')

      // NÃO vincula o próprio colunista a si mesmo.
      if (assistenteId === columnistId) {
        return e.json(400, { error: 'O colunista não pode ser assistente de si mesmo' })
      }

      // Vínculo existente? Reativa (sem duplicar) ou recusa se já ativo.
      var existentes = $app.findRecordsByFilter(
        'columnist_assistants',
        'columnist = {:c} && assistant = {:a}',
        '-created',
        1,
        0,
        { c: columnistId, a: assistenteId },
      )
      if (existentes && existentes.length > 0) {
        var vinc = existentes[0]
        if (vinc.getBool('active') === true) {
          return e.json(200, {
            ok: true,
            id: vinc.id,
            ja_ativo: true,
            assistant: {
              id: assistenteId,
              name: String(assistente.getString('name') || ''),
              email: String(assistente.getString('email') || ''),
            },
          })
        }
        vinc.set('active', true)
        vinc.set('added_by', uid)
        $app.save(vinc)
        return e.json(200, {
          ok: true,
          id: vinc.id,
          reativado: true,
          assistant: {
            id: assistenteId,
            name: String(assistente.getString('name') || ''),
            email: String(assistente.getString('email') || ''),
          },
        })
      }

      var col = $app.findCollectionByNameOrId('columnist_assistants')
      var rec = new Record(col)
      rec.set('columnist', columnistId)
      rec.set('assistant', assistenteId)
      rec.set('active', true)
      rec.set('added_by', uid)
      $app.save(rec)

      return e.json(201, {
        ok: true,
        id: rec.id,
        assistant: {
          id: assistenteId,
          name: String(assistente.getString('name') || ''),
          email: String(assistente.getString('email') || ''),
        },
      })
    } catch (err) {
      console.error(
        '[colunista/assistentes criar] erro: ' + (err && err.message ? err.message : err),
      )
      return e.json(500, { error: 'Erro ao vincular assistente' })
    }
  },
  $apis.requireAuth(),
)

// --- DELETE /backend/v1/colunista/assistentes/{id} ----------------------------
routerAdd(
  'DELETE',
  '/backend/v1/colunista/assistentes/{id}',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')
    var vincId = String(e.request.pathValue('id') || '').trim()
    if (!vincId) return e.json(400, { error: 'id do vínculo é obrigatório' })

    var admin = false
    try {
      admin = String(e.auth.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (e.auth.isSuperuser && e.auth.isSuperuser()) admin = true
    } catch (_) {}

    try {
      var vinc = null
      try {
        vinc = $app.findRecordById('columnist_assistants', vincId)
      } catch (_) {
        return e.json(404, { error: 'Vínculo não encontrado' })
      }

      var donoId = ''
      try {
        donoId = String(vinc.get('columnist') || '')
      } catch (_) {}
      // Só o colunista dono do vínculo ou admin.
      if (!admin && donoId !== uid) {
        return e.json(403, { error: 'Este vínculo não é seu' })
      }

      // Nunca apaga o registro: marca active=false.
      vinc.set('active', false)
      $app.save(vinc)
      return e.json(200, { ok: true, id: vincId, active: false })
    } catch (err2) {
      console.error(
        '[colunista/assistentes remover] erro: ' + (err2 && err2.message ? err2.message : err2),
      )
      return e.json(500, { error: 'Erro ao remover assistente' })
    }
  },
  $apis.requireAuth(),
)

// --- GET /backend/v1/colunista/minhas-colunas --------------------------------
routerAdd(
  'GET',
  '/backend/v1/colunista/minhas-colunas',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')

    try {
      // Vínculos ATIVOS onde o logado é o ASSISTENTE.
      var vincs = $app.findRecordsByFilter(
        'columnist_assistants',
        'assistant = {:a} && active = true',
        '-created',
        200,
        0,
        { a: uid },
      )
      var itens = []
      for (var i = 0; i < vincs.length; i++) {
        var colId = ''
        try {
          colId = String(vincs[i].get('columnist') || '')
        } catch (_) {}
        if (!colId) continue
        var colunista = null
        try {
          colunista = $app.findRecordById('users', colId)
        } catch (_) {
          colunista = null
        }
        var nome = ''
        var coluna = ''
        var termo = 'não'
        if (colunista) {
          try {
            nome = String(colunista.getString('name') || '')
          } catch (_) {}
          try {
            coluna = String(colunista.getString('column_name') || '')
          } catch (_) {}
          try {
            termo =
              colunista.getBool('columnist_terms_accepted_at') !== false &&
              String(colunista.get('columnist_terms_accepted_at') || '') !== ''
                ? 'sim'
                : 'não'
          } catch (_) {}
        }
        itens.push({
          id: vincs[i].id,
          columnist_id: colId,
          columnist_name: nome,
          column_name: coluna,
          termo_aceito: termo,
        })
      }
      return e.json(200, { ok: true, itens: itens })
    } catch (err3) {
      console.error(
        '[colunista/minhas-colunas] erro: ' + (err3 && err3.message ? err3.message : err3),
      )
      return e.json(500, { error: 'Erro ao carregar suas colunas' })
    }
  },
  $apis.requireAuth(),
)

// --- GET /backend/v1/colunista/assistentes?columnist_id= ----------------------
routerAdd(
  'GET',
  '/backend/v1/colunista/assistentes',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')

    var admin = false
    try {
      admin = String(e.auth.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (e.auth.isSuperuser && e.auth.isSuperuser()) admin = true
    } catch (_) {}
    var ehColL = false
    try {
      ehColL = e.auth.getBool('columnist') === true
    } catch (_) {}
    if (!admin && !ehColL) return e.json(403, { error: 'Acesso restrito a colunistas' })

    // Sem columnist_id: o próprio colunista lista os seus; admin precisa do id.
    var columnistId = uid
    var qid = ''
    try {
      qid = String(e.requestInfo().query.columnist_id || '').trim()
    } catch (_) {
      qid = ''
    }
    if (qid) {
      if (!admin && qid !== uid) {
        return e.json(403, { error: 'Você só pode listar os seus próprios assistentes' })
      }
      columnistId = qid
    } else if (admin && !ehColL) {
      return e.json(400, { error: 'columnist_id é obrigatório para admin' })
    }

    try {
      // Ativos E inativos (ativação fica visível na lista).
      var vincs2 = $app.findRecordsByFilter(
        'columnist_assistants',
        'columnist = {:c}',
        '-created',
        200,
        0,
        { c: columnistId },
      )
      var itens2 = []
      for (var j = 0; j < vincs2.length; j++) {
        var assId = ''
        try {
          assId = String(vincs2[j].get('assistant') || '')
        } catch (_) {}
        var ass = null
        try {
          ass = $app.findRecordById('users', assId)
        } catch (_) {
          ass = null
        }
        var item = {
          id: vincs2[j].id,
          active: vincs2[j].getBool('active') === true,
          added_by: '',
          created: '',
        }
        try {
          item.created = String(vincs2[j].get('created') || '')
        } catch (_) {}
        try {
          item.added_by = String(vincs2[j].get('added_by') || '')
        } catch (_) {}
        if (ass) {
          item.assistant = {
            id: ass.id,
            name: String(ass.getString('name') || ''),
            email: String(ass.getString('email') || ''),
          }
        } else {
          item.assistant = { id: assId, name: '', email: '' }
        }
        itens2.push(item)
      }
      return e.json(200, { ok: true, itens: itens2 })
    } catch (err4) {
      console.error(
        '[colunista/assistentes listar] erro: ' + (err4 && err4.message ? err4.message : err4),
      )
      return e.json(500, { error: 'Erro ao listar assistentes' })
    }
  },
  $apis.requireAuth(),
)
