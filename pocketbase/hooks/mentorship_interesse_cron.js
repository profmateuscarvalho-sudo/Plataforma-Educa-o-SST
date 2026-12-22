// ---------------------------------------------------------------------------
// MENTORIAS — CRON DE INTERESSES AVISADOS (a cada 30 min).
//
// Quando um NOVO mentorship_slots status='livre' com start_at FUTURO aparece
// para uma mentoria que tem interessados ainda não avisados (notified_at
// vazio), o cron envia UM e-mail a cada interessado:
//   assunto: "Abriram novas datas para a mentoria com {mentor}"
//   texto começa: "Seja bem-vindo à Educação SST!"
//   botão "Ver datas e agendar" → https://www.educacaosst.com.br/mentorias
// Grava notified_at no interesse (idempotente — rodada de 30 min seguinte
// não reenvia). Log em email_logs com email_type = "mentorship_interest".
//
// REGRAS JSVM: toda a lógica INLINE no callback (helpers top-level de outros
// arquivos não são visíveis); sem imports; sem newQuery COUNT/SUM — contagem
// com findRecordsByFilter + loop manual. Logs via console.log/console.error.
// ---------------------------------------------------------------------------

cronAdd('mentoria_interesse_novas_datas', '*/30 * * * *', function () {
  var agoraIso = new Date().toISOString()

  // ---------- Helpers inline (cópia do padrão mentorship_email_lib.js) ----------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }
  function brevoEnviar(to, toName, subject, html) {
    var key = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
    if (!key) return { ok: false, erro: 'BREVO_API_KEY ausente' }
    try {
      var res = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: {
          'api-key': key,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
          to: [{ email: to, name: toName || to }],
          subject: subject,
          htmlContent: html,
        }),
        timeout: 20,
      })
      if (res.statusCode >= 200 && res.statusCode < 300) return { ok: true }
      return { ok: false, erro: 'Brevo HTTP ' + res.statusCode }
    } catch (errB) {
      return { ok: false, erro: errB && errB.message ? errB.message : 'erro no envio' }
    }
  }
  function logar(tipo, to, toName, ok, userRel, erro) {
    try {
      var col = $app.findCollectionByNameOrId('email_logs')
      var rec = new Record(col)
      rec.set('recipient_email', String(to || ''))
      rec.set('recipient_name', String(toName || ''))
      rec.set('email_type', tipo)
      rec.set('sent', !!ok)
      if (ok) rec.set('sent_at', new Date().toISOString())
      rec.set('error_message', ok ? '' : String(erro || 'erro desconhecido'))
      if (userRel) rec.set('user', userRel)
      $app.save(rec)
    } catch (lgErr) {
      console.error('[mentoria-interesse] falha ao gravar email_logs: ' + lgErr.message)
    }
  }

  // ---------- 1) Slots LIVRES FUTUROS ----------
  var slotsLivres = []
  try {
    slotsLivres = $app.findRecordsByFilter(
      'mentorship_slots',
      "status = 'livre' && start_at > '" + agoraIso + "'",
      'start_at',
      1000,
      0,
    )
  } catch (errS) {
    console.error('[mentoria-interesse] falha ao buscar slots livres: ' + errS.message)
    return
  }

  // mentorship → datas futuras livres (string "dd/mm hh:mm", fuso SP UTC-3)
  var datasPorMentoria = {}
  var mentoriasComSlot = []
  for (var i = 0; i < slotsLivres.length; i++) {
    var msId = String(slotsLivres[i].getString('mentorship') || '').trim()
    if (!msId) continue
    var startMs = Date.parse(String(slotsLivres[i].get('start_at') || ''))
    if (isNaN(startMs)) continue
    var sp = new Date(startMs + 3 * 3600 * 1000)
    var dd = String(sp.getUTCDate()).padStart(2, '0')
    var mm = String(sp.getUTCMonth() + 1).padStart(2, '0')
    var hh = String(sp.getUTCHours()).padStart(2, '0')
    var mi = String(sp.getUTCMinutes()).padStart(2, '0')
    var rotulo = dd + '/' + mm + ' às ' + hh + ':' + mi
    if (!datasPorMentoria[msId]) {
      datasPorMentoria[msId] = []
      mentoriasComSlot.push(msId)
    }
    if (datasPorMentoria[msId].indexOf(rotulo) === -1) datasPorMentoria[msId].push(rotulo)
  }
  if (mentoriasComSlot.length === 0) return

  // ---------- 2) Para cada mentoria com slot livre, interessados não avisados ----------
  for (var m = 0; m < mentoriasComSlot.length; m++) {
    var mentorshipId = mentoriasComSlot[m]

    var interessados = []
    try {
      interessados = $app.findRecordsByFilter(
        'mentorship_interests',
        "mentorship = '" + mentorshipId + "' && notified_at = ''",
        'created',
        2000,
        0,
      )
    } catch (errI) {
      console.error(
        '[mentoria-interesse] falha ao buscar interessados de ' +
          mentorshipId +
          ': ' +
          errI.message,
      )
      continue
    }
    if (!interessados || interessados.length === 0) continue

    // Título + nome do mentor (cache por mentoria)
    var titulo = ''
    var mentorNome = ''
    try {
      var mentoria = $app.findRecordById('mentorships', mentorshipId)
      titulo = String(mentoria.getString('title') || '')
      var mentorId = String(mentoria.getString('mentor') || '').trim()
      if (mentorId) {
        try {
          var mentor = $app.findRecordById('mentors', mentorId)
          mentorNome = String(mentor.getString('name') || '')
        } catch (_) {}
      }
    } catch (errM) {
      console.error('[mentoria-interesse] mentoria não encontrada: ' + mentorshipId)
      continue
    }
    if (!mentorNome) mentorNome = 'nosso mentor'

    var datasTxt = (datasPorMentoria[mentorshipId] || []).slice(0, 8).join(', ')
    var assunto = 'Abriram novas datas para a mentoria com ' + mentorNome

    var totalEnviados = 0
    for (var j = 0; j < interessados.length; j++) {
      var inte = interessados[j]
      var inteId = String(inte.id || '')
      var emailInte = String(inte.getString('email') || '').trim()
      var nomeInte = String(inte.getString('name') || '')
      var userRel = String(inte.getString('user') || '')

      if (!emailInte) {
        // Marca mesmo assim: sem e-mail não há como avisar nunca.
        try {
          inte.set('notified_at', new Date().toISOString())
          $app.save(inte)
        } catch (_) {}
        continue
      }

      // Corpo no MESMO shell dos e-mails de mentoria (badge amarelo, botão amarelo).
      var html =
        '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
        '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
        '<title>Educação SST</title></head>' +
        '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
        '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
        '<tr><td align="center" style="padding:28px 40px 8px;font-family:Arial,Helvetica,sans-serif;">' +
        '<img src="https://www.educacaosst.com.br/icon-192.png" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />' +
        '<p style="margin:0;font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>' +
        '<tr><td align="center" style="padding:16px 40px 0;"><span style="display:inline-block;padding:8px 24px;background-color:#FEF3C7;border-radius:50px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:#92400E;letter-spacing:1px;">NOVAS DATAS</span></td></tr>' +
        '<tr><td align="center" style="padding:24px 40px 0;font-family:Arial,Helvetica,sans-serif;"><h2 style="margin:0;font-size:26px;color:#1e293b;">Abriram novas datas!</h2></td></tr>' +
        '<tr><td style="padding:20px 40px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#334155;">' +
        '<p style="margin:0 0 16px;">Seja bem-vindo à Educação SST!</p>' +
        '<p style="margin:0 0 16px;">Você demonstrou interesse na mentoria <strong>' +
        esc(titulo || 'sua mentoria') +
        '</strong>, com <strong>' +
        esc(mentorNome) +
        '</strong>. Boas notícias: <strong>abriram novas datas</strong> e agora você pode garantir a sua.</p>' +
        '<p style="margin:0 0 16px;">Datas disponíveis: <strong>' +
        esc(datasTxt || 'veja no site') +
        '</strong>.</p>' +
        '</td></tr>' +
        '<tr><td align="center" style="padding:32px 40px 8px;"><a href="https://www.educacaosst.com.br/mentorias" target="_blank" style="display:inline-block;padding:16px 40px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#0f172a;background-color:#facc15;text-decoration:none;border-radius:10px;">Ver datas e agendar</a></td></tr>' +
        '<tr><td style="padding:16px 40px 32px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;border-top:1px solid #e2e8f0;margin-top:16px;"><p style="margin:16px 0 0;">Educação SST LTDA — CNPJ 56.009.540/0001-90 — Dúvidas: assinante@educacaosst.com.br</p></td></tr>' +
        '</table></td></tr></table></body></html>'

      var rEnvio = brevoEnviar(emailInte, nomeInte, assunto, html)
      logar('mentorship_interest', emailInte, nomeInte, rEnvio.ok, userRel, rEnvio.erro)

      // Grava notified_at MESMO com falha de e-mail? NÃO — idempotência do
      // "UM e-mail" vale para sucesso. Com falha, tenta de novo na próxima
      // rodada de 30 min (o usuário pediu "um e-mail a cada interessado ainda
      // não avisado" — aviso só é completo quando o envio vai bem).
      if (rEnvio.ok) {
        try {
          inte.set('notified_at', new Date().toISOString())
          $app.save(inte)
          totalEnviados++
        } catch (errN) {
          console.error(
            '[mentoria-interesse] falha ao gravar notified_at de ' + inteId + ': ' + errN.message,
          )
        }
      }
    }
    if (totalEnviados > 0) {
      console.log(
        '[mentoria-interesse] mentoria ' +
          mentorshipId +
          ' — ' +
          totalEnviados +
          ' interessado(s) avisado(s)',
      )
    }
  }
})
