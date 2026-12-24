// ---------------------------------------------------------------------------
// certificados.js — rotas do CERTIFICADO DO CURSO (Passo 1, só backend).
//
//   GET  /backend/v1/certificados/status?course=  (logado)
//        → { aulas_total, aulas_concluidas, avaliacoes_total,
//            avaliacoes_feitas, apto, certificado_id? }
//   POST /backend/v1/certificados/emitir { course_id, student_name, cpf }
//        → valida aptidão, CPF (MESMO validador de create_payment) e nome
//          com ≥ 2 palavras; idempotente; snapshot de título/carga/nome dos
//          professores; code único ESST-XXXXX checado em memória; e-mail
//          Brevo "Seu certificado está pronto — {curso}" com log tipo
//          certificate. Falha de e-mail NÃO bloqueia a emissão.
//
// Elegibilidade: TODAS as aulas do curso concluídas (lesson_completions) E
// todo quiz dos módulos do curso com ao menos uma tentativa do usuário
// (quiz_attempts) — sem nota mínima. Acesso: MESMO critério do access_guard
// (is_free, plano ouro/prata vigente, partner_company).
//
// Padrões do projeto: sem imports; lógica INLINE nos callbacks (JSVM);
// findRecordsByFilter (findFirst lança "sql: no rows"); filtro sem texto
// acentuado; contagem com findRecordsByFilter + loop em memória (nunca
// newQuery COUNT/SUM); middleware de autenticação SEMPRE $apis.requireAuth()
// (a string 'auth' derruba a rota com "ReferenceError: auth is not
// defined"); erros internos devolvem 500 com a mensagem REAL em error.
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/certificados/status',
  (e) => {
    var auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Faça login para ver seu progresso do certificado.' })
    }
    var courseId = String(e.requestInfo().query.course || '').trim()
    if (!courseId) {
      return e.json(400, { error: 'Curso não informado.' })
    }

    var curso = null
    try {
      curso = $app.findRecordById('courses', courseId)
    } catch (errC) {
      return e.json(404, { error: 'Curso não encontrado.' })
    }

    // ---------- Guard de acesso: MESMO critério do access_guard ----------
    // (is_free, Ouro, Prata vigente, empresa parceira vigente).
    var fusoBr = -3 * 60 * 60 * 1000
    var hoje = new Date(Date.now() + fusoBr).toISOString().slice(0, 10)
    var temAcesso = false
    if (curso.getBool('is_free')) {
      temAcesso = true
    } else {
      var tier = String(auth.getString('plan_tier') || '').toLowerCase()
      var fim = String(auth.getString('contract_end_date') || '')
        .trim()
        .slice(0, 10)
      var ativo = fim !== '' && fim >= hoje
      if (tier === 'ouro' && (ativo || fim === '')) temAcesso = true
      else if (tier === 'prata' && ativo) temAcesso = true
      else if (tier === 'free' || tier === '') temAcesso = false
      if (!temAcesso) {
        var partnerId = String(auth.getString('partner_company') || '')
        if (partnerId) {
          try {
            var emp = $app.findRecordById('partner_companies', partnerId)
            var fimEmp = String(emp.getString('contract_end_date') || '')
              .trim()
              .slice(0, 10)
            if (emp.getBool('active') && fimEmp !== '' && fimEmp >= hoje) temAcesso = true
          } catch (_) {}
        }
      }
      // Admin tem acesso a tudo (padrão do access_guard).
      if (!temAcesso && String(auth.getString('role') || '') === 'admin') temAcesso = true
    }

    if (!temAcesso) {
      return e.json(403, { error: 'Você não tem acesso a este curso.' })
    }

    // ---------- Contagens (sempre em memória) ----------
    var aulasTotal = 0
    var aulasConcluidas = 0
    var avaliacoesTotal = 0
    var avaliacoesFeitas = 0

    var modulos = []
    try {
      modulos = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
        c: courseId,
      })
    } catch (errM) {
      return e.json(500, { error: 'modules: ' + (errM && errM.message ? errM.message : errM) })
    }

    // IDs de aulas por módulo (busca por módulo, compara em memória).
    var idsAulas = []
    for (var m = 0; m < modulos.length; m++) {
      try {
        var aulas = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
          m: modulos[m].id,
        })
        for (var a = 0; a < aulas.length; a++) idsAulas.push(aulas[a].id)
      } catch (errL) {
        return e.json(500, { error: 'lessons: ' + (errL && errL.message ? errL.message : errL) })
      }
    }
    aulasTotal = idsAulas.length

    try {
      var comps = $app.findRecordsByFilter('lesson_completions', 'user = {:u}', '', 2000, 0, {
        u: auth.id,
      })
      var idsConcluidas = {}
      for (var c = 0; c < comps.length; c++) idsConcluidas[comps[c].getString('lesson')] = 1
      for (var ia = 0; ia < aulasTotal; ia++) {
        if (idsConcluidas[idsAulas[ia]]) aulasConcluidas++
      }
    } catch (errP) {
      return e.json(500, {
        error: 'lesson_completions: ' + (errP && errP.message ? errP.message : errP),
      })
    }

    // Quizzes do curso: quizzes cujo módulo pertence ao curso.
    var quizzesCurso = []
    for (var mq = 0; mq < modulos.length; mq++) {
      try {
        var qs = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
          m: modulos[mq].id,
        })
        for (var q = 0; q < qs.length; q++) quizzesCurso.push(qs[q].id)
      } catch (errQ) {
        return e.json(500, { error: 'quizzes: ' + (errQ && errQ.message ? errQ.message : errQ) })
      }
    }
    avaliacoesTotal = quizzesCurso.length

    try {
      var tentativas = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
        u: auth.id,
      })
      var quizzesFeitos = {}
      for (var t = 0; t < tentativas.length; t++) quizzesFeitos[tentativas[t].getString('quiz')] = 1
      for (var qf = 0; qf < quizzesCurso.length; qf++) {
        if (quizzesFeitos[quizzesCurso[qf]]) avaliacoesFeitas++
      }
    } catch (errT) {
      return e.json(500, {
        error: 'quiz_attempts: ' + (errT && errT.message ? errT.message : errT),
      })
    }

    var apto =
      aulasTotal > 0 &&
      aulasConcluidas === aulasTotal &&
      avaliacoesTotal > 0 &&
      avaliacoesFeitas === avaliacoesTotal

    // Certificado já emitido para este par (usuário, curso)?
    var certId = ''
    try {
      var certs = $app.findRecordsByFilter(
        'certificates',
        'user = {:u} && course = {:c}',
        '-created',
        1,
        0,
        { u: auth.id, c: courseId },
      )
      if (certs.length > 0) certId = certs[0].id
    } catch (_) {}

    return e.json(200, {
      aulas_total: aulasTotal,
      aulas_concluidas: aulasConcluidas,
      avaliacoes_total: avaliacoesTotal,
      avaliacoes_feitas: avaliacoesFeitas,
      apto: apto,
      certificado_id: certId,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/certificados/emitir',
  (e) => {
    var auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Faça login para emitir seu certificado.' })
    }
    var body = e.requestInfo().body
    var courseId = String(body.course_id || '').trim()
    var nome = String(body.student_name || '').trim()
    var cpfBruto = String(body.cpf || '').trim()
    if (!courseId) return e.json(400, { error: 'Curso não informado.' })
    if (!nome) return e.json(400, { error: 'Informe o nome completo para o certificado.' })

    // ---------- Nome com pelo menos 2 palavras ----------
    var palavras = nome.split(/\s+/)
    var reais = []
    for (var p = 0; p < palavras.length; p++) {
      if (palavras[p].replace(/[^\p{L}\p{N}]/gu, '').length > 0) reais.push(palavras[p])
    }
    if (reais.length < 2) {
      return e.json(400, { error: 'Informe o nome completo (pelo menos duas palavras).' })
    }

    // ---------- CPF: MESMO validador do create_payment ----------
    var soDigitos = cpfBruto.replace(/\D/g, '')
    if (!soDigitos || soDigitos.length !== 11) {
      return e.json(400, { error: 'CPF inválido: deve conter 11 dígitos.' })
    }
    if (/^(\d)\1{10}$/.test(soDigitos)) {
      return e.json(400, { error: 'CPF inválido.' })
    }
    var soma = 0
    for (var i = 0; i < 9; i++) soma += parseInt(soDigitos.charAt(i), 10) * (10 - i)
    var dv1 = (soma * 10) % 11
    if (dv1 === 10) dv1 = 0
    if (dv1 !== parseInt(soDigitos.charAt(9), 10)) {
      return e.json(400, { error: 'CPF inválido: dígitos verificadores não conferem.' })
    }
    var soma2 = 0
    for (var j = 0; j < 10; j++) soma2 += parseInt(soDigitos.charAt(j), 10) * (11 - j)
    var dv2 = (soma2 * 10) % 11
    if (dv2 === 10) dv2 = 0
    if (dv2 !== parseInt(soDigitos.charAt(10), 10)) {
      return e.json(400, { error: 'CPF inválido: dígitos verificadores não conferem.' })
    }
    var cpfFormatado =
      soDigitos.slice(0, 3) +
      '.' +
      soDigitos.slice(3, 6) +
      '.' +
      soDigitos.slice(6, 9) +
      '-' +
      soDigitos.slice(9)

    // ---------- Guard de acesso: MESMO critério do access_guard ----------
    var curso = null
    try {
      curso = $app.findRecordById('courses', courseId)
    } catch (errC) {
      return e.json(404, { error: 'Curso não encontrado.' })
    }
    var fusoBr2 = -3 * 60 * 60 * 1000
    var hoje2 = new Date(Date.now() + fusoBr2).toISOString().slice(0, 10)
    var temAcesso2 = false
    if (curso.getBool('is_free')) {
      temAcesso2 = true
    } else {
      var tier2 = String(auth.getString('plan_tier') || '').toLowerCase()
      var fim2 = String(auth.getString('contract_end_date') || '')
        .trim()
        .slice(0, 10)
      var ativo2 = fim2 !== '' && fim2 >= hoje2
      if (tier2 === 'ouro' && (ativo2 || fim2 === '')) temAcesso2 = true
      else if (tier2 === 'prata' && ativo2) temAcesso2 = true
      if (!temAcesso2) {
        var partnerId2 = String(auth.getString('partner_company') || '')
        if (partnerId2) {
          try {
            var emp2 = $app.findRecordById('partner_companies', partnerId2)
            var fimEmp2 = String(emp2.getString('contract_end_date') || '')
              .trim()
              .slice(0, 10)
            if (emp2.getBool('active') && fimEmp2 !== '' && fimEmp2 >= hoje2) temAcesso2 = true
          } catch (_) {}
        }
      }
      if (!temAcesso2 && String(auth.getString('role') || '') === 'admin') temAcesso2 = true
    }
    if (!temAcesso2) {
      return e.json(403, { error: 'Você não tem acesso a este curso.' })
    }

    // ---------- Idempotência: já existe certificado deste par? ----------
    var existente = null
    try {
      var listaC = $app.findRecordsByFilter(
        'certificates',
        'user = {:u} && course = {:c}',
        '-created',
        1,
        0,
        { u: auth.id, c: courseId },
      )
      if (listaC.length > 0) existente = listaC[0]
    } catch (_) {}
    if (existente) {
      return e.json(200, {
        certificado_id: existente.id,
        code: existente.getString('code'),
        ja_emitido: true,
      })
    }

    // ---------- Aptidão (MESMA lógica da rota status) ----------
    var aulasTotal = 0
    var aulasConcluidas = 0
    var avaliacoesTotal = 0
    var avaliacoesFeitas = 0
    var modulos2 = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
      c: courseId,
    })
    var idsAulas2 = []
    for (var m2 = 0; m2 < modulos2.length; m2++) {
      var aulas2 = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
        m: modulos2[m2].id,
      })
      for (var a2 = 0; a2 < aulas2.length; a2++) idsAulas2.push(aulas2[a2].id)
    }
    aulasTotal = idsAulas2.length
    var comps2 = $app.findRecordsByFilter('lesson_completions', 'user = {:u}', '', 2000, 0, {
      u: auth.id,
    })
    var idsConcl = {}
    for (var c2 = 0; c2 < comps2.length; c2++) idsConcl[comps2[c2].getString('lesson')] = 1
    for (var ia2 = 0; ia2 < aulasTotal; ia2++) {
      if (idsConcl[idsAulas2[ia2]]) aulasConcluidas++
    }
    var quizzesCurso2 = []
    for (var mq2 = 0; mq2 < modulos2.length; mq2++) {
      var qs2 = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
        m: modulos2[mq2].id,
      })
      for (var q2 = 0; q2 < qs2.length; q2++) quizzesCurso2.push(qs2[q2].id)
    }
    avaliacoesTotal = quizzesCurso2.length
    var tentativas2 = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
      u: auth.id,
    })
    var feitos2 = {}
    for (var t2 = 0; t2 < tentativas2.length; t2++) feitos2[tentativas2[t2].getString('quiz')] = 1
    for (var qf2 = 0; qf2 < quizzesCurso2.length; qf2++) {
      if (feitos2[quizzesCurso2[qf2]]) avaliacoesFeitas++
    }
    var apto2 =
      aulasTotal > 0 &&
      aulasConcluidas === aulasTotal &&
      avaliacoesTotal > 0 &&
      avaliacoesFeitas === avaliacoesTotal
    if (!apto2) {
      return e.json(400, {
        error:
          'Você ainda não está apto: conclua todas as aulas (' +
          aulasConcluidas +
          '/' +
          aulasTotal +
          ') e responda todas as avaliações (' +
          avaliacoesFeitas +
          '/' +
          avaliacoesTotal +
          ').',
      })
    }

    // ---------- Snapshot: título, carga horária e professores ----------
    var tituloCurso = String(curso.getString('title') || '')
    var carga = String(curso.getString('workload') || '')
    var nomesProfessores = ''
    var instrIds = curso.getStringSlice('instructors')
    var nomes = []
    for (var k = 0; k < instrIds.length; k++) {
      try {
        var prof = $app.findRecordById('instructors', instrIds[k])
        var nm = String(prof.getString('name') || '').trim()
        if (nm) nomes.push(nm)
      } catch (_) {}
    }
    nomesProfessores = nomes.join(', ')

    // ---------- Code único (checado em memória sobre os existentes) ----------
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    var codigosExistentes = {}
    try {
      var todosCod = $app.findRecordsByFilter('certificates', 'id != ""', '', 3000, 0)
      for (var tc = 0; tc < todosCod.length; tc++)
        codigosExistentes[todosCod[tc].getString('code')] = 1
    } catch (_) {}
    var code = ''
    for (var tent = 0; tent < 30; tent++) {
      var cand = 'ESST-'
      for (var ch = 0; ch < 5; ch++) cand += chars.charAt(Math.floor(Math.random() * chars.length))
      if (!codigosExistentes[cand]) {
        code = cand
        break
      }
    }
    if (!code) {
      return e.json(500, {
        error: 'Não foi possível gerar o código do certificado. Tente novamente.',
      })
    }

    // ---------- Grava o certificado ----------
    var colCerts = $app.findCollectionByNameOrId('certificates')
    var novo = new Record(colCerts)
    novo.set('user', auth.id)
    novo.set('course', courseId)
    novo.set('code', code)
    novo.set('student_name', nome)
    novo.set('cpf', cpfFormatado)
    novo.set('workload', carga)
    novo.set('course_title', tituloCurso)
    novo.set('instructors_names', nomesProfessores)
    novo.set('issued_at', new Date().toISOString())
    try {
      $app.save(novo)
    } catch (errSave) {
      console.error(
        '[certificados] falha ao salvar: ' +
          (errSave && errSave.message ? errSave.message : errSave),
      )
      return e.json(500, {
        error:
          'Falha ao emitir o certificado: ' +
          (errSave && errSave.message ? errSave.message : errSave),
      })
    }

    // ---------- E-mail Brevo (falha NÃO bloqueia) ----------
    var primeiroNome = reais[0]
    var htmlEmail =
      '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8" /></head><body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">' +
      '<div style="padding:32px 12px;"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
      '<div style="height:6px;background-color:#E8792B;font-size:0;line-height:0;">&nbsp;</div>' +
      '<div style="padding:28px 40px;">' +
      '<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#0f172a;">Seja bem-vindo à Educação SST, ' +
      primeiroNome +
      '!</h1>' +
      '<p style="margin:0 0 16px;font-size:16px;line-height:26px;color:#334155;">Parabéns! Você concluiu o curso <strong>' +
      tituloCurso +
      '</strong> e já pode emitir seu certificado.</p>' +
      '<p style="margin:0 0 24px;font-size:16px;line-height:26px;color:#334155;">Código do certificado: <strong>' +
      code +
      '</strong></p>' +
      '<a href="https://www.educacaosst.com.br/plataforma/certificados/' +
      novo.id +
      '" style="display:inline-block;background-color:#E8792B;color:#ffffff;text-decoration:none;font-size:16px;line-height:24px;font-weight:bold;padding:14px 28px;border-radius:8px;">Ver meu certificado</a>' +
      '<p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#64748b;">Se o botão não funcionar, copie e cole este endereço no navegador: https://www.educacaosst.com.br/plataforma/certificados/' +
      novo.id +
      '</p>' +
      '</div></div></div></body></html>'
    var apiKey = ($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
    var emailOk = false
    var emailErro = ''
    var emailAluno = String(auth.getString('email') || '')
    if (apiKey && emailAluno) {
      try {
        var resEmail = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
            to: [{ email: emailAluno, name: nome }],
            subject: 'Seu certificado está pronto — ' + tituloCurso,
            htmlContent: htmlEmail,
          }),
          timeout: 20,
        })
        emailOk = resEmail.statusCode >= 200 && resEmail.statusCode < 300
        if (!emailOk) emailErro = 'Brevo HTTP ' + resEmail.statusCode
      } catch (errEmail) {
        emailErro = errEmail && errEmail.message ? errEmail.message : 'erro desconhecido'
      }
    } else if (!emailAluno) {
      emailErro = 'usuário sem e-mail'
    } else {
      emailErro = 'BREVO_API_KEY ausente'
    }

    // ---------- Log de E-mails, tipo certificate ----------
    try {
      var colLog = $app.findCollectionByNameOrId('email_logs')
      var recLog = new Record(colLog)
      recLog.set('recipient_email', emailAluno)
      recLog.set('recipient_name', nome)
      recLog.set('email_type', 'certificate')
      recLog.set('sent', emailOk)
      if (emailOk) recLog.set('sent_at', new Date().toISOString())
      recLog.set('error_message', emailOk ? '' : emailErro)
      recLog.set('user', auth.id)
      $app.save(recLog)
    } catch (lgErr) {
      console.error(
        '[certificados] falha ao gravar email_logs: ' +
          (lgErr && lgErr.message ? lgErr.message : lgErr),
      )
    }

    return e.json(200, {
      certificado_id: novo.id,
      code: code,
      ja_emitido: false,
      email_enviado: emailOk,
    })
  },
  $apis.requireAuth(),
)
