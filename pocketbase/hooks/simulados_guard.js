// ---------------------------------------------------------------------------
// simulados_guard.js — "Simulado do mês" e bloqueio por plano (decisão do
// Mateus, PARTE A — só servidor).
//
// Regra:
//   - Simulado do mês = simulado ATIVO (active=true) mais recente, pela data
//     de criação. Automático — nenhum campo no admin.
//   - Free e visitante anônimo: SÓ o simulado do mês tem questões legíveis e
//     aceita respostas. Qualquer outro → 403 "Disponível no Plano Prata".
//   - Prata/Ouro/colunista (contrapartida Prata)/admin: tudo, como antes.
//   - A LISTA de simulados (títulos/descrição) segue pública — coleção
//     'simulados' não muda (listRule/viewRule ""). O bloqueio é só nas
//     QUESTÕES e no ENVIO de respostas.
//
// Como o front lê as questões hoje: direto da coleção simulado_questions
// (listRule/viewRule "" = pública). Fechar essa regra quebraria o admin via
// SDK? Não — o admin usa a mesma coleção com token de admin, e regra vazia
// continua necessária para o admin comum (role admin). Então a regra da
// coleção fica: "@request.auth.role = 'admin'" para list/view — o admin do
// painel continua lendo/editando, e o público (Free/visitante/Prata) passa a
// ler as questões PELA ROTA custom abaixo, que aplica a regra do mês.
//
// Nível do usuário (MESMA lógica do access_guard.js — reaproveitada, inline):
//   admin (role OU superuser) = 3; columnist=true = mínimo 2; plan_tier
//   prata|ouro COM contract_end_date vigente = 2/3; assinatura active cujo
//   plano tem "prata"/"ouro" no nome = 2/3. Maior nível vence.
//
// JSVM: TODO helper é declarado DENTRO do callback (top-level de outro
// escopo não é visível). Cache em $app.store() com TTL guardado no valor.
// ---------------------------------------------------------------------------

// GET /backend/v1/simulados/status — PÚBLICA (visitante consulta, sem
// $apis.requireAuth()). Dado o usuário atual (ou anônimo), retorna:
//   { monthly_id, monthly_title, is_locked: { [simuladoId]: bool } }
// onde is_locked=true significa que AQUELE usuário não pode ler as questões
// nem enviar respostas daquele simulado (só Prata+ e o do mês passam).
routerAdd('GET', '/backend/v1/simulados/status', (e) => {
  // --- helpers (inline) ---
  function hojeSpDate() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }
  function getWithLoad(key, ttlMs, loadFn) {
    var st = null
    try {
      st = $app.store()
    } catch (_) {
      return loadFn()
    }
    var now = Date.now()
    try {
      var hit = st.get(key)
      if (hit && hit.exp && hit.exp > now) return hit.v
      if (hit) st.remove(key)
    } catch (_) {}
    var v = loadFn()
    try {
      st.set(key, { exp: now + ttlMs, v: v })
    } catch (_) {}
    return v
  }
  // Lista de simulados ativos (id, título) — cache 60s.
  function loadAtivos() {
    var out = []
    try {
      var rs = $app.findRecordsByFilter('simulados', 'active = true', '-created', 500, 0)
      for (var i = 0; i < rs.length; i++) {
        var t = ''
        try {
          t = String(rs[i].getString('title') || '')
        } catch (_) {}
        out.push({ id: String(rs[i].id || ''), title: t })
      }
    } catch (_) {}
    return out
  }
  // Nível do auth record (mesma lógica do access_guard).
  function nivelDo(auth) {
    if (!auth) return 1
    var nivel = 1
    var role = ''
    try {
      role = String(auth.getString('role') || '')
    } catch (_) {}
    var su = false
    try {
      if (auth.isSuperuser && auth.isSuperuser()) su = true
    } catch (_) {}
    if (role === 'admin' || su) return 3
    var ehCol = false
    try {
      ehCol = auth.getBool('columnist') === true
    } catch (_) {}
    if (ehCol) nivel = 2
    var t = ''
    try {
      t = String(auth.getString('plan_tier') || '').toLowerCase()
    } catch (_) {}
    var fim = ''
    try {
      fim = String(auth.getString('contract_end_date') || '').trim()
    } catch (_) {}
    var contratoOk = fim !== '' && fim.slice(0, 10) >= hojeSpDate()
    if (contratoOk) {
      if (t === 'ouro') nivel = 3
      else if (t === 'prata') nivel = 2
    }
    try {
      var subs = $app.findRecordsByFilter(
        'subscriptions',
        "user = '" + String(auth.id || '') + "' && status = 'active'",
        '-created',
        20,
        0,
      )
      for (var j = 0; j < subs.length; j++) {
        var pid = ''
        try {
          pid = String(subs[j].getString('plan') || '')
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
        if (nome.indexOf('ouro') !== -1) nivel = Math.max(nivel, 3)
        else if (nome.indexOf('prata') !== -1) nivel = Math.max(nivel, 2)
      }
    } catch (_) {}
    return nivel
  }

  var auth = null
  try {
    auth = e.auth
  } catch (_) {
    auth = null
  }
  var nivel = nivelDo(auth)

  var ativos = []
  try {
    ativos = getWithLoad('simulados_guard:ativos', 60 * 1000, loadAtivos)
  } catch (_) {
    ativos = loadAtivos()
  }

  var locked = {}
  var monthlyId = ativos.length > 0 ? ativos[0].id : ''
  for (var i = 0; i < ativos.length; i++) {
    locked[ativos[i].id] = !(nivel >= 2 || ativos[i].id === monthlyId)
  }

  return e.json(200, {
    monthly_id: monthlyId,
    monthly_title: monthlyId ? String(ativos[0].title || '') : '',
    level: nivel,
    is_locked: locked,
  })
})

// GET /backend/v1/simulados/{id}/questions — leitura das questões com a regra
// do mês. PÚBLICA (o do mês precisa funcionar sem login). O front passa a
// chamar esta rota em vez da coleção; o campo correct_option vem junto (como
// hoje, o front corrige localmente).
routerAdd('GET', '/backend/v1/simulados/{id}/questions', (e) => {
  // --- helpers (inline — MESMA lógica do access_guard) ---
  function hojeSpDate() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }
  function nivelDo(auth) {
    if (!auth) return 1
    var nivel = 1
    var role = ''
    try {
      role = String(auth.getString('role') || '')
    } catch (_) {}
    var su = false
    try {
      if (auth.isSuperuser && auth.isSuperuser()) su = true
    } catch (_) {}
    if (role === 'admin' || su) return 3
    var ehCol = false
    try {
      ehCol = auth.getBool('columnist') === true
    } catch (_) {}
    if (ehCol) nivel = 2
    var t = ''
    try {
      t = String(auth.getString('plan_tier') || '').toLowerCase()
    } catch (_) {}
    var fim = ''
    try {
      fim = String(auth.getString('contract_end_date') || '').trim()
    } catch (_) {}
    var contratoOk = fim !== '' && fim.slice(0, 10) >= hojeSpDate()
    if (contratoOk) {
      if (t === 'ouro') nivel = 3
      else if (t === 'prata') nivel = 2
    }
    try {
      var subs = $app.findRecordsByFilter(
        'subscriptions',
        "user = '" + String(auth.id || '') + "' && status = 'active'",
        '-created',
        20,
        0,
      )
      for (var j = 0; j < subs.length; j++) {
        var pid = ''
        try {
          pid = String(subs[j].getString('plan') || '')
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
        if (nome.indexOf('ouro') !== -1) nivel = Math.max(nivel, 3)
        else if (nome.indexOf('prata') !== -1) nivel = Math.max(nivel, 2)
      }
    } catch (_) {}
    return nivel
  }
  function getWithLoad(key, ttlMs, loadFn) {
    var st = null
    try {
      st = $app.store()
    } catch (_) {
      return loadFn()
    }
    var now = Date.now()
    try {
      var hit = st.get(key)
      if (hit && hit.exp && hit.exp > now) return hit.v
      if (hit) st.remove(key)
    } catch (_) {}
    var v = loadFn()
    try {
      st.set(key, { exp: now + ttlMs, v: v })
    } catch (_) {}
    return v
  }
  function monthlyIdOf() {
    return getWithLoad('simulados_guard:monthly', 60 * 1000, function () {
      try {
        var rs = $app.findRecordsByFilter('simulados', 'active = true', '-created', 1, 0)
        if (rs && rs.length > 0) return String(rs[0].id || '')
      } catch (_) {}
      return ''
    })
  }
  function questaoJson(q) {
    var opts = []
    try {
      var raw = q.get('options')
      if (Array.isArray(raw)) opts = raw
      else if (typeof raw === 'string' && raw.trim()) {
        var parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) opts = parsed
      }
    } catch (_) {
      opts = []
    }
    return {
      id: String(q.id || ''),
      simulado: String(q.get('simulado') || ''),
      question: String(q.get('question') || ''),
      options: opts,
      correct_option: String(q.get('correct_option') || ''),
      comment: String(q.get('comment') || ''),
      created: String(q.get('created') || ''),
      updated: String(q.get('updated') || ''),
    }
  }

  var auth = null
  try {
    auth = e.auth
  } catch (_) {
    auth = null
  }
  var sid = String(e.request.pathValue('id') || '').trim()
  if (!sid) return e.badRequestError('id do simulado é obrigatório')

  var admin = false
  try {
    if (auth && auth.isSuperuser && auth.isSuperuser()) admin = true
  } catch (_) {}
  if (!admin) {
    var nivel = nivelDo(auth)
    var ehDoMes = sid === monthlyIdOf()
    if (nivel < 2 && !ehDoMes) {
      return e.json(403, { error: 'Disponível no Plano Prata' })
    }
    // Simulado precisa existir e estar ativo.
    var sim = null
    try {
      sim = $app.findRecordById('simulados', sid)
    } catch (_) {
      return e.notFoundError('Simulado não encontrado')
    }
    var ativo = false
    try {
      ativo = sim.getBool('active')
    } catch (_) {}
    if (!ativo) return e.notFoundError('Simulado não encontrado')
  }

  try {
    var qs = $app.findRecordsByFilter('simulado_questions', 'simulado = {:s}', 'created', 500, 0, {
      s: sid,
    })
    var items = []
    for (var i = 0; i < qs.length; i++) items.push(questaoJson(qs[i]))
    return e.json(200, {
      items: items,
      totalItems: items.length,
      monthly: sid === monthlyIdOf(),
    })
  } catch (err) {
    console.error('[simulados/questions] erro: ' + (err && err.message ? err.message : err))
    return e.json(500, { error: 'Erro ao carregar as questões' })
  }
})

// BLOQUEIO DO ENVIO: coleção simulado_submissions tem createRule "" (pública).
// Nada muda para quem pode; Free/visitante em simulado que não é o do mês
// recebe 403 "Disponível no Plano Prata". O histórico do próprio usuário
// (list/view "user = @request.auth.id") não é tocado.
onRecordCreateRequest((e) => {
  // --- helpers (inline — MESMA lógica do access_guard) ---
  function hojeSpDate() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }
  function nivelDo(auth) {
    if (!auth) return 1
    var nivel = 1
    var role = ''
    try {
      role = String(auth.getString('role') || '')
    } catch (_) {}
    var su = false
    try {
      if (auth.isSuperuser && auth.isSuperuser()) su = true
    } catch (_) {}
    if (role === 'admin' || su) return 3
    var ehCol = false
    try {
      ehCol = auth.getBool('columnist') === true
    } catch (_) {}
    if (ehCol) nivel = 2
    var t = ''
    try {
      t = String(auth.getString('plan_tier') || '').toLowerCase()
    } catch (_) {}
    var fim = ''
    try {
      fim = String(auth.getString('contract_end_date') || '').trim()
    } catch (_) {}
    var contratoOk = fim !== '' && fim.slice(0, 10) >= hojeSpDate()
    if (contratoOk) {
      if (t === 'ouro') nivel = 3
      else if (t === 'prata') nivel = 2
    }
    try {
      var subs = $app.findRecordsByFilter(
        'subscriptions',
        "user = '" + String(auth.id || '') + "' && status = 'active'",
        '-created',
        20,
        0,
      )
      for (var j = 0; j < subs.length; j++) {
        var pid = ''
        try {
          pid = String(subs[j].getString('plan') || '')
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
        if (nome.indexOf('ouro') !== -1) nivel = Math.max(nivel, 3)
        else if (nome.indexOf('prata') !== -1) nivel = Math.max(nivel, 2)
      }
    } catch (_) {}
    return nivel
  }
  function getWithLoad(key, ttlMs, loadFn) {
    var st = null
    try {
      st = $app.store()
    } catch (_) {
      return loadFn()
    }
    var now = Date.now()
    try {
      var hit = st.get(key)
      if (hit && hit.exp && hit.exp > now) return hit.v
      if (hit) st.remove(key)
    } catch (_) {}
    var v = loadFn()
    try {
      st.set(key, { exp: now + ttlMs, v: v })
    } catch (_) {}
    return v
  }
  function monthlyIdOf() {
    return getWithLoad('simulados_guard:monthly', 60 * 1000, function () {
      try {
        var rs = $app.findRecordsByFilter('simulados', 'active = true', '-created', 1, 0)
        if (rs && rs.length > 0) return String(rs[0].id || '')
      } catch (_) {}
      return ''
    })
  }

  var rec = e.record
  if (!rec) return e.next()
  var col = ''
  try {
    col = rec.collection().name
  } catch (_) {
    return e.next()
  }
  if (col !== 'simulado_submissions') return e.next()

  var auth = null
  try {
    auth = e.requestInfo().auth
  } catch (_) {
    auth = null
  }

  // Superuser nunca é bloqueado.
  try {
    if (auth && auth.isSuperuser && auth.isSuperuser()) return e.next()
  } catch (_) {}

  var nivel = nivelDo(auth)
  if (nivel >= 2) return e.next()

  var sid = ''
  try {
    sid = String(rec.getString('simulado') || '')
  } catch (_) {}
  if (!sid) return e.next() // validação de campo cuida do resto

  if (sid === monthlyIdOf()) return e.next()

  return e.json(403, { error: 'Disponível no Plano Prata' })
}, 'simulado_submissions')

// Fecha a leitura direta das questões pela coleção: só admin/superuser lê
// via list/view; todo o público (Free, visitante, Prata) usa as rotas
// /backend/v1/simulados/{id}/questions e /backend/v1/simulados/status, que
// aplicam a regra do mês. Create/update/delete já eram só-admin e seguem.
migrate(
  (app) => {
    var col = app.findCollectionByNameOrId('simulado_questions')
    col.listRule = "@request.auth.role = 'admin'"
    col.viewRule = "@request.auth.role = 'admin'"
    app.save(col)
  },
  (app) => {
    var col = app.findCollectionByNameOrId('simulado_questions')
    col.listRule = ''
    col.viewRule = ''
    app.save(col)
  },
)
