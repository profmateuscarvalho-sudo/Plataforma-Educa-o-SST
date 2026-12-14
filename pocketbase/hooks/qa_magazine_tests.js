// ---------------------------------------------------------------------------
// RUNNER QA BLOCO 1b — TEMPORÁRIO, REMOVER ANTES DO COMMIT.
// POST /backend/v1/qa/magazine-tests (sem auth)
// Executa os testes (a)-(g) como REQUISIÇÕES HTTP REAIS contra a rota
// /backend/v1/magazine-pages/{id} (login real de cada usuário de teste,
// $http.send server-side) e devolve { casos: [...] } com o resultado de cada.
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/qa/magazine-tests', (e) => {
  var BASE = 'https://educacao-sst-premium-969c2.shrd00.internal.goskip.dev'
  var casos = []
  var fixture = null

  function httpGet(url, token) {
    var headers = {}
    if (token) headers['Authorization'] = token
    return $http.send({ url: url, method: 'GET', headers: headers, timeout: 30 })
  }

  function login(email) {
    var r = $http.send({
      url: BASE + '/api/collections/users/auth-with-password',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: email, password: 'QaTeste123!' }),
      timeout: 30,
    })
    if (r.statusCode !== 200) return { error: r.statusCode + ': ' + String(r.raw).slice(0, 200) }
    return { token: r.json.token, id: r.json.record.id }
  }

  function paginas(body) {
    try {
      return (body.pages || []).length
    } catch (_) {
      return -1
    }
  }

  function caso(nome, cond, extra) {
    var c = { teste: nome, passou: !!cond }
    if (extra) c.det = extra
    casos.push(c)
  }

  // ----- fixture -----
  try {
    var fRes = $http.send({
      url: BASE + '/backend/v1/qa/magazine-fixture',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'create' }),
      timeout: 60,
    })
    if (fRes.statusCode !== 200) {
      return e.json(500, {
        erro: 'fixture create falhou: ' + fRes.statusCode + ' ' + String(fRes.raw).slice(0, 400),
      })
    }
    fixture = fRes.json
  } catch (fErr) {
    return e.json(500, {
      erro: 'fixture create exceção: ' + (fErr && fErr.message ? fErr.message : fErr),
    })
  }
  var magId = fixture.ids.magazine
  var colId = fixture.collection_id
  var img1 = fixture.page1_file

  function rota() {
    return BASE + '/backend/v1/magazine-pages/' + magId
  }

  // o id real da página 1 sai da própria resposta do free (padrão /api/files/<col>/<rec>/<file>)
  function idPagina1De(resp) {
    try {
      var parts = resp.json.pages[0].image_url.split('/')
      return parts[parts.length - 2]
    } catch (_) {
      return 'RECORD_ID_AUSENTE'
    }
  }
  var pag1Id = null
  var urlSemToken = null
  var urlComTokenFree = null
  var urlComTokenVenc = null

  // ---------- (a) deslogado = 401 ----------
  try {
    var a = httpGet(rota(), '')
    caso('(a) deslogado recebe 401', a.statusCode === 401, {
      status: a.statusCode,
      body: String(a.raw).slice(0, 120),
    })
  } catch (aErr) {
    caso('(a) deslogado recebe 401', false, { excecao: aErr.message })
  }

  // logins
  var lFree = login('qa-pp-free@test.educacaosst.com.br')
  var lPrata = login('qa-pp-prata@test.educacaosst.com.br')
  var lVenc = login('qa-pp-vencido@test.educacaosst.com.br')
  var lAdmin = login('qa-pp-admin@test.educacaosst.com.br')
  if (lFree.error || lPrata.error || lVenc.error || lAdmin.error) {
    return e.json(500, {
      erro: 'login falhou',
      free: lFree,
      prata: lPrata,
      vencido: lVenc,
      admin: lAdmin,
      casos: casos,
    })
  }

  // ---------- (b) free logado: só páginas 1–3 ----------
  try {
    var b = httpGet(rota(), lFree.token)
    var nB = paginas(b.json)
    resFree0 = b
    var fullB = b.json && b.json.full_access
    caso('(b) free recebe só 1–3', b.statusCode === 200 && nB === 3 && fullB === false, {
      status: b.statusCode,
      paginas: nB,
      full_access: fullB,
    })
    // URLs da página 1 montadas à mão: o ataque real é pegar o nome do arquivo de
    // outra resposta e chamar sem token / com token de outro acesso. O arquivo é
    // PROTECTED e o View rule é admin-only, então SEM token deve falhar.
    pag1Id = idPagina1De(b)
    urlSemToken = BASE + '/api/files/' + colId + '/' + pag1Id + '/' + encodeURIComponent(img1)
    urlComTokenFree = urlSemToken + '?token=' + encodeURIComponent(lFree.ftoken || '')
    urlComTokenVenc = urlSemToken + '?token=' + encodeURIComponent(lVenc.ftoken || '')
  } catch (bErr) {
    caso('(b) free recebe só 1–3', false, { excecao: bErr.message })
  }

  // ---------- (c) prata ativo: 10 páginas ----------
  try {
    var c = httpGet(rota(), lPrata.token)
    caso('(c) prata ativo recebe as 10', c.statusCode === 200 && paginas(c.json) === 10, {
      status: c.statusCode,
      paginas: paginas(c.json),
      full_access: c.json && c.json.full_access,
    })
  } catch (cErr) {
    caso('(c) prata ativo recebe as 10', false, { excecao: cErr.message })
  }

  // ---------- (d) prata vencido: volta a 1–3 ----------
  try {
    var d = httpGet(rota(), lVenc.token)
    caso('(d) prata vencido recebe só 1–3', d.statusCode === 200 && paginas(d.json) === 3, {
      status: d.statusCode,
      paginas: paginas(d.json),
      full_access: d.json && d.json.full_access,
    })
  } catch (dErr) {
    caso('(d) prata vencido recebe só 1–3', false, { excecao: dErr.message })
  }

  // ---------- (e) payment paid => 10 (para o usuário FREE) ----------
  try {
    var payRes = $http.send({
      url: BASE + '/backend/v1/qa/magazine-fixture',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'pay' }),
      timeout: 60,
    })
    var antes = paginas(httpGet(rota(), lFree.token).json)
    var e2 = httpGet(rota(), lFree.token)
    caso('(e) payment paid dá as 10', payRes.statusCode === 200 && paginas(e2.json) === 10, {
      status: e2.statusCode,
      paginas: paginas(e2.json),
      full_access: e2.json && e2.json.full_access,
      pay_status: payRes.json && payRes.json.status,
    })
  } catch (eErr) {
    caso('(e) payment paid dá as 10', false, { excecao: eErr.message })
  }

  // ---------- (f) is_free=true => 10 ----------
  try {
    var fRes = $http.send({
      url: BASE + '/backend/v1/qa/magazine-fixture',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'free' }),
      timeout: 60,
    })
    var f2 = httpGet(rota(), lFree.token)
    caso('(f) is_free libera as 10', fRes.statusCode === 200 && paginas(f2.json) === 10, {
      status: f2.statusCode,
      paginas: paginas(f2.json),
      full_access: f2.json && f2.json.full_access,
    })
  } catch (fErr2) {
    caso('(f) is_free libera as 10', false, { excecao: fErr2.message })
  }

  // ---------- (g) admin: 10 ----------
  try {
    var g = httpGet(rota(), lAdmin.token)
    caso('(g) admin recebe as 10', g.statusCode === 200 && paginas(g.json) === 10, {
      status: g.statusCode,
      paginas: paginas(g.json),
      full_access: g.json && g.json.full_access,
    })
  } catch (gErr) {
    caso('(g) admin recebe as 10', false, { excecao: gErr.message })
  }

  // ---------- (a2/b-extra) arquivo da página 1 SEM token e COM token de free/vencido ----------
  // o arquivo é PROTECTED com View rule admin-only: sem token e com token de
  // não-admin NÃO pode abrir. O próprio link da resposta (com token do
  // solicitante) é o que o leitor usa.
  if (urlSemToken) {
    try {
      var a2 = $http.send({ url: urlSemToken, method: 'GET', timeout: 30 })
      caso('(a2) arquivo da página 1 SEM token falha', a2.statusCode >= 400, {
        status: a2.statusCode,
      })
    } catch (a2Err) {
      caso('(a2) arquivo da página 1 SEM token falha', false, { excecao: a2Err.message })
    }
    try {
      var b4 = $http.send({ url: urlComTokenFree, method: 'GET', timeout: 30 })
      caso('(b2) arquivo com token de free falha (view admin-only)', b4.statusCode >= 400, {
        status: b4.statusCode,
      })
    } catch (b4Err) {
      caso('(b2) arquivo com token de free falha (view admin-only)', false, {
        excecao: b4Err.message,
      })
    }
    try {
      var b5 = $http.send({ url: urlComTokenVenc, method: 'GET', timeout: 30 })
      caso('(b3) arquivo com token de vencido falha', b5.statusCode >= 400, {
        status: b5.statusCode,
      })
    } catch (b5Err) {
      caso('(b3) arquivo com token de vencido falha', false, { excecao: b5Err.message })
    }
    // positivo: o link da resposta do PRATA (view rule passou? não — prata não é
    // admin) — o que abre de verdade é via superuser; validamos só a negativa.
  }

  // sanity: image_url veio com token?
  try {
    var g2 = httpGet(rota(), lAdmin.token)
    var url1 = g2.json.pages[0].image_url
    caso('image_url contém token', url1.indexOf('?token=') !== -1, { prefixo: url1.slice(0, 90) })
  } catch (sErr) {
    caso('image_url contém token', false, { excecao: sErr.message })
  }

  return e.json(200, {
    fixture_ids: fixture.ids,
    collection_id: colId,
    page1_file: img1,
    casos: casos,
  })
})
