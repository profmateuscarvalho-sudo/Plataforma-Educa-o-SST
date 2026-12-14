// ---------------------------------------------------------------------------
// BLOCO 1b — PÁGINAS NATIVAS DA REVISTA: GET /backend/v1/magazine-pages/:magazineId
//
// Requer login (middleware $apis.requireAuth; deslogado = 401 antes do handler).
// Lógica de acesso INLINE no callback (limitação da JSVM: declarações top-level
// de outros arquivos são invisíveis dentro de callbacks), MESMA regra do
// magazine_read_link (v0.0.350):
//   - admin/superuser
//   - magazine.is_free = true (amostra gratuita)
//   - tier efetivo prata/ouro ATIVO (plan_tier + contract_end_date >= hoje SP;
//     vazio conta como válido; fallback: assinatura 'active' plano Prata/Ouro)
//   - pagamento 'paid' com product_type='magazine' e aquele magazine_id
//
// Resposta 200:
//   { magazine: {id,title,page_count,page_ratio,toc,preview_pages},
//     full_access, pages: [{page_number,width,height,links,image_url}] }
//   full_access = todas as páginas; senão só page_number <= preview_pages.
// image_url = /api/files/<collectionId>/<recId>/<file>?token=<fileToken> —
//   token de curta duração emitido server-side via e.auth.newFileToken()
//   (mesma emissão do POST /api/files/token: e.Auth.NewFileToken).
//
// IMPORTANTE: sem imports de módulos externos (só globais $app/$secrets/
// console) — um import faz o deploy falhar com ERR_PNPM_INVALID_DEPENDENCY_NAME.
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/magazine-pages/{magazineId}',
  (e) => {
    var magazineId = String(e.request.pathValue('magazineId') || '').trim()

    if (!magazineId) {
      return e.json(400, { error: 'Parâmetro magazineId é obrigatório' })
    }

    var user = null
    try {
      user = e.auth
    } catch (_) {}

    var uid = ''
    try {
      uid = String(user ? user.id : '')
    } catch (_) {}
    if (!uid) return e.unauthorizedError('Login necessário')

    var mag = null
    try {
      mag = $app.findRecordById('magazines', magazineId)
    } catch (_) {
      return e.json(404, { error: 'Revista não encontrada' })
    }

    var isFree = false
    try {
      isFree = mag.getBool('is_free')
    } catch (_) {}

    var isAdmin = false
    try {
      isAdmin = String(user.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (user && user.isSuperuser && user.isSuperuser()) isAdmin = true
    } catch (_) {}

    // ---- tier efetivo (MESMA regra do magazine_read_link) ----
    var nivel = 1
    if (uid) {
      try {
        var t = String(user.getString('plan_tier') || '').toLowerCase()
        var fim = String(user.getString('contract_end_date') || '').trim()
        var hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
        var contratoOk = !fim || fim.slice(0, 10) >= hoje
        if (contratoOk) {
          if (t === 'ouro') nivel = 3
          else if (t === 'prata') nivel = 2
        }
      } catch (_) {}
      if (nivel < 2) {
        try {
          var subs = $app.findRecordsByFilter(
            'subscriptions',
            "user = '" + uid + "' && status = 'active'",
            '-created',
            20,
            0,
          )
          for (var i = 0; i < subs.length; i++) {
            var pid = ''
            try {
              pid = subs[i].getString('plan')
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
      }
    }

    var fullAccess = isAdmin || isFree || nivel >= 2

    // ---- compra avulsa: pagamento 'paid' desta edição ----
    if (!fullAccess) {
      try {
        var paid = $app.findRecordsByFilter(
          'payments',
          "user = '" +
            uid +
            "' && status = 'paid' && product_type = 'magazine' && magazine_id = '" +
            magazineId +
            "'",
          '-created',
          1,
          0,
        )
        if (paid.length > 0) fullAccess = true
      } catch (_) {}
    }

    var previewPages = 3
    try {
      var pp = mag.getInt('preview_pages')
      if (pp > 0) previewPages = pp
    } catch (_) {}

    var pageCount = 0
    try {
      pageCount = mag.getInt('page_count')
    } catch (_) {}

    var pageRatio = 0
    try {
      pageRatio = mag.getFloat('page_ratio')
    } catch (_) {}

    var toc = null
    try {
      toc = mag.get('toc')
    } catch (_) {}

    // ---- páginas (listRule é admin-only; aqui lemos server-side, com acesso
    //      já resolvido acima — as URLs de imagem carregam o file token) ----
    var pages = []
    try {
      var recs = $app.findRecordsByFilter(
        'magazine_pages',
        "magazine = '" + magazineId + "'",
        'page_number',
        0,
        0,
      )
      var fileToken = ''
      try {
        fileToken = user.newFileToken()
      } catch (tkErr) {
        console.error(
          '[magazine-pages] falha ao emitir file token: ' +
            (tkErr && tkErr.message ? tkErr.message : tkErr),
        )
        return e.json(500, { error: 'Falha ao emitir token de arquivo' })
      }

      var base =
        $os.getenv('VITE_POCKETBASE_URL') ||
        'https://educacao-sst-premium-969c2.shrd00.internal.goskip.dev'
      if (base.charAt(base.length - 1) === '/') base = base.slice(0, -1)

      var collectionId = ''
      try {
        collectionId = $app.findCollectionByNameOrId('magazine_pages').id
      } catch (_) {}

      for (var j = 0; j < recs.length; j++) {
        var rec = recs[j]
        var num = 0
        try {
          num = rec.getInt('page_number')
        } catch (_) {}
        if (!fullAccess && num > previewPages) continue

        var imgUrl = ''
        try {
          var img = String(rec.get('image') || '')
          if (img) {
            imgUrl =
              base +
              '/api/files/' +
              collectionId +
              '/' +
              rec.id +
              '/' +
              encodeURIComponent(img) +
              '?token=' +
              encodeURIComponent(fileToken)
          }
        } catch (_) {}

        var links = null
        try {
          links = rec.get('links')
        } catch (_) {}

        pages.push({
          page_number: num,
          width: rec.getInt('width'),
          height: rec.getInt('height'),
          links: links,
          image_url: imgUrl,
        })
      }
    } catch (qErr) {
      console.error(
        '[magazine-pages] falha ao listar páginas: ' + (qErr && qErr.message ? qErr.message : qErr),
      )
      return e.json(500, { error: 'Falha ao carregar páginas da revista' })
    }

    return e.json(200, {
      magazine: {
        id: mag.id,
        title: mag.getString('title'),
        page_count: pageCount,
        page_ratio: pageRatio,
        toc: toc,
        preview_pages: previewPages,
      },
      full_access: fullAccess,
      pages: pages,
    })
  },
  $apis.requireAuth(),
)
