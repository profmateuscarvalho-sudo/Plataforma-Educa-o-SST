// ---------------------------------------------------------------------------
// 0218 — ASSISTENTE DO COLUNISTA (Passo 1A): coleção de vínculos e campo de
// autoria em column_articles.
//
//   (1) columnist_assistants (nova): columnist (relation → users),
//       assistant (relation → users), active (bool), added_by (relation →
//       users). Regras: admin tudo; list/view também quando o vínculo é do
//       próprio usuário (columnist OU assistant = @request.auth.id);
//       create/update/delete SÓ admin — colunista/assistente agem pelas rotas
//       do hook columnist_assistentes.js, não pelas regras da coleção.
//   (2) column_articles: campo submitted_by (relation → users, opcional).
//       Nada mais é tocado na coleção.
//
// Padrões obrigatórios (0216/0217): migração idempotente com checagem por
// truthiness (fields.getByName() retorna null, não lança), parâmetro `app`
// (NUNCA $app), Collection SEM .set('indexes') e SEM índices.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // ---------- (1) columnist_assistants (nova) ----------
    var col = null
    try {
      col = app.findCollectionByNameOrId('columnist_assistants')
    } catch (_) {
      col = null
    }
    if (!col) {
      // Criação com campos em objetos planos (padrão do guia 0001) e regras
      // null — as regras são gravadas DEPOIS, com a coleção já existente
      // (evita "unknown field" na validação de regra no mesmo save).
      col = new Collection({
        type: 'base',
        name: 'columnist_assistants',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'columnist',
            type: 'relation',
            required: true,
            collectionId: '_pb_users_auth_',
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'assistant',
            type: 'relation',
            required: true,
            collectionId: '_pb_users_auth_',
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'active', type: 'bool' },
          {
            name: 'added_by',
            type: 'relation',
            required: false,
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)
      console.log('[0218] coleção columnist_assistants criada')
    }
    // Regras garantidas mesmo se a coleção já existia (idempotente).
    var colR = app.findCollectionByNameOrId('columnist_assistants')
    colR.listRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || columnist = @request.auth.id || assistant = @request.auth.id)'
    colR.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || columnist = @request.auth.id || assistant = @request.auth.id)'
    colR.createRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    colR.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    colR.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(colR)

    // ---------- (2) column_articles: submitted_by ----------
    var art = app.findCollectionByNameOrId('column_articles')
    if (!art.fields.getByName('submitted_by')) {
      art.fields.add(
        new RelationField({
          name: 'submitted_by',
          collectionId: '_pb_users_auth_',
          required: false,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      app.save(art)
      console.log('[0218] campo submitted_by adicionado a column_articles')
    }
  },
  (app) => {
    // down: desfaz só o que ESTA migração criou. O campo submitted_by não é
    // removido (nunca apagar dados/campos de coleções pré-existentes).
    try {
      var c = app.findCollectionByNameOrId('columnist_assistants')
      app.delete(c)
      console.log('[0218] coleção columnist_assistants removida (down)')
    } catch (_) {}
  },
)
