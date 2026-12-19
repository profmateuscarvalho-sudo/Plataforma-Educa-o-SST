// ---------------------------------------------------------------------------
// 0199 — SUBMISSÃO DE ARTIGO PELO HUB, PASSO 1 (SÓ BACKEND).
//
// Reaproveita as coleções existentes "articles" e "authors" (fluxo antigo do
// /submeter-artigo e /admin/revistas/artigos) e adiciona:
//   articles: submitted_by (relation users), theme (select com 10 temas),
//             theme_other (text), summary (text, até 500), photo_captions
//             (json — legenda e crédito por foto), accepted_terms_at (date)
//   authors:  user (relation users), role_title (text), city (text),
//             social (text)
//
// Regras de acesso (fechando o createRule aberto de hoje):
//   articles/authors:
//     - list/view: o próprio usuário vê os seus (submitted_by/user), admin vê tudo
//     - create: qualquer usuário logado (qualquer plano, inclusive Free),
//       com submitted_by/user = @request.auth.id
//     - update/delete: admin (mantém o uso atual do /admin/revistas/artigos)
//
// Idempotente: se o campo já existir, apenas completa o que faltar.
// NENHUM índice criado (sem CREATE INDEX e sem indexes), padrão da 0193.
// Em migrações o callback recebe (app) — $app NÃO existe aqui.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // --- articles -----------------------------------------------------------
    const art = app.findCollectionByNameOrId('articles')
    let mudouArt = false

    if (!art.fields.getByName('submitted_by')) {
      art.fields.add(
        new RelationField({
          name: 'submitted_by',
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      mudouArt = true
    }

    if (!art.fields.getByName('theme')) {
      art.fields.add(
        new SelectField({
          name: 'theme',
          maxSelect: 1,
          values: [
            'NRs e legislação',
            'Gestão de SST',
            'HOP e Fatores Humanos',
            'Cultura de segurança',
            'Ergonomia',
            'Saúde ocupacional',
            'Riscos psicossociais',
            'Higiene ocupacional',
            'Educação e treinamento em SST',
            'Outro',
          ],
        }),
      )
      mudouArt = true
    }

    if (!art.fields.getByName('theme_other')) {
      art.fields.add(new TextField({ name: 'theme_other', max: 200 }))
      mudouArt = true
    }

    if (!art.fields.getByName('summary')) {
      art.fields.add(new TextField({ name: 'summary', max: 500 }))
      mudouArt = true
    } else {
      // completa o que faltar: garantir o limite de 500 caracteres
      const f = art.fields.getByName('summary')
      if (f.max !== 500) {
        f.max = 500
        mudouArt = true
      }
    }

    if (!art.fields.getByName('photo_captions')) {
      art.fields.add(new JSONField({ name: 'photo_captions', maxSize: 2000000 }))
      mudouArt = true
    }

    if (!art.fields.getByName('accepted_terms_at')) {
      art.fields.add(new DateField({ name: 'accepted_terms_at' }))
      mudouArt = true
    }

    if (mudouArt) {
      app.save(art)
      console.log('[0199] campos novos adicionados a articles')
    }

    // --- authors ------------------------------------------------------------
    const aut = app.findCollectionByNameOrId('authors')
    let mudouAut = false

    if (!aut.fields.getByName('user')) {
      aut.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      mudouAut = true
    }

    if (!aut.fields.getByName('role_title')) {
      aut.fields.add(new TextField({ name: 'role_title', max: 200 }))
      mudouAut = true
    }

    if (!aut.fields.getByName('city')) {
      aut.fields.add(new TextField({ name: 'city', max: 120 }))
      mudouAut = true
    }

    if (!aut.fields.getByName('social')) {
      aut.fields.add(new TextField({ name: 'social', max: 300 }))
      mudouAut = true
    }

    if (mudouAut) {
      app.save(aut)
      console.log('[0199] campos novos adicionados a authors')
    }

    // --- regras de acesso (depois de TODOS os campos estarem salvos) --------
    const artP = app.findCollectionByNameOrId('articles')
    artP.listRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || submitted_by = @request.auth.id || author.user = @request.auth.id)'
    artP.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || submitted_by = @request.auth.id || author.user = @request.auth.id)'
    artP.createRule =
      '@request.auth.id != "" && (@request.body.submitted_by = @request.auth.id || (@request.body.submitted_by:isset = false && @request.body.author.user = @request.auth.id))'
    artP.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    artP.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(artP)
    console.log('[0199] regras de acesso de articles salvas')

    const autP = app.findCollectionByNameOrId('authors')
    autP.listRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    autP.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    autP.createRule =
      '@request.auth.id != "" && (@request.body.user = @request.auth.id || @request.body.user:isset = false)'
    autP.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    autP.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(autP)
    console.log('[0199] regras de acesso de authors salvas')
  },
  (app) => {
    // down: volta ao estado anterior — remove os campos novos e as regras
    // abertas de create (como estavam antes da 0199)
    try {
      const art = app.findCollectionByNameOrId('articles')
      const names = ['submitted_by', 'theme', 'theme_other', 'photo_captions', 'accepted_terms_at']
      for (const n of names) {
        const f = art.fields.getByName(n)
        if (f) art.fields.removeByName(n)
      }
      art.listRule = '@request.auth.role = "admin"'
      art.viewRule = '@request.auth.role = "admin"'
      art.createRule = ''
      art.updateRule = '@request.auth.role = "admin"'
      art.deleteRule = '@request.auth.role = "admin"'
      app.save(art)
    } catch (_) {}
    try {
      const aut = app.findCollectionByNameOrId('authors')
      const names = ['user', 'role_title', 'city', 'social']
      for (const n of names) {
        const f = aut.fields.getByName(n)
        if (f) aut.fields.removeByName(n)
      }
      aut.listRule = '@request.auth.role = "admin"'
      aut.viewRule = '@request.auth.role = "admin"'
      aut.createRule = ''
      aut.updateRule = '@request.auth.role = "admin"'
      aut.deleteRule = '@request.auth.role = "admin"'
      app.save(aut)
    } catch (_) {}
  },
)
