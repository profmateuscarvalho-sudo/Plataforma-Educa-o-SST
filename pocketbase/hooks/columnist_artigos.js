// ---------------------------------------------------------------------------
// COLUNISTA — ROTAS AUTENTICADAS (Hub Parte 2a, só backend).
//
// Regra JSVM: declarações top-level NÃO são visíveis dentro de callbacks —
// toda lógica fica inline em cada handler (mesmo padrão de
// mentorship_mentor.js / magazine_read_link.js).
//
// Rotas (todas com $apis.requireAuth() + checagem dentro do handler):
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
//          status, columnist, editorial_comments ou arquivos admin.
//
// Permissões: admin (e.auth.role === 'admin') passa em todas; colunista é o
// campo columnist do PRÓPRIO e.auth. Erros com console.error (logger invisível).
// ---------------------------------------------------------------------------

// --- Proteção da flag users.columnist -------------------------------------
// users.update permite self-update (id = @request.auth.id) e users.create é
// público (cadastro). Sem esta guarda, qualquer usuário se promoveria a
// colunista (nível Ouro no access_guard). Aqui: não-admin NÃO muda
// columnist/column_name nem no create nem no update; superuser passa.
onRecordCreateRequest((e) => {
  var isAdmin = false
  try {
    var info0 = e.requestInfo()
    isAdmin = !!(info0 && info0.auth && String(info0.auth.getString('role') || '') === 'admin')
    if (info0 && info0.auth && info0.auth.isSuperuser && info0.auth.isSuperuser()) isAdmin = true
  } catch (_) {}
  if (!isAdmin) {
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
  var isAdmin = false
  try {
    var info1 = e.requestInfo()
    isAdmin = !!(info1 && info1.auth && String(info1.auth.getString('role') || '') === 'admin')
    if (info1 && info1.auth && info1.auth.isSuperuser && info1.auth.isSuperuser()) isAdmin = true
  } catch (_) {}
  if (!isAdmin) {
    try {
      var orig = $app.findRecordById('users', e.record.id)
      e.record.set('columnist', orig.getBool('columnist'))
      e.record.set('column_name', orig.getString('column_name'))
    } catch (origErr) {
      console.error(
        '[columnista] falha ao restaurar flag original: ' +
          (origErr && origErr.message ? origErr.message : origErr),
      )
      TOK_MARK
    }
  }
  return e.next()
}, 'users')

// --- Helpers de IP (mesma extração do ipag_payment.js) ---------------------
// (inline em cada rota que precisa — nada de top-level dentro de callbacks)

function clientIpDe(e) {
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

// --- Termo ativo: helper inline replicado (retorna via função local) -------
function termoAtivoDe() {
  var ativos = $app.findRecordsByFilter('columnist_terms', 'ativo = true', '-created', 1, 0)
  if (!ativos || ativos.length === 0) return null
  var t = ativos[0]
  return {
    id: t.id,
    texto: String(t.get('texto') || ''),
    versao: String(t.get('versao') || ''),
  }
}

function ehAdmin(e) {
  try {
    if (e.auth && String(e.auth.getString('role') || '') === 'admin') return true
  } catch (_) {}
  try {
    if (e.auth && e.auth.isSuperuser && e.auth.isSuperuser()) return true
  } catch (_) {}
  return false
}

function artigosJson(rec) {
  var out = {
    id: rec.id,
    title: '',
    resumo: '',
    content: '',
    columnist_observations: '',
    editorial_comments: '',
    status: '',
    columnist: '',
    created: '',
    updated: '',
  }
  try {
    out.title = String(rec.get('title') || '')
  } catch (_) {}
  try {
    out.resumo = String(rec.get('resumo') || '')
  } catch (_) {}
  try {
    out.content = String(rec.get('content') || '')
  } catch (_) {}
  try {
    out.columnist_observations = String(rec.get('columnist_observations') || '')
  } catch (_) {}
  try {
    out.editorial_comments = String(rec.get('editorial_comments') || '')
  } catch (_) {}
  try {
    out.status = String(rec.get('status') || '')
  } catch (_) {}
  try {
    out.columnist = String(rec.get('columnist') || '')
  } catch (_) {}
  try {
    out.created = String(rec.get('created') || '')
  } catch (_) {}
  try {
    out.updated = String(rec.get('updated') || '')
  } catch (_) {}
  return out
}

// --- (1) GET /backend/v1/columnista/termo ----------------------------------
routerAdd(
  'GET',
  '/backend/v1/columnista/termo',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    try {
      var t = termoAtivoDe()
      if (!t) return e.json(404, { error: 'Nenhum termo ativo no momento' })
      return e.json(200, { ok: true, texto: t.texto, versao: t.versao })
    } catch (err) {
      console.error('[columnista/termo] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { error: 'Erro ao carregar o termo' })
    }
  },
  $apis.requireAuth(),
)

// --- (2) POST /backend/v1/columnista/aceitar-termo -------------------------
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
    var versaoInformada = String(body.versao || body.versão || '').trim()
    var uid = String(e.auth.id || '')
    if (!uid) return e.json(401, { error: 'Login necessário' })
    if (!versaoInformada) return e.json(400, { error: 'versão do termo é obrigatória' })

    try {
      var ativo = termoAtivoDe()
      if (!ativo) return e.json(400, { error: 'Nenhum termo ativo no momento' })
      if (versaoInformada !== ativo.versao) {
        return e.json(400, {
          error: 'Versão informada não corresponde ao termo ativo',
          versao_ativa: ativo.versao,
        })
      }

      // Idempotente: aceite repetido da mesma versão não duplica registro.
      var jaTem = $app.findRecordsByFilter(
        'columnist_acceptances',
        'user = {:u} && versao = {:v}',
        '',
        1,
        0,
        { u: uid, v: ativo.versao },
      )
      if (jaTem && jaTem.length > 0) {
        return e.json(200, { ok: true, versao: ativo.versao, ja_aceito: true })
      }

      var col = $app.findCollectionByNameOrId('columnist_acceptances')
      var rec = new Record(col)
      rec.set('user', uid)
      rec.set('versao', ativo.versao)
      rec.set('data', new Date().toISOString())
      rec.set('ip', clientIpDe(e))
      $app.save(rec)
      return e.json(200, { ok: true, versao: ativo.versao })
    } catch (err2) {
      console.error(
        '[columnista/aceitar-termo] erro: ' + (err2 && err2.message ? err2.message : err2),
      )
      return e.json(500, { error: 'Erro ao registrar o aceite' })
    }
  },
  $apis.requireAuth(),
)

// --- (3) GET /backend/v1/columnista/artigos --------------------------------
routerAdd(
  'GET',
  '/backend/v1/columnista/artigos',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')
    var admin = ehAdmin(e)
    var ehColunista = false
    try {
      ehColunista = e.auth.getBool('columnist') === true
    } catch (_) {}
    if (!admin && !ehColunista) {
      return e.json(403, { error: 'Acesso restrito a colunistas' })
    }
    try {
      var recs = admin
        ? $app.findRecordsByFilter('articles', 'id != ""', '-created', 500, 0)
        : $app.findRecordsByFilter('articles', 'columnist = {:u}', '-created', 500, 0, { u: uid })
      var lista = []
      for (var i = 0; i < recs.length; i++) lista.push(artigosJson(recs[i]))
      return e.json(200, { ok: true, artigos: lista })
    } catch (err3) {
      console.error('[columnista/artigos] erro: ' + (err3 && err3.message ? err3.message : err3))
      return e.json(500, { error: 'Erro ao listar seus artigos' })
    }
  },
  $apis.requireAuth(),
)

// --- (4) POST /backend/v1/columnista/artigos -------------------------------
routerAdd(
  'POST',
  '/backend/v1/columnista/artigos',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Login necessário' })
    var uid = String(e.auth.id || '')
    var admin = ehAdmin(e)
    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {
      body = {}
    }

    var ehColunista = false
    try {
      ehColunista = e.auth.getBool('columnist') === true
    } catch (_) {}
    if (!admin && !ehColunista) {
      return e.json(403, { error: 'Acesso restrito a colunistas' })
    }

    // Whitelist estrita: só estes 4 campos vêm do corpo do request.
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

    try {
      // Colunista precisa de aceite da versão ATIVA do termo (admin dispensado).
      if (!admin) {
        var ativo = termoAtivoDe()
        if (!ativo)
          return e.json(403, { error: 'Nenhum termo ativo — não é possível enviar artigos' })
        var aceites = $app.findRecordsByFilter(
          'columnist_acceptances',
          'user = {:u} && versao = {:v}',
          '',
          1,
          0,
          { u: uid, v: ativo.versao },
        )
        if (!aceites || aceites.length === 0) {
          return e.json(403, {
            error:
              'É necessário aceitar o termo vigente (versão ' +
              ativo.versao +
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
        try {
          var aute = $app.findRecordsByFilter('authors', 'email = {:em}', '', 1, 0, {
            em: emailUser,
          })
          if (aute && aute.length > 0) autorId = aute[0].id
        } catch (_) {}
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

      return e.json(201, { ok: true, artigo: artigosJson(artigo) })
    } catch (err4) {
      console.error(
        '[columnista/artigos criar] erro: ' + (err4 && err4.message ? err4.message : err4),
      )
      return e.json(500, { error: 'Erro ao criar o artigo' })
    }
  },
  $apis.requireAuth(),
)

// --- (5) PATCH|POST /backend/v1/columnista/artigos/{id} --------------------
function editarArtigoHandler(e) {
  if (!e.auth) return e.json(401, { error: 'Login necessário' })
  var uid = String(e.auth.id || '')
  var admin = ehAdmin(e)
  var artigoId = String(e.request.pathValue('id') || '').trim()
  if (!artigoId) return e.json(400, { error: 'id do artigo é obrigatório' })
  var body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {
    body = {}
  }

  try {
    var artigo = null
    try {
      artigo = $app.findRecordById('articles', artigoId)
    } catch (_) {
      return e.json(404, { error: 'Artigo não encontrado' })
    }

    var donoId = ''
    try {
      donoId = String(artigo.get('columnist') || '')
    } catch (_) {}

    if (!admin) {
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

    // Whitelist estrita — NUNCA status, columnist, editorial_comments ou arquivos.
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
    return e.json(200, { ok: true, artigo: artigosJson(artigo) })
  } catch (err5) {
    console.error(
      '[columnista/artigos editar] erro: ' + (err5 && err5.message ? err5.message : err5),
    )
    return e.json(500, { error: 'Erro ao atualizar o artigo' })
  }
}

routerAdd('PATCH', '/backend/v1/columnista/artigos/{id}', editarArtigoHandler, $apis.requireAuth())
routerAdd('POST', '/backend/v1/columnista/artigos/{id}', editarArtigoHandler, $apis.requireAuth())
