// Preço do Pix do Prata anual: R$ 149 (decisão do Mateus; antes R$ 144 pela
// regra dos 20%). Complementa a migração 0189 (campo pix_price), que não
// preenche valor nenhum — preenchimento é dado do admin.
//
// Idempotente: grava pix_price = 149 SOMENTE no plano "Prata" anual vigente
// (is_coming_soon = false) e apenas se o campo estiver vazio/0 — nunca
// sobrescreve um valor que o admin já tenha preenchido. Outros planos não são
// tocados.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('subscription_plans')
    if (!col.fields.getByName('pix_price')) {
      // 0189 ainda não rodou nesta cópia (replay em banco vazio): cria o campo.
      col.fields.add(new NumberField({ name: 'pix_price', onlyInt: false }))
      app.save(col)
    }

    let rec = null
    try {
      rec = app.findFirstRecordByFilter(
        'subscription_plans',
        'name = "Prata" && is_coming_soon = false',
      )
    } catch (_) {
      rec = null
    }
    if (!rec) {
      console.log('[0190] plano "Prata" vigente não encontrado — nada a preencher')
      return
    }

    const atual = Number(rec.get('pix_price')) || 0
    if (atual > 0) {
      console.log('[0190] Prata já tem pix_price = ' + atual + ' — preservado')
      return
    }

    rec.set('pix_price', 149)
    app.save(rec)
    console.log('[0190] pix_price = 149 gravado no plano "Prata" (anual)')
  },
  (app) => {
    // down: volta o Prata para a regra dos 20% (Pix calculado = 144)
    try {
      const rec = app.findFirstRecordByFilter(
        'subscription_plans',
        'name = "Prata" && is_coming_soon = false',
      )
      if (rec && Number(rec.get('pix_price')) === 149) {
        rec.set('pix_price', 0)
        app.save(rec)
      }
    } catch (_) {}
  },
)
