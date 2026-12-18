/// <reference path="../pb_data/types.d.ts" />
// migrations/0191_users_hub_theme.js
// Adiciona users.hub_theme (texto, "verde"|"aurora"|"escuro") — IDEMPOTENTE:
// se o campo já existir, não recria e não falha. Sem índices necessários
// (campo de baixa cardinalidade, nunca consultado por lista).
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    const jaTem = users.fields.getByName('hub_theme')
    if (jaTem) {
      // Campo já existe (idempotência): apenas garante as regras de acesso.
    } else {
      users.fields.add(
        new TextField({
          name: 'hub_theme',
          max: 10,
        }),
      )
    }

    // Escrita do tema: SÓ o próprio usuário autenticado (nenhum outro usuário
    // e nenhum anônimo escrevem users). Leitura segue a regra existente.
    users.updateRule = 'id = @request.auth.id'
    users.update = null
    app.save(users)
  },
  (app) => {
    // Revert: remove o campo se existir (idempotente).
    const users = app.findCollectionByNameOrId('users')
    if (users.fields.getByName('hub_theme')) {
      users.fields.removeByName('hub_theme')
      app.save(users)
    }
  },
)
