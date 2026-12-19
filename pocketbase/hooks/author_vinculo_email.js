// ---------------------------------------------------------------------------
// SUBMISSÃO DE ARTIGO PELO HUB — VÍNCULO DO AUTHOR POR E-MAIL (servidor).
//
// Contexto: pessoas que já se cadastraram como autoras no /submeter-artigo
// público antigo têm registro em "authors" com user VAZIO (a regra antiga de
// create aceitava criação sem user). Quando essa pessoa envia um artigo pelo
// Hub, o serviço frontend não consegue atualizar esse registro pela regra
// update (que cobre apenas registros com user = @request.auth.id) — e criar
// outro geraria duplicado.
//
// Esta rota resolve: dado o usuário AUTENTICADO, procura em authors um
// registro com e-mail igual ao dele e user vazio e PREENCHE o user com o id
// dele (atualização pelo servidor, $app.saveNoValidate). Não cria registro
// novo — se não encontrar, apenas informa (o frontend segue criando o author
// quando não existe nenhum).
//
//   POST /backend/v1/authors/vincular-email
//     → { linked: true, author_id }  quando vinculou
//     → { linked: false, reason: 'ja_vinculado' }  já tem author dele
//     → { linked: false, reason: 'nao_encontrado' }  nenhum com esse e-mail
//
// REGRAS rígidas do JSVM desta plataforma: sem imports, toda a lógica INLINE
// no callback (nada de declarações top-level referenciadas dentro dele).
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/authors/vincular-email',
  (e) => {
    if (!e.auth) return e.unauthorizedError('auth required')

    try {
      var userId = String(e.auth.id || '')
      var userEmail = String(e.auth.getString('email') || '')
        .trim()
        .toLowerCase()
      if (!userId || !userEmail) {
        return e.badRequestError('Usuário sem e-mail válido para o vínculo.')
      }

      // 1. Já existe author do próprio usuário? Nada a fazer (sem duplicar).
      try {
        var meus = $app.findRecordsByFilter('authors', 'user = "' + userId + '"', '', 1, 0)
        if (meus.length > 0) {
          return e.json(200, { linked: false, reason: 'ja_vinculado', author_id: meus[0].id })
        }
      } catch (_) {}

      // 2. Procura registro antigo: mesmo e-mail (case-insensitive) e user vazio.
      var alvo = null
      try {
        var candidatos = $app.findRecordsByFilter(
          'authors',
          "user = '' && email = '" + userEmail.replace(/'/g, "''") + "'",
          'created',
          1,
          0,
        )
        if (candidatos.length > 0) alvo = candidatos[0]
      } catch (errFiltro) {
        console.error(
          '[authors/vincular-email] erro no filtro de busca: ' +
            (errFiltro && errFiltro.message ? errFiltro.message : errFiltro),
        )
      }

      // 2b. Fallback sem o filtro de user (alguns bancos guardam null em vez
      //     de string vazia): pega o primeiro sem user preenchido.
      if (!alvo) {
        try {
          var todos = $app.findRecordsByFilter(
            'authors',
            "email = '" + userEmail.replace(/'/g, "''") + "'",
            'created',
            5,
            0,
          )
          for (var i = 0; i < todos.length; i++) {
            if (String(todos[i].getString('user') || '') === '') {
              alvo = todos[i]
              break
            }
          }
        } catch (_) {}
      }

      if (!alvo) {
        return e.json(200, { linked: false, reason: 'nao_encontrado' })
      }

      // 3. Vínculo pelo servidor (regra update não cobre registro sem user).
      alvo.set('user', userId)
      $app.saveNoValidate(alvo)
      $app
        .logger()
        .info(
          '[authors/vincular-email] author vinculado por e-mail',
          'authorId',
          alvo.id,
          'userId',
          userId,
        )

      return e.json(200, { linked: true, author_id: alvo.id })
    } catch (errGeral) {
      console.error(
        '[authors/vincular-email] erro inesperado: ' +
          (errGeral && errGeral.message ? errGeral.message : errGeral),
      )
      return e.json(500, { error: 'Erro ao vincular o cadastro de autor.' })
    }
  },
  $apis.requireAuth(),
)
