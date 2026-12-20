// ---------------------------------------------------------------------------
// 0207 — LEMBRETE DE PIX PENDENTE POR E-MAIL.
//
// Em "payments" adiciona o campo pix_reminder_sent_at (date, vazio por
// padrão). O cron do hook pix_reminder.js marca a data/hora do envio do
// lembrete — vazio = ainda não enviado (1 e-mail por pagamento).
//
// Padrão da 0193/0206: cria o campo primeiro, salva. IDEMPOTENTE (pula se o
// campo já existir) e SEM índices (sem CREATE INDEX e sem col.addIndex —
// índice citando coluna que ainda não existe derruba a migração).
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let payments = null
    try {
      payments = app.findCollectionByNameOrId('payments')
    } catch (_) {
      payments = null
    }
    if (!payments) throw new Error('[0207] coleção payments não encontrada')

    if (!payments.fields.getByName('pix_reminder_sent_at')) {
      payments.fields.add(
        new DateField({
          name: 'pix_reminder_sent_at',
          required: false,
        }),
      )
      app.save(payments)
      console.log('[0207] campo pix_reminder_sent_at adicionado a payments')
    } else {
      console.log('[0207] pix_reminder_sent_at já existe em payments — nada a fazer')
    }
  },
  (app) => {
    // down: remove o campo
    try {
      const payments = app.findCollectionByNameOrId('payments')
      if (payments.fields.getByName('pix_reminder_sent_at')) {
        payments.fields.removeByName('pix_reminder_sent_at')
        app.save(payments)
      }
    } catch (_) {}
  },
)
