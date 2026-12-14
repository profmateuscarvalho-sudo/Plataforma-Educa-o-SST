// ---------------------------------------------------------------------------
// FIXTURE QA BLOCO 1b — TEMPORÁRIO, REMOVER ANTES DO COMMIT.
//
// POST /backend/v1/qa/magazine-fixture (sem auth — bypass para QA):
//   body: { "op": "create" | "cleanup" }
// create: 1 edição de teste (is_free=false, preview_pages=3, 10 páginas com
//   imagens webp pequenas geradas em memória) + 4 usuários de teste
//   (free / prata futuro / prata vencido / admin) + 1 payment paid de teste.
//   Devolve { ids } para os testes.
// cleanup: apaga SOMENTE os registros criados por esta rota (os ids guardados
//   no próprio registro de revista de teste) — nada real é tocado.
//
// Regras JSVM: tudo inline, sem imports; só globais $app/$os/console.
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/qa/magazine-fixture', (e) => {
  var body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {}
  var op = String(body.op || 'create')
  var log = []

  // imagens webp mínimas (1x1) — bytes válidos, aceitos pelo campo file
  var WEBP_BYTES = [
    82, 73, 70, 70, 36, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32, 24, 0, 0, 0, 48, 0, 0, 0, 47, 0, 0,
    0, 16, 9, 8, 8, 0, 62, 1, 42, 11, 1, 1, 1, 1, 30, 0, 32, 0, 60, 1, 255, 255, 255, 255, 255, 255,
    255, 255, 255, 255, 254, 0, 0, 0,
  ]

  function toBytes(arr) {
    var u8 = new Uint8Array(arr.length)
    for (var i = 0; i < arr.length; i++) u8[i] = arr[i] & 0xff
    return u8
  }

  function makeFile(n) {
    var bytes = toBytes(WEBP_BYTES)
    try {
      // File constructor (goja/file filesystem factory do PocketBase)
      return new File([bytes], 'qa-pagina-' + n + '.webp', { type: 'image/webp' })
    } catch (err1) {
      try {
        return $filesystem.fileFromBytes(bytes, 'qa-pagina-' + n + '.webp')
      } catch (err2) {
        throw new Error('file factory falhou: ' + err1.message + ' / ' + err2.message)
      }
    }
  }

  function findUser(email) {
    try {
      return $app.findAuthRecordByEmail('users', email)
    } catch (_) {
      return null
    }
  }

  // ids de teste (persistidos na própria edição de teste p/ cleanup)
  function saveIds(magRec, ids) {
    magRec.set('embed_code', 'QA_FIXTURE:' + JSON.stringify(ids))
    $app.save(magRec)
  }
  function loadIds(magRec) {
    try {
      var raw = String(magRec.get('embed_code') || '')
      if (raw.indexOf('QA_FIXTURE:') === 0) return JSON.parse(raw.slice(11))
    } catch (_) {}
    return null
  }

  if (op === 'create') {
    // --- usuários de teste (upsert por e-mail) ---
    function ensureUser(email, name, role, tier, contractEnd) {
      var u = findUser(email)
      if (!u) {
        u = new Record($app.findCollectionByNameOrId('users'))
        u.set('email', email)
        u.set('password', 'QaTeste123!')
        u.set('passwordConfirm', 'QaTeste123!')
        u.set('verified', true)
        u.set('name', name)
      }
      u.set('role', role)
      u.set('plan_tier', tier)
      u.set('contract_end_date', contractEnd)
      $app.save(u)
      return u.id
    }

    var hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
    var futuro = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10)

    var uFree = ensureUser('qa-pp-free@test.educacaosst.com.br', 'QA Free', 'student', 'free', null)
    var uPrata = ensureUser(
      'qa-pp-prata@test.educacaosst.com.br',
      'QA Prata',
      'student',
      'prata',
      futuro,
    )
    var uVenc = ensureUser(
      'qa-pp-vencido@test.educacaosst.com.br',
      'QA Vencido',
      'student',
      'prata',
      hoje,
    )
    var uAdmin = ensureUser(
      'qa-pp-admin@test.educacaosst.com.br',
      'QA Admin',
      'admin',
      'free',
      null,
    )
    log.push('users ok')

    // --- edição de teste (upsert por título QA) ---
    var mag = null
    try {
      var existing = $app.findRecordsByFilter('magazines', "title = 'QA Edição Bloco 1b'", '', 1, 0)
      if (existing.length > 0) mag = existing[0]
    } catch (_) {}
    if (!mag) {
      mag = new Record($app.findCollectionByNameOrId('magazines'))
    }
    mag.set('title', 'QA Edição Bloco 1b')
    mag.set('reader_source', 'native')
    mag.set('is_free', false)
    mag.set('preview_pages', 3)
    mag.set('page_count', 10)
    mag.set('page_ratio', 0.72)
    mag.set('language', 'pt-BR')
    mag.set('pages_ready', true)
    $app.save(mag)
    log.push('magazine ok id=' + mag.id)

    // --- 10 páginas com imagens ---
    var pagesCol = $app.findCollectionByNameOrId('magazine_pages')
    var criadas = 0
    for (var n = 1; n <= 10; n++) {
      var pg = null
      try {
        var found = $app.findRecordsByFilter(
          'magazine_pages',
          "magazine = '" + mag.id + "' && page_number = " + n,
          '',
          1,
          0,
        )
        if (found.length > 0) pg = found[0]
      } catch (_) {}
      if (!pg) {
        pg = new Record(pagesCol)
        pg.set('magazine', mag.id)
        pg.set('page_number', n)
      }
      pg.set('width', 800)
      pg.set('height', 1111)
      try {
        pg.set('image', makeFile(n))
      } catch (fErr) {
        log.push('page ' + n + ' file factory FALHOU: ' + fErr.message)
        $app.save(pg)
        continue
      }
      $app.save(pg)
      criadas++
    }
    log.push('pages criadas=' + criadas)

    // --- payment de teste (paid, compra avulsa da edição) ---
    var pay = null
    try {
      var foundPay = $app.findRecordsByFilter(
        'payments',
        "product_type = 'magazine' && magazine_id = '" + mag.id + "' && user = '" + uFree + "'",
        '-created',
        1,
        0,
      )
      if (foundPay.length > 0) pay = foundPay[0]
    } catch (_) {}
    if (!pay) {
      pay = new Record($app.findCollectionByNameOrId('payments'))
      pay.set('user', uFree)
      pay.set('magazine_id', mag.id)
      pay.set('product_type', 'magazine')
    }
    // começa PENDING: o teste (e) vira 'paid' e aí o free passa a ver as 10
    pay.set('status', 'pending')
    pay.set('amount', 29.9)
    $app.save(pay)
    log.push('payment ok id=' + pay.id + ' (pending)')

    saveIds(mag, {
      magazine: mag.id,
      users: [uFree, uPrata, uVenc, uAdmin],
      payment: pay.id,
    })

    var colId = ''
    try {
      colId = $app.findCollectionByNameOrId('magazine_pages').id
    } catch (_) {}

    var firstPage = null
    try {
      firstPage = $app.findRecordsByFilter(
        'magazine_pages',
        "magazine = '" + mag.id + "' && page_number = 1",
        '',
        1,
        0,
      )[0]
    } catch (_) {}
    var imgName = ''
    try {
      imgName = String(firstPage.get('image') || '')
    } catch (_) {}

    return e.json(200, {
      ok: true,
      ids: {
        magazine: mag.id,
        users: { free: uFree, prata: uPrata, vencido: uVenc, admin: uAdmin },
        payment: pay.id,
      },
      collection_id: colId,
      page1_file: imgName,
      sample_file_token: tokenInfo,
      log: log,
    })
  }

  if (op === 'pay') {
    // TESTE (e): payment da edição (user=free) vira 'paid' — sem iPag.
    var out = { ok: false }
    try {
      var magsP = $app.findRecordsByFilter('magazines', "title = 'QA Edição Bloco 1b'", '', 1, 0)
      if (magsP.length === 0) throw new Error('edição QA não encontrada')
      var idsP = loadIds(magsP[0]) || {}
      if (!idsP.payment) throw new Error('payment de teste não encontrado')
      var payP = $app.findRecordById('payments', idsP.payment)
      payP.set('status', 'paid')
      $app.save(payP)
      out = { ok: true, payment: idsP.payment, status: 'paid' }
    } catch (pErr) {
      console.error('[qa-fixture] pay erro: ' + (pErr && pErr.message ? pErr.message : pErr))
      return e.json(500, { ok: false, error: pErr.message })
    }
    return e.json(200, out)
  }

  if (op === 'free') {
    // TESTE (f): is_free=true na edição de teste.
    var outF = { ok: false }
    try {
      var magsF = $app.findRecordsByFilter('magazines', "title = 'QA Edição Bloco 1b'", '', 1, 0)
      if (magsF.length === 0) throw new Error('edição QA não encontrada')
      var magF = magsF[0]
      magF.set('is_free', true)
      $app.save(magF)
      outF = { ok: true, is_free: true }
    } catch (fErr) {
      console.error('[qa-fixture] free erro: ' + (fErr && fErr.message ? fErr.message : fErr))
      return e.json(500, { ok: false, error: fErr.message })
    }
    return e.json(200, outF)
  }

  if (op === 'cleanup') {
    var apagados = []
    try {
      var mags = $app.findRecordsByFilter('magazines', "title = 'QA Edição Bloco 1b'", '', 1, 0)
      if (mags.length > 0) {
        var ids = loadIds(mags[0]) || {}
        // páginas da edição (o campo image apaga o arquivo junto)
        try {
          var pgs = $app.findRecordsByFilter(
            'magazine_pages',
            "magazine = '" + mags[0].id + "'",
            '',
            0,
            0,
          )
          for (var p = 0; p < pgs.length; p++) $app.delete(pgs[p])
        } catch (_) {}
        apagados.push('pages')
        // payment
        try {
          if (ids.payment) $app.delete($app.findRecordById('payments', ids.payment))
          apagados.push('payment')
        } catch (_) {}
        // usuários
        try {
          if (ids.users && ids.users.length) {
            for (var k = 0; k < ids.users.length; k++) {
              try {
                $app.delete($app.findRecordById('users', ids.users[k]))
                apagados.push('user ' + ids.users[k])
              } catch (_) {}
            }
          }
        } catch (_) {}
        // edição
        $app.delete(mags[0])
        apagados.push('magazine')
      } else {
        apagados.push('nada a apagar (nenhuma edição QA encontrada)')
      }
    } catch (cErr) {
      console.error('[qa-fixture] cleanup erro: ' + (cErr && cErr.message ? cErr.message : cErr))
      return e.json(500, { ok: false, error: cErr.message, apagados: apagados })
    }
    return e.json(200, { ok: true, apagados: apagados })
  }

  return e.json(400, { error: 'op inválida (create|cleanup)' })
})
