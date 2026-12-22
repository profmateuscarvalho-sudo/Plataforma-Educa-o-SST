// ---------------------------------------------------------------------------
// 0221 — CORREÇÃO URGENTE: campo `ip` faltando em mentorship_interests.
//
// A migração 0220 criou a coleção SEM o campo ip, mas o hook
// mentorship_interesse.js (POST /backend/v1/mentorias/{id}/interesse) grava e
// FILTRA por ip para o anti-spam (máx 5 por IP por hora). Com o campo
// inexistente, o filtro caía no catch e virava no-op silencioso — o
// anti-spam não funcionava.
//
// Idempotente, checagem por truthiness (fields.getByName() retorna null —
// padrão 0216/0217/0220), parâmetro `app` (NUNCA $app), SEM índices.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var col = null
    try {
      col = app.findCollectionByNameOrId('mentorship_interests')
    } catch (_) {
      col = null
    }
    if (!col) {
      console.log('[0221] mentorship_interests não existe — nada a fazer')
      return
    }
    if (!col.fields.getByName('ip')) {
      col.fields.add(new TextField({ name: 'ip', max: 100 }))
      app.save(col)
      console.log('[0221] campo ip (text, opcional) adicionado a mentorship_interests')
    } else {
      console.log('[0221] campo ip já existe em mentorship_interests — no-op')
    }
  },
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('mentorship_interests')
      var f = col.fields.getByName('ip')
      if (f) {
        col.fields.removeByName('ip')
        app.save(col)
        console.log('[0221] campo ip removido de mentorship_interests')
      }
    } catch (_) {}
  },
)
