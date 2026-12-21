// ---------------------------------------------------------------------------
// partner_companies_update.js — EMPRESAS PARCEIRAS: fluxo de UPDATE.
//
// Coleção "partner_companies" (migração 0214): name, domains (csv minúsculo
// sem @), plan_tier (prata|ouro), contract_end_date, seats (0 = ilimitado),
// active, notes. Em users: partner_company (relation opcional).
//
// Este arquivo cobre o UPDATE:
//   1. Validação (mesma do create): nome obrigatório, tier prata|ouro,
//      seats >= 0 e domínios normalizados — domínio pessoal RECUSADO com
//      erro em português.
//   2. Renovação de contrato: quando contract_end_date muda, a NOVA data vai
//      para todos os vinculados (sem rebaixar quem tem data MAIOR individual).
//   3. Liberação na edição: usuários JÁ confirmados do domínio entram no plano
//      da empresa quando a empresa é ativada/ganha contrato vigente — respeita
//      seats, nunca rebaixa e dispara o aviso de vagas lotadas.
//
// REGRAS JSVM: NADA de declarações top-level referenciadas dentro dos
// callbacks — toda a lógica vive INLINE. Contagem de vinculados SEMPRE em
// memória (findRecordsByFilter + loop manual) — newQuery com COUNT/SUM dá
// panic que atravessa try/catch e mata o handler.
// ---------------------------------------------------------------------------

// --- UPDATE: validação + renovação + liberação ---
onRecordUpdateRequest((e) => {
  var rec = e.record
  if (!rec) return e.next()
  try {
    if (rec.collection().name !== 'partner_companies') return e.next()
  } catch (_) {
    return e.next()
  }

  function uDominiosValidos(raw) {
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

  var nome = String(rec.getString('name') || '').trim()
  if (!nome) return e.badRequestError('O nome da empresa é obrigatório.')
  rec.set('name', nome)

  var tier = String(rec.getString('plan_tier') || '').toLowerCase()
  if (tier !== 'prata' && tier !== 'ouro') {
    return e.badRequestError('Plano da empresa inválido (use prata ou ouro).')
  }
  rec.set('plan_tier', tier)

  var seats = Math.floor(Number(rec.getFloat('seats') || 0))
  if (isNaN(seats) || seats < 0) seats = 0
  rec.set('seats', seats)

  var dom = uDominiosValidos(rec.getString('domains'))
  if (dom.erro) return e.badRequestError(dom.erro)
  rec.set('domains', dom.lista || '')

  // Renovação de contrato: a NOVA data vai para todos os vinculados, sem
  // rebaixar quem tem data MAIOR individual. Feito ANTES do save (aqui o
  // registro já traz o novo valor); gravação com privilégio de admin.
  var novaData = String(rec.getString('contract_end_date') || '')
    .trim()
    .slice(0, 10)
  var antigaData = ''
  try {
    antigaData = String(rec.original().getString('contract_end_date') || '')
      .trim()
      .slice(0, 10)
  } catch (_) {}
  if (novaData !== '' && novaData !== antigaData) {
    var off = 0
    for (;;) {
      var pg = null
      try {
        pg = $app.findRecordsByFilter('users', 'partner_company = {:emp}', '-created', 200, off, {
          emp: rec.id,
        })
      } catch (fErr) {
        pg = null
      }
      if (!pg || !pg.length) break
      for (var i = 0; i < pg.length; i++) {
        var u = pg[i]
        var fimU = String(u.getString('contract_end_date') || '')
          .trim()
          .slice(0, 10)
        if (fimU !== '' && fimU > novaData) continue // data individual maior: mantém
        u.set('contract_end_date', novaData)
        $app.saveNoValidate(u)
      }
      if (pg.length < 200) break
      off += 200
    }
    console.log('[empresas] contrato renovado empresa=' + rec.id + ' nova_data=' + novaData)
  }

  return e.next()
}, 'partner_companies')

// --- UPDATE (depois de salvo): liberação dos confirmados do domínio ---
onRecordAfterUpdateSuccess((e) => {
  var emp = e.record
  if (!emp) return e.next()
  try {
    if (emp.collection().name !== 'partner_companies') return e.next()
  } catch (_) {
    return e.next()
  }

  var apiKey = ($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()

  function hojeYmd() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }

  function domEmpresa(empresa) {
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

  function limparCacheDe(userId) {
    try {
      $app.store().remove('access:' + userId)
    } catch (_) {}
  }

  // Aviso de vagas lotadas: UM e-mail por usuário que ficou no Free (Brevo +
  // registro em email_logs, mesmo padrão dos outros e-mails transacionais).
  function enviarAvisoVagas(empresa, funcionario) {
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
    if (apiKey) {
      try {
        var res = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: {
            'api-key': apiKey,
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
    if (!emp.getBool('active')) return e.next()
    var hoje = hojeYmd()
    var contrato = String(emp.getString('contract_end_date') || '')
      .trim()
      .slice(0, 10)
    if (!contrato || contrato < hoje) return e.next() // contrato vencido/vazio: nada a liberar

    // Liberação só faz sentido quando a empresa ESTAVA fora das condições de
    // liberação antes do update (ativação, contrato renovado, domínio novo) —
    // evita varrer a base de usuários em qualquer edição de nota.
    var antiga = null
    try {
      antiga = emp.original()
    } catch (_) {}
    if (antiga) {
      var antesAtiva = false
      try {
        antesAtiva = antiga.getBool('active')
      } catch (_) {}
      var antesContrato = String(antiga.getString('contract_end_date') || '')
        .trim()
        .slice(0, 10)
      var antesDom = String(antiga.getString('domains') || '').toLowerCase()
      var antesTier = String(antiga.getString('plan_tier') || '').toLowerCase()
      var contratoVigia = antesContrato !== '' && antesContrato >= hoje
      if (
        antesAtiva &&
        contratoVigia &&
        antesDom === String(emp.getString('domains') || '').toLowerCase() &&
        antesTier === String(emp.getString('plan_tier') || '').toLowerCase()
      ) {
        return e.next() // nada que habilite liberação mudou
      }
    }

    var dominios = domEmpresa(emp)
    var chaves = Object.keys(dominios)
    if (!chaves.length) return e.next()

    var seats = Math.floor(Number(emp.getFloat('seats') || 0))
    var vinculados = 0
    var liberados = 0

    var off = 0
    for (;;) {
      var pg = $app.findRecordsByFilter('users', 'verified = true', '-created', 200, off)
      if (!pg || !pg.length) break
      for (var i = 0; i < pg.length; i++) {
        var u = pg[i]
        var email = String(u.getString('email') || '').toLowerCase()
        var arroba = email.lastIndexOf('@')
        if (arroba < 0) continue
        var domUsuario = email.slice(arroba + 1)
        if (!dominios[domUsuario]) continue

        var jaVinculado = String(u.getString('partner_company') || '')
        if (jaVinculado === emp.id) {
          vinculados++
          continue
        }

        var tierUsuario = String(u.getString('plan_tier') || '').toLowerCase()
        var fimUsuario = String(u.getString('contract_end_date') || '')
          .trim()
          .slice(0, 10)
        var jaAtivo = fimUsuario !== '' && fimUsuario >= hoje
        if (jaAtivo && tierUsuario === 'ouro') continue // Ouro vigente: nunca desce
        if (jaAtivo && emp.getString('plan_tier') !== 'ouro' && fimUsuario > contrato) continue

        if (seats > 0 && vinculados >= seats) {
          enviarAvisoVagas(emp, { nome: String(u.getString('name') || ''), email: email })
          continue
        }

        u.set('partner_company', emp.id)
        u.set('plan_tier', String(emp.getString('plan_tier') || 'prata'))
        u.set('contract_end_date', contrato)
        $app.saveNoValidate(u)
        limparCacheDe(u.id)
        vinculados++
        liberados++
      }
      if (pg.length < 200) break
      off += 200
    }

    if (liberados > 0) {
      $app.logger().info('[empresas] liberados=' + liberados + ' empresa=' + emp.id)
    }
  } catch (err) {
    console.error('[empresas] falha na liberação em edição: ' + (err && err.message))
  }

  return e.next()
}, 'partner_companies')
