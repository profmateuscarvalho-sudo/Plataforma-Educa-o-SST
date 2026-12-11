// ---------------------------------------------------------------------------
// 0162 — MENTORIA MEET rodada 2b: área do mentor + painel admin.
// - mentorship_bookings.status ganha 'nao_compareceu' (ação do mentor após a
//   sessão, ao lado de 'concluido').
// - mentorship_bookings.mentor_notes: anotação PRIVADA do mentor (texto),
//   visível só para o mentor da sessão e admin — a rota do mentorado nunca
//   devolve o campo e a API rule da coleção restringe list/view ao dono.
// Idempotente (padrão da 0160): campos só adicionados se não existirem.
// JSVM: callback migrate(app) recebe (app) — $app NÃO existe aqui; getByName
// não lança exceção para campo inexistente nesta plataforma.
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var col = app.findCollectionByNameOrId('mentorship_bookings')

    var existentes = {}
    try {
      for (var i = 0; i < col.fields.length; i++) {
        existentes[String(col.fields[i].name)] = true
      }
    } catch (_) {
      existentes = {}
    }

    // 1) 'nao_compareceu' no select status.
    if (!existentes['status']) {
      throw new Error('mentorship_bookings.status não encontrado')
    }
    try {
      var fStatus = col.fields.getByName('status')
      if (fStatus.values && fStatus.values.indexOf('nao_compareceu') === -1) {
        fStatus.values.push('nao_compareceu')
      }
    } catch (stErr) {
      console.error('[0162] falha ao atualizar select status: ' + stErr.message)
      throw stErr
    }

    // 2) mentor_notes (texto privado do mentor).
    if (!existentes['mentor_notes']) {
      try {
        col.fields.add(new TextField({ name: 'mentor_notes', max: 5000 }))
      } catch (addErr) {
        console.error('[0162] falha ao adicionar mentor_notes: ' + addErr.message)
        throw addErr
      }
    }

    app.save(col)
  },
  (app) => {
    var col = app.findCollectionByNameOrId('mentorship_bookings')
    try {
      var fStatus = col.fields.getByName('status')
      var filtrados = []
      for (var i = 0; i < (fStatus.values || []).length; i++) {
        if (fStatus.values[i] !== 'nao_compareceu') filtrados.push(fStatus.values[i])
      }
      fStatus.values = filtrados
    } catch (_) {}
    try {
      col.fields.removeByName('mentor_notes')
    } catch (_) {}
    app.save(col)
  },
)
