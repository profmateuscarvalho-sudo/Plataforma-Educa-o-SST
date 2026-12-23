// ---------------------------------------------------------------------------
// 0231 — CERTIFICADOS: admin lê a lista completa (aba Certificados no admin).
//
// A migração 0230 gravou em `certificates` a regra dono-lê (list/view com
// user = @request.auth.id). A nova aba do admin precisa listar TODOS os
// certificados emitidos (aluno, curso, código, data) — este passo libera o
// admin na leitura, mantendo o aluno limitado aos seus.
//
// Padrão 0216/0230: idempotente por truthiness, parâmetro `app` (não $app).
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var regra =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'

    var col = app.findCollectionByNameOrId('certificates')
    if (col.listRule !== regra || col.viewRule !== regra) {
      col.listRule = regra
      col.viewRule = regra
      app.save(col)
      console.log('[0231] certificates: admin agora lê a lista completa (dono mantém a sua)')
    }
  },
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('certificates')
      col.listRule = '@request.auth.id != "" && user = @request.auth.id'
      col.viewRule = '@request.auth.id != "" && user = @request.auth.id'
      app.save(col)
      console.log('[0231] down: regra dono-lê restaurada')
    } catch (_) {}
  },
)
