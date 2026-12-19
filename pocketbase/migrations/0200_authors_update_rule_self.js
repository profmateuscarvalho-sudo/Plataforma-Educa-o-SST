// ---------------------------------------------------------------------------
// 0200 — SUBMISSÃO DE ARTIGO PELO HUB: VÍNCULO DO AUTHOR POR E-MAIL.
//
// (1) Coleção "authors": updateRule passa a permitir que o PRÓPRIO usuário
//     atualize o registro em que user = @request.auth.id (antes era
//     admin-only). As demais regras e todos os campos ficam como estão.
//     Idempotente: só grava se a regra estiver diferente.
//     NENHUM índice criado (padrão da 0193).
// (2) O vínculo por e-mail de registro antigo (user vazio) é feito pelo
//     serviço frontend (src/services/submeter-artigo.ts) via pb_hook
//     pocketbase/hooks/author_vinculo_email.js — a migração não toca em dados.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    const aut = app.findCollectionByNameOrId('authors')

    const regraDesejada =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'

    if (aut.updateRule !== regraDesejada) {
      aut.updateRule = regraDesejada
      app.save(aut)
      console.log('[0200] updateRule de authors atualizada (próprio usuário + admin)')
    }
  },
  (app) => {
    try {
      const aut = app.findCollectionByNameOrId('authors')
      aut.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
      app.save(aut)
    } catch (_) {}
  },
)
