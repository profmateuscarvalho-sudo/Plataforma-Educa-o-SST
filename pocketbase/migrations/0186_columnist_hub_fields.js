// ---------------------------------------------------------------------------
// 0186 — HUB PARTE 2a (colunista): schema só do que falta no banco ao vivo.
// (A 0185 antiga foi descartada com a v0.0.479 — nada dela existe no banco;
//  este arquivo é novo e nunca foi aplicado.)
//
// - users.columnist (bool, default false) e users.column_name (text)
// - articles.columnist (relation → users, nullable), resumo (text),
//   columnist_observations (text) e status + em_revisao/ajustes/publicado
//   (valores existentes draft|submitted|approved|rejected preservados)
// - coleção columnist_terms (texto, versao, ativo) — leitura p/ autenticados,
//   escrita null (só superuser/admin do painel)
// - coleção columnist_acceptances (user, versao, data, ip) — usuário vê/cria
//   só os seus; admin tudo
// - semente idempotente do termo vigente (versao '1', ativo)
// JSVM: tudo dentro do callback migrate(app) — parâmetro app, NUNCA $app.
// Padrões de field copiados da 0164/0061 (construtores tipados) e acesso a
// select values por property (padrão 0149/0162, comprovado nesta plataforma).
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    function temCampo(col, nome) {
      try {
        col.fields.getByName(nome)
        return true
      } catch (_) {
        return false
      }
    }

    // ---------- (1) users: columnist + column_name ----------
    var u = app.findCollectionByNameOrId('users')
    var mudouU = false
    if (!temCampo(u, 'columnist')) {
      u.fields.add(new BoolField({ name: 'columnist' }))
      mudouU = true
    }
    if (!temCampo(u, 'column_name')) {
      u.fields.add(new TextField({ name: 'column_name', max: 200 }))
      mudouU = true
    }
    if (mudouU) app.save(u)

    // ---------- (2) articles: columnist, resumo, columnist_observations, status ----------
    var a = app.findCollectionByNameOrId('articles')
    var mudouA = false
    if (!temCampo(a, 'columnist')) {
      a.fields.add(
        new RelationField({
          name: 'columnist',
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      mudouA = true
    }
    if (!temCampo(a, 'resumo')) {
      a.fields.add(new TextField({ name: 'resumo', max: 2000 }))
      mudouA = true
    }
    if (!temCampo(a, 'columnist_observations')) {
      a.fields.add(new TextField({ name: 'columnist_observations', max: 4000 }))
      mudouA = true
    }
    // status: preserva os 4 valores existentes e ADICIONA os novos (padrão 0149/0162)
    var statusField = a.fields.getByName('status')
    var vals = statusField.values || []
    var novosStatus = ['em_revisao', 'ajustes', 'publicado']
    var addStatus = false
    for (var s = 0; s < novosStatus.length; s++) {
      if (vals.indexOf(novosStatus[s]) === -1) {
        vals.push(novosStatus[s])
        addStatus = true
      }
    }
    if (addStatus) {
      statusField.values = vals
      mudouA = true
    }
    if (mudouA) app.save(a)

    // ---------- (3) columnist_terms ----------
    // Leitura para qualquer autenticado; escrita null (só superuser no painel).
    var terms = new Collection({
      type: 'base',
      name: 'columnist_terms',
      listRule: '@request.auth.id != ""',
      viewRule: '@request.auth.id != ""',
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        new EditorField({ name: 'texto' }),
        new TextField({ name: 'versao', required: true, max: 50 }),
        new BoolField({ name: 'ativo' }),
      ],
    })
    app.save(terms)

    // ---------- (4) columnist_acceptances ----------
    // Usuário vê/cria só os seus (checando @request.auth); admin vê tudo.
    var accepts = new Collection({
      type: 'base',
      name: 'columnist_acceptances',
      listRule:
        '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
      viewRule:
        '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
      createRule:
        '@request.auth.id != "" && user = @request.auth.id && @request.body.user = @request.auth.id',
      updateRule: '@request.auth.id != "" && @request.auth.role = "admin"',
      deleteRule: '@request.auth.id != "" && @request.auth.role = "admin"',
      fields: [
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
        new TextField({ name: 'versao', required: true, max: 50 }),
        new DateField({ name: 'data' }),
        new TextField({ name: 'ip', max: 64 }),
      ],
    })
    app.save(accepts)

    // ---------- (5) semente do termo vigente (idempotente) ----------
    var existentes = app.findRecordsByFilter('columnist_terms', '', '', 1, 0)
    if (existentes.length === 0) {
      var termoRec = new Record(terms)
      termoRec.set(
        'texto',
        'TERMO DE AUTORIZAÇÃO DE PUBLICAÇÃO E LICENÇA DE USO — REVISTA EDUCAÇÃO SST\n\n' +
          'Eu, autor(a) do artigo submetido, declaro que sou o(a) titular legítimo(a) do conteúdo ' +
          'apresentado, de autoria original e própria, e que ele não infringe direitos de terceiros, ' +
          'incluídos direitos autorais, de imagem, de honra e de propriedade intelectual.\n\n' +
          'Autorizo, de forma gratuita, incondicional e por prazo indeterminado, a EDUCAÇÃO SST a ' +
          'publicar o artigo na Revista Educação SST, em suas edições impressas e/ou digitais, bem ' +
          'como a reproduzi-lo e divulgá-lo no site educacaosst.com.br e em quaisquer canais oficiais ' +
          'de comunicação da plataforma, em todos os formatos e meios existentes ou que venham a ' +
          'existir, incluindo distribuição digital e divulgação em redes sociais.\n\n' +
          'Essa autorização inclui o direito de uso do título do artigo, do texto, do resumo e das ' +
          'imagens por mim fornecidas, das quais declaro possuir os direitos necessários e as ' +
          'autorizações correspondentes de seus eventuais titulares, sempre com a devida identificação ' +
          'dos créditos de autoria (nome e qualificação profissional), que serão mantidos em toda ' +
          'publicação.\n\n' +
          'Declaro estar ciente de que a redação editorial da Revista Educação SST poderá realizar ' +
          'ajustes de gramática, estilo, formatação e adequação ao projeto gráfico da publicação, sem ' +
          'alteração do conteúdo técnico e do mérito da obra, mantido o crédito do(a) autor(a).\n\n' +
          'O artigo permanece de minha autoria e não implica exclusividade, podendo eu também ' +
          'publicá-lo em outros veículos, desde que citada a primeira publicação na Revista Educação SST.\n\n' +
          'Ao marcar "Aceito o termo" na plataforma, declaro que li e concordo integralmente com este ' +
          'termo de autorização de publicação e licença de uso.',
      )
      termoRec.set('versao', '1')
      termoRec.set('ativo', true)
      app.save(termoRec)
      console.log('[0186] semente do termo de colunista criada (versao 1, ativo)')
    }
  },
  (app) => {
    // rollback — só derruba o que esta migração criou; nada real é apagado além
    // dos campos/coleções/termo semeado aqui.
    try {
      app.delete(app.findCollectionByNameOrId('columnist_acceptances'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('columnist_terms'))
    } catch (_) {}
    try {
      var a2 = app.findCollectionByNameOrId('articles')
      try {
        a2.fields.removeByName('columnist_observations')
      } catch (_) {}
      try {
        a2.fields.removeByName('resumo')
      } catch (_) {}
      try {
        a2.fields.removeByName('columnist')
      } catch (_) {}
      try {
        var statusF = a2.fields.getByName('status')
        var vals2 = (statusF.values || []).slice()
        var remove = ['em_revisao', 'ajustes', 'publicado']
        var restam = []
        for (var i = 0; i < vals2.length; i++) {
          if (remove.indexOf(vals2[i]) === -1) restam.push(vals2[i])
        }
        statusF.values = restam
      } catch (_) {}
      app.save(a2)
    } catch (_) {}
    try {
      var u2 = app.findCollectionByNameOrId('users')
      try {
        u2.fields.removeByName('column_name')
      } catch (_) {}
      try {
        u2.fields.removeByName('columnist')
      } catch (_) {}
      app.save(u2)
    } catch (_) {}
  },
)
