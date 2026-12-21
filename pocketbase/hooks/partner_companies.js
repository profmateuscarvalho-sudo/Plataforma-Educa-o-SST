// ---------------------------------------------------------------------------
// partner_companies.js — EMPRESAS PARCEIRAS: fluxo de CREATE.
//
// Coleção "partner_companies" (migração 0214): name, domains (csv minúsculo
// sem @), plan_tier (prata|ouro), contract_end_date, seats (0 = ilimitado),
// active, notes. Em users: partner_company (relation opcional).
//
// Este arquivo cobre o CREATE (o UPDATE vive em partner_companies_update.js —
// um handler por evento, sem duplicação na mesma coleção):
//   1. Validação: nome obrigatório, tier prata|ouro, seats >= 0 e domínios
//      normalizados — domínio pessoal RECUSADO com erro em português.
//   2. Liberação na criação: usuários JÁ confirmados do domínio entram no
//      plano da empresa quando ela nasce ativa com contrato vigente —
//      respeita seats, nunca rebaixa e dispara o aviso de vagas lotadas.
//
// REGRAS JSVM: NADA de declarações top-level referenciadas dentro dos
// callbacks — toda a lógica vive INLINE. Contagem de vinculados SEMPRE em
// memória (findRecordsByFilter + loop manual) — newQuery com COUNT/SUM dá
// panic que atravessa try/catch e mata o handler.
// ---------------------------------------------------------------------------

// --- CREATE: validação ---
onRecordCreateRequest((e) => {
  var rec = e.record
  if (!rec) return e.next()
  try {
    if (rec.collection().name !== 'partner_companies') return e.next()
  } catch (_) {
    return e.next()
  }

  function cDominiosValidos(raw) {
    var DOMINIOS_PESSOAIS = {
      'gmail.com': 1,
      'hotmail.com': 1,
      'outlook.com': 1,
      'live.com': 1,
      'yahoo.com': 1,
      'yahoo.com.br': 1,
      'icloud.com': 1,
      'bol.com.br': 1,
      'uol.com.br': 1,
      'terra.com.br': 1,
    }
    var limpos = []
    var vistos = {}
    var partes = String(raw || '')
      .toLowerCase()
      .split(',')
    for (var i = 0; i < partes.length; i++) {
      var d = String(partes[i] || '')
        .trim()
        .replace(/^@+/, '')
        .replace(/\s+/g, '')
      if (!d) continue
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) {
        return {
          erro:
            'Domínio inválido: "' + d + '". Separe os domínios por vírgula (ex.: senacsp.edu.br).',
        }
      }
      if (DOMINIOS_PESSOAIS[d]) {
        return { erro: 'Domínio de e-mail pessoal não pode ser usado' }
      }
      if (!vistos[d]) {
        vistos[d] = 1
        limpos.push(d)
      }
    }
    return { lista: limpos.join(',') }
  }

  var nomeC = String(rec.getString('name') || '').trim()
  if (!nomeC) return e.badRequestError('O nome da empresa é obrigatório.')
  rec.set('name', nomeC)

  var tierC = String(rec.getString('plan_tier') || '').toLowerCase()
  if (tierC !== 'prata' && tierC !== 'ouro') {
    return e.badRequestError('Plano da empresa inválido (use prata ou ouro).')
  }
  rec.set('plan_tier', tierC)

  var seatsC = Math.floor(Number(rec.getFloat('seats') || 0))
  if (isNaN(seatsC) || seatsC < 0) seatsC = 0
  rec.set('seats', seatsC)

  var domC = cDominiosValidos(rec.getString('domains'))
  if (domC.erro) return e.badRequestError(domC.erro)
  rec.set('domains', domC.lista || '')

  return e.next()
}, 'partner_companies')

// --- CREATE (depois de salvo): liberação dos confirmados do domínio ---
onRecordAfterCreateSuccess((e) => {
  var empC = e.record
  if (!empC) return e.next()
  try {
    if (empC.collection().name !== 'partner_companies') return e.next()
  } catch (_) {
    return e.next()
  }

  var apiKeyCri = ($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()

  function hojeYmdCri() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }

  function domEmpresaCri(empresa) {
    var set = {}
    var partes = String(empresa.getString('domains') || '')
      .toLowerCase()
      .split(',')
    for (var i = 0; i < partes.length; i++) {
      var d = String(partes[i] || '')
        .trim()
        .replace(/^@+/, '')
      if (d) set[d] = 1
    }
    return set
  }

  function limparCacheDeCri(userId) {
    try {
      $app.store().remove('access:' + userId)
    } catch (_) {}
  }

  // Aviso de vagas lotadas: UM e-mail por usuário que ficou no Free (Brevo +
  // registro em email_logs, mesmo padrão dos outros e-mails transacionais).
  function enviarAvisoVagasCri(empresa, funcionario) {
    var emailDono = 'mateus@educacaosst.com.br'
    var texto =
      'Empresa ' +
      String(empresa.getString('name') || '') +
      ' atingiu o limite de ' +
      Math.floor(Number(empresa.getFloat('seats') || 0)) +
      ' vagas — ' +
      String(funcionario.nome || '') +
      ' (' +
      String(funcionario.email || '') +
      ') ficou no Free'
    var okEnvio = false
    var erroEnvio = ''
    if (apiKeyCri) {
      try {
        var res = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: {
            'api-key': apiKeyCri,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
            to: [{ email: emailDono, name: 'Mateus' }],
            subject: 'Limite de vagas atingido — ' + String(empresa.getString('name') || ''),
            htmlContent:
              '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8" /></head><body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;"><div style="padding:32px 12px;"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;"><div style="height:6px;background-color:#E8792B;font-size:0;line-height:0;">&nbsp;</div><div style="padding:28px 40px;"><p style="margin:0 0 16px;font-size:16px;line-height:26px;color:#334155;">' +
              texto +
              '</p></div></div></div></body></html>',
          }),
          timeout: 20,
        })
        okEnvio = res.statusCode >= 200 && res.statusCode < 300
        if (!okEnvio) erroEnvio = 'Brevo HTTP ' + res.statusCode
      } catch (envErr) {
        erroEnvio = envErr && envErr.message ? envErr.message : 'erro desconhecido'
      }
    } else {
      erroEnvio = 'BREVO_API_KEY ausente'
    }
    try {
      var colLog = $app.findCollectionByNameOrId('email_logs')
      var recLog = new Record(colLog)
      recLog.set('recipient_email', emailDono)
      recLog.set('recipient_name', 'Mateus')
      recLog.set('email_type', 'partner_notice')
      recLog.set('sent', !!okEnvio)
      if (okEnvio) recLog.set('sent_at', new Date().toISOString())
      recLog.set('error_message', okEnvio ? '' : erroEnvio)
      $app.save(recLog)
    } catch (lgErr) {
      console.error('[empresas] falha ao gravar email_logs: ' + (lgErr && lgErr.message))
    }
  }

  try {
    if (!empC.getBool('active')) return e.next()
    var hojeCri = hojeYmdCri()
    var contratoCri = String(empC.getString('contract_end_date') || '')
      .trim()
      .slice(0, 10)
    if (!contratoCri || contratoCri < hojeCri) return e.next() // contrato vencido/vazio

    var dominiosCri = domEmpresaCri(empC)
    var chavesCri = Object.keys(dominiosCri)
    if (!chavesCri.length) return e.next()

    var seatsCri = Math.floor(Number(empC.getFloat('seats') || 0))
    var vinculadosCri = 0
    var liberadosCri = 0

    var offCri = 0
    for (;;) {
      var pgCri = $app.findRecordsByFilter('users', 'verified = true', '-created', 200, offCri)
      if (!pgCri || !pgCri.length) break
      for (var i = 0; i < pgCri.length; i++) {
        var u = pgCri[i]
        var email = String(u.getString('email') || '').toLowerCase()
        var arroba = email.lastIndexOf('@')
        if (arroba < 0) continue
        var domUsuario = email.slice(arroba + 1)
        if (!dominiosCri[domUsuario]) continue

        var jaVinculado = String(u.getString('partner_company') || '')
        if (jaVinculado === empC.id) {
          vinculadosCri++
          continue
        }

        var tierUsuario = String(u.getString('plan_tier') || '').toLowerCase()
        var fimUsuario = String(u.getString('contract_end_date') || '')
          .trim()
          .slice(0, 10)
        var jaAtivo = fimUsuario !== '' && fimUsuario >= hojeCri
        if (jaAtivo && tierUsuario === 'ouro') continue // Ouro vigente: nunca desce
        if (jaAtivo && empC.getString('plan_tier') !== 'ouro' && fimUsuario > contratoCri) continue

        if (seatsCri > 0 && vinculadosCri >= seatsCri) {
          enviarAvisoVagasCri(empC, { nome: String(u.getString('name') || ''), email: email })
          continue
        }

        u.set('partner_company', empC.id)
        u.set('plan_tier', String(empC.getString('plan_tier') || 'prata'))
        u.set('contract_end_date', contratoCri)
        $app.saveNoValidate(u)
        limparCacheDeCri(u.id)
        vinculadosCri++
        liberadosCri++
      }
      if (pgCri.length < 200) break
      offCri += 200
    }

    if (liberadosCri > 0) {
      $app.logger().info('[empresas] liberados na criação=' + liberadosCri + ' empresa=' + empC.id)
    }
  } catch (errCri) {
    console.error('[empresas] falha na liberação na criação: ' + (errCri && errCri.message))
  }

  return e.next()
}, 'partner_companies')
