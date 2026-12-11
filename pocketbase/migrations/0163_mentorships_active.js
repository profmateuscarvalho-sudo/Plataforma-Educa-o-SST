// ---------------------------------------------------------------------------
// 0163 — ADDITIVA: campo 'active' (bool) em mentorships.
// Usado pela tela única 'Mentores' do admin para o bloco "dados da sessão"
// (ativo/inativo). NADA é apagado: só adiciona o campo e marca os registros
// existentes como ativos (backfill), preservando todos os dados.
// JSVM: callback migrate(app) recebe (app) — $app NÃO existe aqui.
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var col = app.findCollectionByNameOrId('mentorships')

    var tem = false
    for (var i = 0; i < col.fields.length; i++) {
      if (String(col.fields[i].name) === 'active') tem = true
    }
    if (!tem) {
      col.fields.add(new BoolField({ name: 'active' }))
    }
    app.save(col)

    // Backfill: registros existentes continuam ativos (nenhum dado é apagado).
    var regs = app.findRecordsByFilter('mentorships', '', '-created', 0, 0)
    for (var j = 0; j < regs.length; j++) {
      var r = regs[j]
      if (r.get('active') !== true) {
        r.set('active', true)
        app.save(r)
      }
    }
  },
  (app) => {
    var col = app.findCollectionByNameOrId('mentorships')
    try {
      col.fields.removeByName('active')
    } catch (_) {}
    app.save(col)
  },
)
