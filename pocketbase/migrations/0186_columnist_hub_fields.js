// ---------------------------------------------------------------------------
// 0186 — HUB PARTE 2, BLOCO A (complemento da 0185): colunista
// - articles: summary (text), columnist_notes (text), published_edition
//   (relation → magazines)
// - app_settings: sementes columnist_term_text e columnist_term_version ('1')
// - email_logs.email_type: novos tipos usados pelos hooks de colunista
//   (columnist_termo_enviado, columnist_artigo_enviado)
// JSVM: tudo dentro do callback migrate(app) — usar o parâmetro app, NÃO $app.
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

    // --- articles: summary, columnist_notes, published_edition ---
    var a = app.findCollectionByNameOrId('articles')
    var mudou = false
    if (!temCampo(a, 'summary')) {
      a.fields.add(new Field({ type: 'text', name: 'summary', max: 300 }))
      mudou = true
    }
    if (!temCampo(a, 'columnist_notes')) {
      a.fields.add(new Field({ type: 'text', name: 'columnist_notes', max: 2000 }))
      mudou = true
    }
    if (!temCampo(a, 'published_edition')) {
      a.fields.add(
        new Field({
          type: 'relation',
          name: 'published_edition',
          collectionId: app.findCollectionByNameOrId('magazines').id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      mudou = true
    }
    if (mudou) app.save(a)

    // --- email_logs: novos tipos de e-mail do fluxo de colunista ---
    var el = app.findCollectionByNameOrId('email_logs')
    var campo = el.fields.getByName('email_type')
    var valores = campo.get('values') || []
    var novos = ['columnist_termo_enviado', 'columnist_artigo_enviado']
    var adicionou = false
    for (var i = 0; i < novos.length; i++) {
      if (valores.indexOf(novos[i]) === -1) {
        valores.push(novos[i])
        adicionou = true
      }
    }
    if (adicionou) {
      campo.set('values', valores)
      app.save(el)
    }

    // --- app_settings: sementes do termo (idempotente) ---
    var sementes = [
      {
        key: 'columnist_term_version',
        value: '1',
      },
      {
        key: 'columnist_term_text',
        value:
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
      },
    ]
    var settingsCol = app.findCollectionByNameOrId('app_settings')
    for (var s = 0; s < sementes.length; s++) {
      var seed = sementes[s]
      var achados = app.findRecordsByFilter('app_settings', "key = '" + seed.key + "'", '', 1, 0)
      if (achados.length === 0) {
        var rec = new Record(settingsCol)
        rec.set('key', seed.key)
        rec.set('value', seed.value)
        app.save(rec)
      }
    }
  },
  (app) => {
    // Reverter: remover os campos de articles criados aqui e os registros de
    // semente (as opções novas do select email_type permanecem — inofensivas).
    try {
      var a2 = app.findCollectionByNameOrId('articles')
      try {
        a2.fields.removeByName('published_edition')
      } catch (_) {}
      try {
        a2.fields.removeByName('columnist_notes')
      } catch (_) {}
      try {
        a2.fields.removeByName('summary')
      } catch (_) {}
      app.save(a2)
    } catch (_) {}
    try {
      var chaves = [
        'columnist_term_text',
        'columnist_term_version',
        'columnist_term_accept:detalhe',
      ]
      for (var c = 0; c < chaves.length; c++) {
        var registros = app.findRecordsByFilter(
          'app_settings',
          "key = '" + chaves[c] + "'",
          '',
          200,
          0,
        )
        for (var r = 0; r < registros.length; r++) app.delete(registros[r])
      }
    } catch (_) {}
  },
)
