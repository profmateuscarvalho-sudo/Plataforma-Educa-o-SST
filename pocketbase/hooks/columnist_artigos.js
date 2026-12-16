// ---------------------------------------------------------------------------
// COLUNISTA — ROTAS AUTENTICADAS (Hub Parte 2a, só backend).
//
// Regra JSVM desta plataforma: declarações top-level (mesmo do PRÓPRIO arquivo)
// NÃO são visíveis dentro de callbacks (Hook scoping error) — por isso TODA a
// lógica de cada rota é inline, com helpers duplicados dentro de cada callback.
//
// Rotas (todas com $apis.requireAuth() como middleware + checagem de papel
// DENTRO do handler):
//   GET  /backend/v1/columnista/termo          → termo ativo (texto + versão)
//   POST /backend/v1/columnista/aceitar-termo  → grava aceite (usuário, versão,
//                                                data, IP); 400 se não houver
//                                                termo ativo ou versão != ativa
//   GET  /backend/v1/columnista/artigos        → lista só os artigos do próprio
//                                                colunista (admin: todos)
//   POST /backend/v1/columnista/artigos        → cria artigo (status=submitted);
//                                                403 sem flag columnist ou sem
//                                                aceite da versão ATIVA
//   PATCH|POST /backend/v1/columnista/artigos/{id}
//        → edita SÓ o próprio artigo e SÓ em status submitted|ajustes; whitelist
//          estrita (title, resumo, content, columnist_observations) — nunca
//          status, columnist, editorial_comments ou arquivos.
//
// Segurança: só findRecordsByFilter com filtro de parâmetros {:p} ou string
// literal de campos conhecidos e limit literal; nenhum dado do request entra
// por concatenação em filtro. Sem $os, sem fetch/$http, sem segredo em log.
// ---------------------------------------------------------------------------

// --- Proteção da flag users.columnist (anti auto-promoção) ------------------
// users.update permite self-update (id = @request.auth.id) e o cadastro é
// público. Sem esta guarda, qualquer usuário se promoveria a colunista
// (nível Ouro no access_guard). Não-admin NÃO muda columnist/column_name
// nem no create nem no update; admin/superuser passa.
onRecordCreateRequest((e) => {
  var isAdminC = false
  try {
    var infoC = e.requestInfo()
    isAdminC = !!(infoC && infoC.auth && String(infoC.auth.getString('role') || '') === 'admin')
    if (infoC && infoC.auth && infoC.auth.isSuperuser && infoC.auth.isSuperuser()) isAdminC = true
  } catch (_) {}
  if (!isAdminC) {
    try {
      e.record.set('columnist', false)
    } catch (_) {}
    try {
      e.record.set('column_name', '')
    } catch (_) {}
  }
  return e.next()
}, 'users')

onRecordUpdateRequest((e) => {
  var isAdminU = false
  try {
    var infoU = e.requestInfo()
    isAdminU = !!(infoU && infoU.auth && String(infoU.auth.getString('role') || '') === 'admin')
    if (infoU && infoU.auth && infoU.auth.isSuperuser && infoU.auth.isSuperuser()) isAdminU = true
  } catch (_) {}
  if (isAdminU) return e.next()
  // Fail-closed: se não conseguir ler o valor original, a flag vira false —
  // um não-admin nunca sai desta rota promovido a colunista.
  var origColumnist = false
  var origColumnName = ''
  try {
    var orig = $app.findRecordById('users', e.record.id)
    origColumnist = orig.getBool('columnist') === true
    origColumnName = String(orig.getString('column_name') || '')
  } catch (origErr) {
    console.error(
      '[columnista] falha ao ler flag original de users: ' +
        (origErr && origErr.message ? origErr.message : origErr),
    )
  }
  try {
    e.record.set('columnist', origColumnist)
  } catch (_) {}
  try {
    e.record.set('column_name', origColumnName)
  } catch (_) {}
  return e.next()
}, 'users')

// --- (1) GET /backend/v1/columnista/termo -----------------------------------
routerAdd(
  'GET',
  '/backend/v1/columnista/termo',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    try {
      var ativos = $app.findRecordsByFilter('columnist_terms', 'ativo = true', '-created', 1, 0)
      if (!ativos || ativos.length === 0)
        return e.json(404, { error: 'Nenhum termo ativo no momento' })
      var t = ativos[0]
      return e.json(200, {
        ok: true,
        texto: String(t.get('texto') || ''),
        versao: String(t.get('versao') || ''),
      })
    } catch (err) {
      console.error('[columnista/termo] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { error: 'Erro ao carregar o termo' })
    }
  },
  $apis.requireAuth(),
)

// --- (2) POST /backend/v1/columnista/aceitar-termo --------------------------
routerAdd(
  'POST',
  '/backend/v1/columnista/aceitar-termo',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {
      body = {}
    }
    var uid = String(e.auth.id || '')
    if (!uid) return e.json(401, { error: 'Login necessário' })
    var versaoInformada = String(body.versao || '').trim()
    if (!versaoInformada) return e.json(400, { error: 'versão do termo é obrigatória' })

    function ipDoPedido() {
      var clientIp = ''
      var xff = ''
      try {
        xff = String(e.request.header.get('X-Forwarded-For') || '')
      } catch (_) {
        xff = ''
      }
      if (xff) clientIp = xff.split(',')[0].trim()
      if (!clientIp) {
        try {
          clientIp = String(e.request.header.get('X-Real-IP') || '').trim()
        } catch (_) {
          clientIp = ''
        }
      }
      if (!clientIp) {
        try {
          clientIp = String(e.request.remoteAddr || '').trim()
        } catch (_) {
          clientIp = ''
        }
      }
      return clientIp.replace(/^::ffff:/, '').trim()
    }

    try {
      var ativos2 = $app.findRecordsByFilter('columnist_terms', 'ativo = true', '-created', 1, 0)
      if (!ativos2 || ativos2.length === 0)
        return e.json(400, { error: 'Nenhum termo ativo no momento' })
      var versaoAtiva = String(ativos2[0].get('versao') || '')
      if (versaoInformada !== versaoAtiva) {
        return e.json(400, {
          error: 'Versão informada não corresponde ao termo ativo',
          versao_ativa: versaoAtiva,
        })
      }

      // Idempotente: aceite repetido da mesma versão não duplica registro.
      var jaTem = $app.findRecordsByFilter(
        'columnist_acceptances',
        'user = {:u} && versao = {:v}',
        '',
        1,
        0,
        { u: uid, v: versaoAtiva },
      )
      if (jaTem && jaTem.length > 0) {
        return e.json(200, { ok: true, versao: versaoAtiva, ja_aceito: true })
      }

      var col = $app.findCollectionByNameOrId('columnist_acceptances')
      var rec = new Record(col)
      rec.set('user', uid)
      rec.set('versao', versaoAtiva)
      rec.set('data', new Date().toISOString())
      rec.set('ip', ipDoPedido())
      $app.save(rec)
      return e.json(200, { ok: true, versao: versaoAtiva })
    } catch (err2) {
      console.error(
        '[columnista/aceitar-termo] erro: ' + (err2 && err2.message ? err2.message : err2),
      )
      return e.json(500, { error: 'Erro ao registrar o aceite' })
    }
  },
  $apis.requireAuth(),
)

// --- (3) GET /backend/v1/columnista/artigos ---------------------------------
routerAdd(
  'GET',
  '/backend/v1/columnista/artigos',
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
    var ehColunista = false
    try {
      ehColunista = e.auth.getBool('columnist') === true
    } catch (_) {}
    if (!admin && !ehColunista) {
      return e.json(403, { error: 'Acesso restrito a colunistas' })
    }

    function artigosJsonA(rec) {
      var out = {
        id: rec.id,
        title: '',
        resumo: '',
        content: '',
        columnist_observations: '',
        editorial_comments: '',
        status: '',
        created: '',
        updated: '',
      }
      var campos = [
        'title',
        'resumo',
        'content',
        'columnist_observations',
        'editorial_comments',
        'status',
        'created',
        'updated',
      ]
      for (var k = 0; k < campos.length; k++) {
        try {
          out[campos[k]] = String(rec.get(campos[k]) || '')
        } catch (_) {}
      }
      return out
    }

    try {
      var recs = admin
        ? $app.findRecordsByFilter('articles', 'id != ""', '-created', 500, 0)
        : $app.findRecordsByFilter('articles', 'columnist = {:u}', '-created', 500, 0, {
            u: uid,
          })
      var lista = []
      for (var i = 0; i < recs.length; i++) lista.push(artigosJsonA(recs[i]))
      return e.json(200, { ok: true, artigos: lista })
    } catch (err3) {
      console.error('[columnista/artigos] erro: ' + (err3 && err3.message ? err3.message : err3))
      return e.json(500, { error: 'Erro ao listar seus artigos' })
    }
  },
  $apis.requireAuth(),
)

// --- (4) POST /backend/v1/columnista/artigos --------------------------------
routerAdd(
  'POST',
  '/backend/v1/columnista/artigos',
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
    var ehColunista = false
    try {
      ehColunista = e.auth.getBool('columnist') === true
    } catch (_) {}
    if (!admin && !ehColunista) {
      return e.json(403, { error: 'Acesso restrito a colunistas' })
    }

    // Whitelist estrita: só estes campos vêm do corpo do request.
    var title = String(body.title || '')
      .trim()
      .slice(0, 500)
    var resumo = String(body.resumo || '')
      .trim()
      .slice(0, 2000)
    var content = String(body.content || '').trim()
    var obs = String(body.columnist_observations || '')
      .trim()
      .slice(0, 4000)
    if (!title) return e.json(400, { error: 'Título é obrigatório' })
    if (!content) return e.json(400, { error: 'Texto do artigo é obrigatório' })

    function artigosJsonN(rec) {
      var out = {
        id: rec.id,
        title: '',
        resumo: '',
        content: '',
        columnist_observations: '',
        editorial_comments: '',
        status: '',
        created: '',
        updated: '',
      }
      var campos = [
        'title',
        'resumo',
        'content',
        'columnist_observations',
        'editorial_comments',
        'status',
        'created',
        'updated',
      ]
      for (var k = 0; k < campos.length; k++) {
        try {
          out[campos[k]] = String(rec.get(campos[k]) || '')
        } catch (_) {}
      }
      return out
    }

    try {
      // Colunista precisa de aceite da versão ATIVA do termo (admin dispensado).
      if (!admin) {
        var ativos3 = $app.findRecordsByFilter('columnist_terms', 'ativo = true', '-created', 1, 0)
        if (!ativos3 || ativos3.length === 0)
          return e.json(403, { error: 'Nenhum termo ativo — não é possível enviar artigos' })
        var versaoAtiva = String(ativos3[0].get('versao') || '')
        var aceites = $app.findRecordsByFilter(
          'columnist_acceptances',
          'user = {:u} && versao = {:v}',
          '',
          1,
          0,
          { u: uid, v: versaoAtiva },
        )
        if (!aceites || aceites.length === 0) {
          return e.json(403, {
            error:
              'É necessário aceitar o termo vigente (versão ' +
              versaoAtiva +
              ') antes de enviar artigos',
          })
        }
      }

      // articles.author é obrigatório (relation → authors): resolve/cria pelo
      // e-mail do usuário — registro server-side, regras de API não se aplicam.
      var emailUser = ''
      var nomeUser = ''
      var columnNome = ''
      try {
        emailUser = String(e.auth.getString('email') || '')
          .trim()
          .toLowerCase()
      } catch (_) {}
      try {
        nomeUser = String(e.auth.getString('name') || '').trim()
      } catch (_) {}
      try {
        columnNome = String(e.auth.getString('column_name') || '').trim()
      } catch (_) {}
      if (!nomeUser && emailUser) nomeUser = emailUser.split('@')[0]
      var nomeAutor = columnNome || nomeUser || 'Colunista'

      var autorId = ''
      if (emailUser) {
        var aute = $app.findRecordsByFilter('authors', 'email = {:em}', '', 1, 0, {
          em: emailUser,
        })
        if (aute && aute.length > 0) autorId = aute[0].id
      }
      if (!autorId) {
        var authorsCol = $app.findCollectionByNameOrId('authors')
        var novoAutor = new Record(authorsCol)
        novoAutor.set('name', nomeAutor)
        if (emailUser) novoAutor.set('email', emailUser)
        try {
          novoAutor.set('status', 'approved')
        } catch (_) {}
        $app.save(novoAutor)
        autorId = novoAutor.id
      }

      var artsCol = $app.findCollectionByNameOrId('articles')
      var artigo = new Record(artsCol)
      artigo.set('title', title)
      if (resumo) artigo.set('resumo', resumo)
      artigo.set('content', content)
      if (obs) artigo.set('columnist_observations', obs)
      artigo.set('columnist', uid)
      artigo.set('author', autorId)
      artigo.set('status', 'submitted')
      $app.save(artigo)

      return e.json(201, { ok: true, artigo: artigosJsonN(artigo) })
    } catch (err4) {
      console.error(
        '[columnista/artigos criar] erro: ' + (err4 && err4.message ? err4.message : err4),
      )
      return e.json(500, { error: 'Erro ao criar o artigo' })
    }
  },
  $apis.requireAuth(),
)

// --- (5) PATCH|POST /backend/v1/columnista/artigos/{id} ---------------------
routerAdd(
  'PATCH',
  '/backend/v1/columnista/artigos/{id}',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')
    var artigoId = String(e.request.pathValue('id') || '').trim()
    if (!artigoId) return e.json(400, { error: 'id do artigo é obrigatório' })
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

    function artigosJsonE(rec) {
      var out = {
        id: rec.id,
        title: '',
        resumo: '',
        content: '',
        columnist_observations: '',
        editorial_comments: '',
        status: '',
        created: '',
        updated: '',
      }
      var campos = [
        'title',
        'resumo',
        'content',
        'columnist_observations',
        'editorial_comments',
        'status',
        'created',
        'updated',
      ]
      for (var k = 0; k < campos.length; k++) {
        try {
          out[campos[k]] = String(rec.get(campos[k]) || '')
        } catch (_) {}
      }
      return out
    }

    try {
      var artigo = null
      try {
        artigo = $app.findRecordById('articles', artigoId)
      } catch (_) {
        return e.json(404, { error: 'Artigo não encontrado' })
      }

      if (!admin) {
        var donoId = ''
        try {
          donoId = String(artigo.get('columnist') || '')
        } catch (_) {}
        if (donoId !== uid) {
          return e.json(403, { error: 'Este artigo não é seu' })
        }
        var statusAtual = ''
        try {
          statusAtual = String(artigo.get('status') || '')
        } catch (_) {}
        // Só edita em Enviado (submitted) ou Ajustes solicitados (ajustes).
        if (statusAtual !== 'submitted' && statusAtual !== 'ajustes') {
          return e.json(403, {
            error: 'Este artigo não pode mais ser editado neste estado',
            status: statusAtual,
          })
        }
      }

      // Whitelist estrita — NUNCA status, columnist, editorial_comments/arquivos.
      var alterou = false
      if (body.title !== undefined && body.title !== null) {
        var nt = String(body.title).trim().slice(0, 500)
        if (!nt) return e.json(400, { error: 'Título não pode ficar vazio' })
        artigo.set('title', nt)
        alterou = true
      }
      if (body.resumo !== undefined && body.resumo !== null) {
        artigo.set('resumo', String(body.resumo).trim().slice(0, 2000))
        alterou = true
      }
      if (body.content !== undefined && body.content !== null) {
        var nc = String(body.content).trim()
        if (!nc) return e.json(400, { error: 'Texto do artigo não pode ficar vazio' })
        artigo.set('content', nc)
        alterou = true
      }
      if (body.columnist_observations !== undefined && body.columnist_observations !== null) {
        artigo.set(
          'columnist_observations',
          String(body.columnist_observations).trim().slice(0, 4000),
        )
        alterou = true
      }
      if (!alterou) return e.json(400, { error: 'Nada para atualizar' })

      $app.save(artigo)
      return e.json(200, { ok: true, artigo: artigosJsonE(artigo) })
    } catch (err5) {
      console.error(
        '[columnista/artigos editar] erro: ' + (err5 && err5.message ? err5.message : err5),
      )
      return e.json(500, { error: 'Erro ao atualizar o artigo' })
    }
  },
  $apis.requireAuth(),
)
