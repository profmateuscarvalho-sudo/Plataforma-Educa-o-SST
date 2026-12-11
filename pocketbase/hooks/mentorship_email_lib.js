// ---------------------------------------------------------------------------
// MENTORIA — os 4 e-mails transacionais (Brevo), funções PRONTAS.
//
//  (1) mentEmailsConfirmacao(booking)  — confirmação ao MENTORADO + ao MENTOR
//      (chamada no BLOCO 5 do ipag_webhook.js, cópias POST e GET, só quando
//      link_status='ok'; idempotente pela flag email_confirmacao_enviado da
//      própria reserva — marcada SÓ quando ambos disparam).
//  (2) mentEmailsLembrete24h(booking)  — lembrete 24h antes (mentorado+mentor)
//  (3) mentEmailsLembrete1h(booking)   — lembrete 1h antes (mentorado+mentor)
//
// O CRON que chama (2) e (3) fica para a próxima rodada — aqui ficam apenas
// as funções prontas e chamáveis, sem cron, sem rota, sem envio automático.
//
// JSVM: FUNÇÕES TOP-LEVEL NOMEADAS (padrão contract_utils) — callbacks de
// outros arquivos as enxergam; `var x = IIFE` NÃO (lição pricingLib). Todas
// as funções/helpers usam o prefixo mentEmail para não colidir com outros
// arquivos do pb_hooks. Segredo NUNCA logado. Horários: America/Sao_Paulo.
// ---------------------------------------------------------------------------

var MENT_EMAIL_FONT = 'Arial,Helvetica,sans-serif'
var MENT_EMAIL_BG = '#f1f5f9'
var MENT_EMAIL_TEXT = '#334155'
var MENT_EMAIL_MUTED = '#64748b'
var MENT_EMAIL_BORDER = '#e2e8f0'
var MENT_EMAIL_ACCENT = '#2E9E6D'
var MENT_EMAIL_LOGO_URL = 'https://www.educacaosst.com.br/icon-192.png'
var MENT_EMAIL_SITE_URL = 'https://www.educacaosst.com.br'
var MENT_EMAIL_CONTACT = 'assinante@educacaosst.com.br'
var MENT_EMAIL_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
var MENT_EMAIL_DIAS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
]

function mentEmailEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Converte para o fuso de Brasília (UTC-3, sem horário de verão).
function mentEmailToSp(d) {
  return new Date(d.getTime() + d.getTimezoneOffset() * 60000 - 3 * 3600000)
}

function mentEmailParse(v) {
  var d = v instanceof Date ? v : new Date(String(v || '').trim())
  return isNaN(d.getTime()) ? null : d
}

// "sábado, 20 de dezembro de 2026 às 14:00 (horário de Brasília)"
function mentEmailDataHoraLonga(v) {
  var d = mentEmailParse(v)
  if (!d) return mentEmailEscape(String(v || '—'))
  var sp = mentEmailToSp(d)
  var dd = String(sp.getDate()).padStart(2, '0')
  var hh = String(sp.getHours()).padStart(2, '0')
  var mi = String(sp.getMinutes()).padStart(2, '0')
  return (
    MENT_EMAIL_DIAS[sp.getDay()] +
    ', ' +
    dd +
    ' de ' +
    MENT_EMAIL_MESES[sp.getMonth()] +
    ' de ' +
    sp.getFullYear() +
    ' às ' +
    hh +
    ':' +
    mi +
    ' (horário de Brasília)'
  )
}

// "20/12/2026" (horário de Brasília)
function mentEmailDataCurta(v) {
  var d = mentEmailParse(v)
  if (!d) return mentEmailEscape(String(v || '—'))
  var sp = mentEmailToSp(d)
  var dd = String(sp.getDate()).padStart(2, '0')
  var mm = String(sp.getMonth() + 1).padStart(2, '0')
  return dd + '/' + mm + '/' + sp.getFullYear()
}

function mentEmailLogoHeader() {
  return (
    '<img src="' +
    MENT_EMAIL_LOGO_URL +
    '" alt="Educação SST" width="48" height="48" ' +
    'style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
    '<p style="margin:0;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
    '<p style="margin:4px 0 0;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:11px;color:#94a3b8;letter-spacing:1.5px;text-transform:uppercase;">Segurança e Saúde no Trabalho</p>'
  )
}

function mentEmailButton(href, label) {
  var bg = '#facc15'
  var tc = '#0f172a'
  var safeHref = mentEmailEscape(href || MENT_EMAIL_SITE_URL)
  var safeLabel = mentEmailEscape(label || 'Acessar')
  var vml =
    '<!--[if mso]>' +
    '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
    safeHref +
    '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
    bg +
    '">' +
    '<w:anchorlock />' +
    '<center style="color:' +
    tc +
    ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
    safeLabel +
    '</center></v:roundrect><![endif]-->'
  var html =
    '<!--[if !mso]><!-->' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">' +
    '<tr><td align="center" bgcolor="' +
    bg +
    '" style="background-color:' +
    bg +
    ';border-radius:10px;">' +
    '<a href="' +
    safeHref +
    '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:17px;font-weight:bold;color:' +
    tc +
    ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
    safeLabel +
    '</a></td></tr></table><!--<![endif]-->'
  return vml + html
}

function mentEmailSummaryTable(rows) {
  var list = rows || []
  var body = ''
  for (var i = 0; i < list.length; i++) {
    var borderBottom = i === list.length - 1 ? 'none' : '1px solid ' + MENT_EMAIL_BORDER
    body +=
      '<tr>' +
      '<td style="padding:10px 16px;font-family:' +
      MENT_EMAIL_FONT +
      ';font-size:14px;color:' +
      MENT_EMAIL_TEXT +
      ';border-bottom:' +
      borderBottom +
      ';text-align:left;">' +
      mentEmailEscape(list[i].label) +
      '</td>' +
      '<td align="right" style="padding:10px 16px;font-family:' +
      MENT_EMAIL_FONT +
      ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:' +
      borderBottom +
      ';text-align:right;">' +
      mentEmailEscape(list[i].value) +
      '</td>' +
      '</tr>'
  }
  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid ' +
    MENT_EMAIL_BORDER +
    ';border-radius:12px;border-collapse:separate;">' +
    body +
    '</table>'
  )
}

function mentEmailFooter() {
  var year = new Date().getFullYear()
  return (
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#f8fafc;border-radius:12px;margin-top:16px;">' +
    '<tr><td align="center" style="padding:28px 40px;font-family:' +
    MENT_EMAIL_FONT +
    ';">' +
    '<p style="margin:0 0 8px;font-size:12px;color:' +
    MENT_EMAIL_MUTED +
    ';line-height:18px;">Educação SST LTDA — CNPJ 56.009.540/0001-90</p>' +
    '<p style="margin:0 0 8px;font-size:12px;color:' +
    MENT_EMAIL_MUTED +
    ';line-height:18px;">Dúvidas? Fale com a gente: <a href="mailto:' +
    MENT_EMAIL_CONTACT +
    '" style="color:' +
    MENT_EMAIL_TEXT +
    ';text-decoration:underline;">' +
    MENT_EMAIL_CONTACT +
    '</a></p>' +
    '<p style="margin:0 0 8px;font-size:12px;color:' +
    MENT_EMAIL_MUTED +
    ';line-height:18px;"><a href="' +
    MENT_EMAIL_SITE_URL +
    '/privacidade" style="color:' +
    MENT_EMAIL_TEXT +
    ';text-decoration:underline;">Política de Privacidade</a></p>' +
    '<p style="margin:0;font-size:11px;color:#94a3b8;">© ' +
    year +
    ' Educação SST — Todos os direitos reservados.</p>' +
    '</td></tr></table>'
  )
}

function mentEmailShell(opts) {
  opts = opts || {}
  var summary =
    opts.summaryRows && opts.summaryRows.length ? mentEmailSummaryTable(opts.summaryRows) : ''
  var html =
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
    '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
    '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
    '<meta name="viewport" content="width=device-width,initial-scale=1.0" />' +
    '<title>Educação SST</title></head>' +
    '<body style="margin:0;padding:0;background-color:' +
    MENT_EMAIL_BG +
    ';">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:' +
    MENT_EMAIL_BG +
    ';"><tr><td align="center" style="padding:32px 12px;">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
    '<tr><td style="height:6px;background-color:' +
    MENT_EMAIL_ACCENT +
    ';font-size:0;line-height:0;">&nbsp;</td></tr>' +
    '<tr><td align="center" style="padding:32px 40px 8px;">' +
    mentEmailLogoHeader() +
    '</td></tr>' +
    '<tr><td align="center" style="padding:16px 40px 0;">' +
    '<span style="display:inline-block;padding:8px 24px;background-color:#D1FAE5;border-radius:50px;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:13px;font-weight:bold;color:#065F46;letter-spacing:1px;">' +
    mentEmailEscape(opts.badgeText || '') +
    '</span>' +
    '</td></tr>' +
    '<tr><td align="center" style="padding:24px 40px 0;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="center" width="72" height="72" bgcolor="#D1FAE5" style="width:72px;height:72px;border-radius:36px;font-size:34px;font-family:' +
    MENT_EMAIL_FONT +
    ';text-align:center;">' +
    (opts.iconChar || '✓') +
    '</td></tr></table></td></tr>' +
    '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
    MENT_EMAIL_FONT +
    ';">' +
    '<h2 style="margin:0;font-size:26px;line-height:32px;color:#1e293b;font-weight:bold;">' +
    mentEmailEscape(opts.heading || '') +
    '</h2>' +
    '</td></tr>' +
    '<tr><td style="padding:20px 40px 0;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:16px;line-height:26px;color:' +
    MENT_EMAIL_TEXT +
    ';">' +
    '<p style="margin:0 0 16px;">Olá <strong>' +
    mentEmailEscape(opts.userName || '') +
    '</strong>,</p>' +
    (opts.messageHtml || '') +
    '</td></tr>' +
    (summary ? '<tr><td style="padding:24px 40px 0;">' + summary + '</td></tr>' : '') +
    (opts.ctaHref
      ? '<tr><td align="center" style="padding:32px 40px 8px;">' +
        mentEmailButton(opts.ctaHref, opts.ctaLabel || 'Entrar na mentoria') +
        '</td></tr>'
      : '') +
    (opts.footerNote
      ? '<tr><td style="padding:16px 40px 32px;font-family:' +
        MENT_EMAIL_FONT +
        ';font-size:14px;line-height:22px;color:' +
        MENT_EMAIL_MUTED +
        ';border-top:1px solid ' +
        MENT_EMAIL_BORDER +
        ';"><p style="margin:16px 0 0;">' +
        mentEmailEscape(opts.footerNote) +
        '</p></td></tr>'
      : '<tr><td style="padding:16px 40px 32px;font-size:0;line-height:0;">&nbsp;</td></tr>') +
    '</table>' +
    mentEmailFooter() +
    '</td></tr></table></body></html>'
  return html
}

// Orientações práticas (apenas no e-mail do mentorado).
function mentEmailOrientacoes() {
  return (
    '<p style="margin:0 0 8px;font-weight:bold;">Antes da sessão:</p>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr><td style="padding:0 0 6px;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:14px;line-height:22px;color:' +
    MENT_EMAIL_TEXT +
    ';">• Teste sua câmera e seu microfone antes de entrar;</td></tr>' +
    '<tr><td style="padding:0 0 6px;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:14px;line-height:22px;color:' +
    MENT_EMAIL_TEXT +
    ';">• Entre no link 5 minutos antes do horário marcado;</td></tr>' +
    '<tr><td style="padding:0;font-family:' +
    MENT_EMAIL_FONT +
    ';font-size:14px;line-height:22px;color:' +
    MENT_EMAIL_TEXT +
    ';">• Escolha um ambiente silencioso, sem interrupções.</td></tr>' +
    '</table>'
  )
}

function mentEmailOpcoesMentorado(o, badgeText, iconChar, heading, intro) {
  return {
    badgeText: badgeText,
    iconChar: iconChar,
    heading: heading,
    userName: o.mentoradoNome || 'Mentorado',
    messageHtml:
      '<p style="margin:0 0 16px;">' +
      intro +
      '</p>' +
      '<p style="margin:0 0 16px;"><strong>Sessão:</strong> ' +
      (o.mentorshipTitulo ? mentEmailEscape(o.mentorshipTitulo) + ' — ' : '') +
      '60 minutos de mentoria individual com <strong>' +
      mentEmailEscape(o.mentorNome || 'seu mentor') +
      '</strong>.</p>' +
      mentEmailOrientacoes(),
    summaryRows: [
      { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
      { label: 'Duração', value: '60 minutos' },
      { label: 'Mentor(a)', value: o.mentorNome || '—' },
      { label: 'Link da reunião', value: o.meetLink },
    ],
    ctaHref: o.meetLink,
    ctaLabel: 'Entrar na mentoria',
    footerNote:
      'Política de reagendamento: até 24h antes da sessão, pelo painel da plataforma (Minhas Mentorias). ' +
      'Após esse prazo, a sessão ocorre no horário marcado.',
  }
}

function mentEmailOpcoesMentor(o, badgeText, iconChar, heading, intro) {
  return {
    badgeText: badgeText,
    iconChar: iconChar,
    heading: heading,
    userName: o.mentorNome || 'Mentor(a)',
    messageHtml:
      '<p style="margin:0 0 16px;">' +
      intro +
      '</p>' +
      '<p style="margin:0 0 16px;">Duração da sessão: <strong>60 minutos</strong>.</p>',
    summaryRows: [
      { label: 'Data e horário', value: mentEmailDataHoraLonga(o.startAt) },
      { label: 'Mentorado(a)', value: o.mentoradoNome || '—' },
      { label: 'E-mail do mentorado(a)', value: o.mentoradoEmail || '—' },
      { label: 'Link da reunião (Meet)', value: o.meetLink },
    ],
    ctaHref: o.meetLink,
    ctaLabel: 'Entrar na mentoria',
  }
}

// ------------------------------------------------------------------
// ENVIO via Brevo ($secrets → $os.getenv). Remetente já validado no
// painel Brevo: "Educação SST" <mentoria@educacaosst.com.br>.
// NUNCA loga a chave. Retorna { ok: bool, erro: string }.
// ------------------------------------------------------------------
function mentEmailEnviarBrevo(toEmail, toName, subject, html) {
  var brevoKey = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
  if (!brevoKey) {
    console.error('[mentorship-email] BREVO_API_KEY ausente — e-mail não enviado')
    return { ok: false, erro: 'BREVO_API_KEY ausente' }
  }
  var res = $http.send({
    url: 'https://api.brevo.com/v3/smtp/email',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': brevoKey,
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
      to: [{ email: toEmail, name: toName || '' }],
      subject: subject,
      htmlContent: html,
    }),
    timeout: 30,
  })
  var ok = res.statusCode >= 200 && res.statusCode < 300
  if (!ok) {
    console.error('[mentorship-email] Brevo HTTP ' + res.statusCode + ' para ' + String(toEmail))
  }
  return { ok: ok, status: res.statusCode, erro: ok ? '' : 'HTTP ' + res.statusCode }
}

// Registra em email_logs (email_type: mentoria_confirmacao | mentoria_lembrete24h |
// mentoria_lembrete1h — valores criados pela migração 0161).
function mentEmailLogar(tipo, toEmail, toName, sent, userRel, errMsg) {
  try {
    var col = $app.findCollectionByNameOrId('email_logs')
    var log = new Record(col)
    log.set('recipient_email', String(toEmail || ''))
    log.set('recipient_name', String(toName || ''))
    log.set('email_type', tipo)
    log.set('sent', !!sent)
    if (sent) log.set('sent_at', new Date().toISOString())
    log.set('error_message', sent ? '' : String(errMsg || 'erro desconhecido'))
    if (userRel) log.set('user', userRel)
    $app.save(log)
  } catch (logErr) {
    console.error('[mentorship-email] falha ao gravar email_logs: ' + logErr.message)
  }
}

// Acrescenta entrada em log_integracao da reserva (máx. 30) — retry posterior.
function mentEmailLogIntegracao(booking, entrada) {
  try {
    var atual = []
    var raw = String(booking.getString('log_integracao') || '').trim()
    if (raw !== '' && raw !== '[]' && raw !== 'null') {
      var parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
    }
    atual.push(entrada)
    while (atual.length > 30) atual.shift()
    try {
      booking.set('log_integracao', atual)
    } catch (setArrErr) {
      booking.set('log_integracao', JSON.stringify(atual))
    }
    $app.save(booking)
  } catch (lgErr) {
    console.error('[mentorship-email] falha ao gravar log_integracao: ' + lgErr.message)
  }
}

// Monta os dados da sessão a partir da reserva (relações user/mentor/mentorship).
function mentEmailMontarOpcoes(booking) {
  var o = {
    mentoradoNome: '',
    mentoradoEmail: '',
    mentorNome: '',
    mentorEmail: '',
    mentorshipTitulo: '',
    startAt: String(booking.getString('start_at') || ''),
    meetLink: String(booking.getString('meet_link') || ''),
    bookingId: String(booking.id || ''),
  }
  var userId = String(booking.getString('user') || '')
  if (userId) {
    try {
      var u = $app.findRecordById('users', userId)
      try {
        o.mentoradoNome = String(u.getString('name') || '')
      } catch (_) {}
      try {
        o.mentoradoEmail = String(u.getString('email') || '').trim()
      } catch (_) {
        o.mentoradoEmail = String(u.email() || '').trim()
      }
    } catch (uErr) {
      console.error('[mentorship-email] usuário não encontrado: ' + userId)
    }
  }
  var mentorId = String(booking.getString('mentor') || '')
  if (mentorId) {
    try {
      var m = $app.findRecordById('mentors', mentorId)
      o.mentorNome = String(m.getString('name') || '')
      o.mentorEmail = String(m.getString('email') || '').trim()
    } catch (mErr) {
      console.error('[mentorship-email] mentor não encontrado: ' + mentorId)
    }
  }
  var msId = String(booking.getString('mentorship') || '')
  if (msId) {
    try {
      o.mentorshipTitulo = String($app.findRecordById('mentorships', msId).getString('title') || '')
    } catch (msErr) {
      console.error('[mentorship-email] mentorship não encontrado: ' + msId)
    }
  }
  return o
}

// ------------------------------------------------------------------
// (1) CONFIRMAÇÃO — mentorado + mentor. Idempotente pela flag
// email_confirmacao_enviado da PRÓPRIA reserva: marcada SÓ quando AMBOS
// disparam (ou quando o e-mail do mentor é dispensável por falta de e-mail
// cadastrado). Falha → log_integracao na reserva e flag continua false →
// retry permitido. Só envia quando link_status='ok'.
// Retorna { ok, okMentorado, okMentor, jaEnviado }.
// ------------------------------------------------------------------
function mentEmailsConfirmacao(booking) {
  var bookingId = String(booking.id || '')
  try {
    if (booking.getBool('email_confirmacao_enviado')) {
      console.log('[mentorship-email] confirmação já enviada p/ booking=' + bookingId)
      return { ok: true, okMentorado: true, okMentor: true, jaEnviado: true }
    }
  } catch (_) {}
  if (String(booking.getString('link_status') || '') !== 'ok') {
    console.error(
      '[mentorship-email] confirmação NÃO enviada (link_status != ok): booking=' + bookingId,
    )
    return { ok: false, okMentorado: false, okMentor: false, erro: 'link_status != ok' }
  }
  var o = mentEmailMontarOpcoes(booking)
  if (!o.meetLink) {
    console.error('[mentorship-email] confirmação sem meet_link: booking=' + bookingId)
    return { ok: false, okMentorado: false, okMentor: false, erro: 'sem meet_link' }
  }
  var userRel = String(booking.getString('user') || '')
  var okMentorado = false
  var okMentor = false

  // (1a) Mentorado — data/hora de Brasília, duração 60 min, nome do mentor,
  // botão "Entrar na mentoria", orientações e política de reagendamento.
  if (o.mentoradoEmail) {
    try {
      var htmlM = mentEmailShell(
        mentEmailOpcoesMentorado(
          o,
          'MENTORIA CONFIRMADA',
          '📅',
          'Sua mentoria está confirmada!',
          'O pagamento foi confirmado e o link da sua sessão já está pronto. Confira os detalhes:',
        ),
      )
      var rM = mentEmailEnviarBrevo(
        o.mentoradoEmail,
        o.mentoradoNome,
        'Sua mentoria está confirmada — ' + mentEmailDataCurta(o.startAt) + ' — Educação SST',
        htmlM,
      )
      okMentorado = rM.ok
      mentEmailLogar(
        'mentoria_confirmacao',
        o.mentoradoEmail,
        o.mentoradoNome,
        rM.ok,
        userRel,
        rM.erro,
      )
    } catch (eM) {
      console.error('[mentorship-email] erro confirmação mentorado: ' + eM.message)
      mentEmailLogar(
        'mentoria_confirmacao',
        o.mentoradoEmail,
        o.mentoradoNome,
        false,
        userRel,
        eM.message,
      )
    }
  } else {
    console.error('[mentorship-email] booking=' + bookingId + ' sem e-mail do mentorado')
  }

  // (1b) Mentor — data/hora, nome e e-mail do mentorado, link do Meet.
  if (o.mentorEmail) {
    try {
      var htmlT = mentEmailShell(
        mentEmailOpcoesMentor(
          o,
          'NOVA SESSÃO CONFIRMADA',
          '📅',
          'Nova mentoria confirmada',
          'Uma nova sessão de mentoria foi confirmada, com o pagamento já aprovado. Detalhes:',
        ),
      )
      var rT = mentEmailEnviarBrevo(
        o.mentorEmail,
        o.mentorNome,
        'Nova mentoria confirmada — ' + mentEmailDataCurta(o.startAt) + ' — Educação SST',
        htmlT,
      )
      okMentor = rT.ok
      mentEmailLogar('mentoria_confirmacao', o.mentorEmail, o.mentorNome, rT.ok, userRel, rT.erro)
    } catch (eT) {
      console.error('[mentorship-email] erro confirmação mentor: ' + eT.message)
      mentEmailLogar(
        'mentoria_confirmacao',
        o.mentorEmail,
        o.mentorNome,
        false,
        userRel,
        eT.message,
      )
    }
  } else {
    // Mentor sem e-mail cadastrado: dispensável — não trava a flag.
    okMentor = true
    console.log(
      '[mentorship-email] booking=' + bookingId + ' mentor sem e-mail — confirmação dispensada',
    )
  }

  var ambosOk = okMentorado && okMentor
  if (ambosOk) {
    try {
      booking.set('email_confirmacao_enviado', true)
      $app.save(booking)
      console.log(
        '[mentorship-email] confirmação enviada (mentorado+mentor) p/ booking=' + bookingId,
      )
    } catch (flagErr) {
      console.error(
        '[mentorship-email] falha ao gravar email_confirmacao_enviado: ' + flagErr.message,
      )
    }
  } else {
    mentEmailLogIntegracao(booking, {
      ts: new Date().toISOString(),
      origem: 'mentorship_email_lib',
      acao: 'email_confirmacao',
      resultado: 'erro',
      erro:
        'mentorado=' + (okMentorado ? 'ok' : 'falha') + ', mentor=' + (okMentor ? 'ok' : 'falha'),
    })
  }
  return { ok: ambosOk, okMentorado: okMentorado, okMentor: okMentor }
}

// ------------------------------------------------------------------
// (2) LEMBRETE 24h antes — mentorado + mentor, botão em destaque.
// Idempotente pela flag lembrete_24h_enviado da reserva. O CRON que a
// chama fica para a próxima rodada. Retorna { ok, okMentorado, okMentor }.
// ------------------------------------------------------------------
function mentEmailsLembrete24h(booking) {
  var bookingId = String(booking.id || '')
  try {
    if (booking.getBool('lembrete_24h_enviado')) {
      console.log('[mentorship-email] lembrete 24h já enviado p/ booking=' + bookingId)
      return { ok: true, okMentorado: true, okMentor: true, jaEnviado: true }
    }
  } catch (_) {}
  var o = mentEmailMontarOpcoes(booking)
  if (!o.meetLink) {
    console.error('[mentorship-email] lembrete 24h sem meet_link: booking=' + bookingId)
    return { ok: false, okMentorado: false, okMentor: false, erro: 'sem meet_link' }
  }
  var userRel = String(booking.getString('user') || '')
  var okMentorado = false
  var okMentor = false

  if (o.mentoradoEmail) {
    try {
      var htmlM = mentEmailShell(
        mentEmailOpcoesMentorado(
          o,
          'LEMBRETE — FALTA 1 DIA',
          '⏰',
          'Sua mentoria é amanhã!',
          'Sua sessão de mentoria é <strong>amanhã</strong>. Confira os detalhes e se prepare com antecedência:',
        ),
      )
      var rM = mentEmailEnviarBrevo(
        o.mentoradoEmail,
        o.mentoradoNome,
        'Lembrete: sua mentoria é amanhã — ' + mentEmailDataCurta(o.startAt) + ' — Educação SST',
        htmlM,
      )
      okMentorado = rM.ok
      mentEmailLogar(
        'mentoria_lembrete24h',
        o.mentoradoEmail,
        o.mentoradoNome,
        rM.ok,
        userRel,
        rM.erro,
      )
    } catch (eM) {
      console.error('[mentorship-email] erro lembrete 24h mentorado: ' + eM.message)
      mentEmailLogar(
        'mentoria_lembrete24h',
        o.mentoradoEmail,
        o.mentoradoNome,
        false,
        userRel,
        eM.message,
      )
    }
  }
  if (o.mentorEmail) {
    try {
      var htmlT = mentEmailShell(
        mentEmailOpcoesMentor(
          o,
          'LEMBRETE — FALTA 1 DIA',
          '⏰',
          'Sua mentoria é amanhã!',
          'Sua sessão de mentoria é <strong>amanhã</strong>. Dados da sessão:',
        ),
      )
      var rT = mentEmailEnviarBrevo(
        o.mentorEmail,
        o.mentorNome,
        'Lembrete: mentoria amanhã — ' + mentEmailDataCurta(o.startAt) + ' — Educação SST',
        htmlT,
      )
      okMentor = rT.ok
      mentEmailLogar('mentoria_lembrete24h', o.mentorEmail, o.mentorNome, rT.ok, userRel, rT.erro)
    } catch (eT) {
      console.error('[mentorship-email] erro lembrete 24h mentor: ' + eT.message)
      mentEmailLogar(
        'mentoria_lembrete24h',
        o.mentorEmail,
        o.mentorNome,
        false,
        userRel,
        eT.message,
      )
    }
  } else {
    okMentor = true
  }

  if (okMentorado && okMentor) {
    try {
      booking.set('lembrete_24h_enviado', true)
      $app.save(booking)
      console.log('[mentorship-email] lembrete 24h enviado p/ booking=' + bookingId)
    } catch (flagErr) {
      console.error('[mentorship-email] falha ao gravar lembrete_24h_enviado: ' + flagErr.message)
    }
  }
  return { ok: okMentorado && okMentor, okMentorado: okMentorado, okMentor: okMentor }
}

// ------------------------------------------------------------------
// (3) LEMBRETE 1h antes — mentorado + mentor, botão em destaque.
// Idempotente pela flag lembrete_1h_enviado da reserva. O CRON que a
// chama fica para a próxima rodada. Retorna { ok, okMentorado, okMentor }.
// ------------------------------------------------------------------
function mentEmailsLembrete1h(booking) {
  var bookingId = String(booking.id || '')
  try {
    if (booking.getBool('lembrete_1h_enviado')) {
      console.log('[mentorship-email] lembrete 1h já enviado p/ booking=' + bookingId)
      return { ok: true, okMentorado: true, okMentor: true, jaEnviado: true }
    }
  } catch (_) {}
  var o = mentEmailMontarOpcoes(booking)
  if (!o.meetLink) {
    console.error('[mentorship-email] lembrete 1h sem meet_link: booking=' + bookingId)
    return { ok: false, okMentorado: false, okMentor: false, erro: 'sem meet_link' }
  }
  var userRel = String(booking.getString('user') || '')
  var okMentorado = false
  var okMentor = false

  if (o.mentoradoEmail) {
    try {
      var htmlM = mentEmailShell(
        mentEmailOpcoesMentorado(
          o,
          'LEMBRETE — COMEÇA EM 1H',
          '⏰',
          'Sua mentoria começa em 1 hora!',
          'Sua sessão de mentoria começa em <strong>1 hora</strong>. Se ainda não fez, teste câmera e microfone e entre com antecedência:',
        ),
      )
      var rM = mentEmailEnviarBrevo(
        o.mentoradoEmail,
        o.mentoradoNome,
        'Começa em 1 hora: sua mentoria — Educação SST',
        htmlM,
      )
      okMentorado = rM.ok
      mentEmailLogar(
        'mentoria_lembrete1h',
        o.mentoradoEmail,
        o.mentoradoNome,
        rM.ok,
        userRel,
        rM.erro,
      )
    } catch (eM) {
      console.error('[mentorship-email] erro lembrete 1h mentorado: ' + eM.message)
      mentEmailLogar(
        'mentoria_lembrete1h',
        o.mentoradoEmail,
        o.mentoradoNome,
        false,
        userRel,
        eM.message,
      )
    }
  }
  if (o.mentorEmail) {
    try {
      var htmlT = mentEmailShell(
        mentEmailOpcoesMentor(
          o,
          'LEMBRETE — COMEÇA EM 1H',
          '⏰',
          'Sua mentoria começa em 1 hora!',
          'Sua sessão de mentoria começa em <strong>1 hora</strong>. Dados da sessão:',
        ),
      )
      var rT = mentEmailEnviarBrevo(
        o.mentorEmail,
        o.mentorNome,
        'Começa em 1 hora: mentoria — Educação SST',
        htmlT,
      )
      okMentor = rT.ok
      mentEmailLogar('mentoria_lembrete1h', o.mentorEmail, o.mentorNome, rT.ok, userRel, rT.erro)
    } catch (eT) {
      console.error('[mentorship-email] erro lembrete 1h mentor: ' + eT.message)
      mentEmailLogar('mentoria_lembrete1h', o.mentorEmail, o.mentorNome, false, userRel, eT.message)
    }
  } else {
    okMentor = true
  }

  if (okMentorado && okMentor) {
    try {
      booking.set('lembrete_1h_enviado', true)
      $app.save(booking)
      console.log('[mentorship-email] lembrete 1h enviado p/ booking=' + bookingId)
    } catch (flagErr) {
      console.error('[mentorship-email] falha ao gravar lembrete_1h_enviado: ' + flagErr.message)
    }
  }
  return { ok: okMentorado && okMentor, okMentorado: okMentorado, okMentor: okMentor }
}

// ------------------------------------------------------------------
// DRY-RUN [TESTE] — gera o HTML dos 4 e-mails com dados fictícios, SEM
// tocar no Brevo, sem gravar flags, sem enviar nada. Usado apenas pela
// rota de debug temporária (removida antes do commit).
// ------------------------------------------------------------------
function mentEmailsRenderTestes(t) {
  return {
    confirmacao_mentorado: mentEmailShell(
      mentEmailOpcoesMentorado(
        t,
        'MENTORIA CONFIRMADA',
        '📅',
        'Sua mentoria está confirmada!',
        'O pagamento foi confirmado e o link da sua sessão já está pronto. Confira os detalhes:',
      ),
    ),
    confirmacao_mentor: mentEmailShell(
      mentEmailOpcoesMentor(
        t,
        'NOVA SESSÃO CONFIRMADA',
        '📅',
        'Nova mentoria confirmada',
        'Uma nova sessão de mentoria foi confirmada, com o pagamento já aprovado. Detalhes:',
      ),
    ),
    lembrete24h_mentorado: mentEmailShell(
      mentEmailOpcoesMentorado(
        t,
        'LEMBRETE — FALTA 1 DIA',
        '⏰',
        'Sua mentoria é amanhã!',
        'Sua sessão de mentoria é <strong>amanhã</strong>. Confira os detalhes e se prepare com antecedência:',
      ),
    ),
    lembrete24h_mentor: mentEmailShell(
      mentEmailOpcoesMentor(
        t,
        'LEMBRETE — FALTA 1 DIA',
        '⏰',
        'Sua mentoria é amanhã!',
        'Sua sessão de mentoria é <strong>amanhã</strong>. Dados da sessão:',
      ),
    ),
    lembrete1h_mentorado: mentEmailShell(
      mentEmailOpcoesMentorado(
        t,
        'LEMBRETE — COMEÇA EM 1H',
        '⏰',
        'Sua mentoria começa em 1 hora!',
        'Sua sessão de mentoria começa em <strong>1 hora</strong>. Se ainda não fez, teste câmera e microfone e entre com antecedência:',
      ),
    ),
    lembrete1h_mentor: mentEmailShell(
      mentEmailOpcoesMentor(
        t,
        'LEMBRETE — COMEÇA EM 1H',
        '⏰',
        'Sua mentoria começa em 1 hora!',
        'Sua sessão de mentoria começa em <strong>1 hora</strong>. Dados da sessão:',
      ),
    ),
  }
}
