// PARTE 2A — Caderno Virtual: tags e pinned em student_notes.
// Idempotente: só adiciona cada campo se ele ainda não existir.
// Regras de acesso ficam intocadas (dono da nota).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('student_notes')

    if (!col.fields.getByName('tags')) {
      col.fields.add(
        new JSONField({
          name: 'tags',
          maxSize: 2000000,
        }),
      )
    }

    if (!col.fields.getByName('pinned')) {
      col.fields.add(
        new BoolField({
          name: 'pinned',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('student_notes')
    app.save(col)
  },
)
