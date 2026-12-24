// ---------------------------------------------------------------------------
// certificados_admin.js — emissão do CERTIFICADO pelo ADMIN em nome do aluno
// (rodada 1, só backend). A rota do aluno (certificados.js) fica intocada.
//
//   GET  /backend/v1/admin/certificados/alunos?course=   (só admin)
//        → lista de alunos com ≥ 1 lesson_completion em aulas do curso, com
//          user_id, name, email, aulas_concluidas/total, avaliacoes_feitas/
//          total, apto (MESMA regra da rota do aluno) e certificado (id+code
//          se já existir para o par, senão null).
//   POST /backend/v1/admin/certificados/emitir  { user_id, course_id,
//          student_name, cpf, forcar, observacao }   (só admin)
//        → validações idênticas à rota do aluno (nome ≥ 2 palavras, CPF com o
//          MESMO validador do create_payment); idempotente (par user+course
//          existente devolve ja_emitido true); sem aptidão exige forcar=true
//          senão 400 com contagens; grava code ESST-XXXXX único checado em
//          memória + snapshot de título/carga/professores, com user = aluno,
//          issued_by = admin, admin_note = observacao; envia o MESMO e-mail
//          Brevo ao aluno (falha não bloqueia) e grava email_logs tipo
//          certificate.
//
// Padrões do projeto: sem imports; lógica INLINE nos callbacks (declarações
// top-level são invisíveis dentro de callbacks na JSVM); findRecordsByFilter
// (findFirst lança "sql: no rows"); filtro sem texto acentuado, comparando
// texto em memória; contagem sempre findRecordsByFilter + loop em memória
// (nunca newQuery COUNT/SUM).
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/admin/certificados/alunos',
  (e) => {
    var auth = e.auth
    if (!auth || !auth.id || String(auth.getString('role') || '') !== 'admin') {
      return e.json(403, { error: 'Acesso restrito a administradores.' })
    }
    var courseId = String(e.requestInfo().query.course || '').trim()
    if (!courseId) {
      return e.json(400, { error: 'Curso não informado.' })
    }
    try {
      $app.findRecordById('courses', courseId)
    } catch (errC) {
      return e.json(404, { error: 'Curso não encontrado.' })
    }

    // ---------- Aulas do curso (IDs em memória) ----------
    var modulos = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
      c: courseId,
    })
    var idsAulas = {}
    var totalAulas = 0
    for (var m = 0; m < modulos.length; m++) {
      var aulas = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
        m: modulos[m].id,
      })
      for (var a = 0; a < aulas.length; a++) {
        if (!idsAulas[aulas[a].id]) {
          idsAulas[aulas[a].id] = 1
          totalAulas++
        }
      }
    }

    // ---------- Quizzes do curso (IDs em memória) ----------
    var quizzesCurso = []
    for (var mq = 0; mq < modulos.length; mq++) {
      var qs = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
        m: modulos[mq].id,
      })
      for (var q = 0; q < qs.length; q++) quizzesCurso.push(qs[q].id)
    }

    // ---------- Alunos com ≥ 1 conclusão em aula do curso ----------
    // lesson_completions de TODOS os usuários (limite alto) + filtro em
    // memória (evita depender de filtro composto e conta por usuário).
    var todasComps = $app.findRecordsByFilter('lesson_completions', 'id != ""', '', 50000, 0)
    var concluidasPorUser = {} // user_id → { lesson_id: 1 }
    for (var tc = 0; tc < todasComps.length; tc++) {
      var lessonId = String(todasComps[tc].getString('lesson') || '')
      if (!idsAulas[lessonId]) continue
      var uidC = todasComps[tc].getString('user')
      if (!concluidasPorUser[uidC]) concluidasPorUser[uidC] = {}
      concluidasPorUser[uidC][lessonId] = 1
    }

    var lista = []
    for (var userId in concluidasPorUser) {
      var aluno = null
      try {
        aluno = $app.findRecordById('users', userId)
      } catch (errU) {
        continue
      }
      var concluidas = 0
      var mapa = concluidasPorUser[userId]
      for (var lid in mapa) concluidas++

      var tentativas = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
        u: userId,
      })
      var feitos = {}
      for (var t = 0; t < tentativas.length; t++) feitos[tentativas[t].getString('quiz')] = 1
      var feitas = 0
      for (var qf = 0; qf < quizzesCurso.length; qf++) {
        if (feitos[quizzesCurso[qf]]) feitas++
      }
      var apto =
        totalAulas > 0 &&
        concluidas === totalAulas &&
        quizzesCurso.length > 0 &&
        feitas === quizzesCurso.length

      var cert = null
      try {
        var certs = $app.findRecordsByFilter(
          'certificates',
          'user = {:u} && course = {:c}',
          '-created',
          1,
          0,
          { u: userId, c: courseId },
        )
        if (certs.length > 0) {
          cert = { id: certs[0].id, code: certs[0].getString('code') }
        }
      } catch (_) {}

      lista.push({
        user_id: userId,
        name: String(aluno.getString('name') || ''),
        email: String(aluno.getString('email') || ''),
        aulas_concluidas: concluidas,
        aulas_total: totalAulas,
        avaliacoes_feitas: feitas,
        avaliacoes_total: quizzesCurso.length,
        apto: apto,
        certificado: cert,
      })
    }

    return e.json(200, { alunos: lista })
  },
  'auth',
)

routerAdd(
  'POST',
  '/backend/v1/admin/certificados/emitir',
  (e) => {
    var auth = e.auth
    if (!auth || !auth.id || String(auth.getString('role') || '') !== 'admin') {
      return e.json(403, { error: 'Acesso restrito a administradores.' })
    }
    var body = e.requestInfo().body
    var userId = String(body.user_id || '').trim()
    var courseId = String(body.course_id || '').trim()
    var nome = String(body.student_name || '').trim()
    var cpfBruto = String(body.cpf || '').trim()
    var forcar = body.forcar === true || body.forcar === 'true'
    var observacao = String(body.observacao || '').trim()

    if (!userId) return e.json(400, { error: 'Aluno não informado.' })
    if (!courseId) return e.json(400, { error: 'Curso não informado.' })
    if (!nome) return e.json(400, { error: 'Informe o nome completo para o certificado.' })

    // ---------- Nome com pelo menos 2 palavras (igual rota do aluno) ----------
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

    // ---------- Registros ----------
    var aluno = null
    try {
      aluno = $app.findRecordById('users', userId)
    } catch (errA) {
      return e.json(404, { error: 'Aluno não encontrado.' })
    }
    var curso = null
    try {
      curso = $app.findRecordById('courses', courseId)
    } catch (errC) {
      return e.json(404, { error: 'Curso não encontrado.' })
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
        { u: userId, c: courseId },
      )
      if (listaC.length > 0) existente = listaC[0]
    } catch (_) {}
    if (existente) {
      return e.json(200, {
        certificado_id: existente.id,
        code: existente.getString('code'),
        ja_emitido: true,
        email_enviado: false,
      })
    }

    // ---------- Aptidão (MESMA lógica da rota do aluno) ----------
    var modulos = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
      c: courseId,
    })
    var idsAulas = []
    for (var m = 0; m < modulos.length; m++) {
      var aulas = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
        m: modulos[m].id,
      })
      for (var a = 0; a < aulas.length; a++) idsAulas.push(aulas[a].id)
    }
    var aulasTotal = idsAulas.length
    var comps = $app.findRecordsByFilter('lesson_completions', 'user = {:u}', '', 2000, 0, {
      u: userId,
    })
    var idsConcl = {}
    for (var c = 0; c < comps.length; c++) idsConcl[comps[c].getString('lesson')] = 1
    var aulasConcluidas = 0
    for (var ia = 0; ia < aulasTotal; ia++) {
      if (idsConcl[idsAulas[ia]]) aulasConcluidas++
    }
    var quizzesCurso = []
    for (var mq = 0; mq < modulos.length; mq++) {
      var qs = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
        m: modulos[mq].id,
      })
      for (var q = 0; q < qs.length; q++) quizzesCurso.push(qs[q].id)
    }
    var avaliacoesTotal = quizzesCurso.length
    var tentativas = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
      u: userId,
    })
    var feitos = {}
    for (var t = 0; t < tentativas.length; t++) feitos[tentativas[t].getString('quiz')] = 1
    var avaliacoesFeitas = 0
    for (var qf = 0; qf < quizzesCurso.length; qf++) {
      if (feitos[quizzesCurso[qf]]) avaliacoesFeitas++
    }
    var apto =
      aulasTotal > 0 &&
      aulasConcluidas === aulasTotal &&
      avaliacoesTotal > 0 &&
      avaliacoesFeitas === avaliacoesTotal
    if (!apto && !forcar) {
      return e.json(400, {
        error:
          'Aluno ainda não está apto: concluiu ' +
          aulasConcluidas +
          '/' +
          aulasTotal +
          ' aulas e respondeu ' +
          avaliacoesFeitas +
          '/' +
          avaliacoesTotal +
          ' avaliações. Marque "forcar" para emitir mesmo assim.',
        aulas_concluidas: aulasConcluidas,
        aulas_total: aulasTotal,
        avaliacoes_feitas: avaliacoesFeitas,
        avaliacoes_total: avaliacoesTotal,
      })
    }

    // ---------- Snapshot: título, carga horária e professores ----------
    var tituloCurso = String(curso.getString('title') || '')
    var carga = String(curso.getString('workload') || '')
    var instrIds = curso.getStringSlice('instructors')
    var nomes = []
    for (var k = 0; k < instrIds.length; k++) {
      try {
        var prof = $app.findRecordById('instructors', instrIds[k])
        var nm = String(prof.getString('name') || '').trim()
        if (nm) nomes.push(nm)
      } catch (_) {}
    }
    var nomesProfessores = nomes.join(', ')

    // ---------- Code único (checado em memória sobre os existentes) ----------
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    var codigosExistentes = {}
    try {
      var todosCod = $app.findRecordsByFilter('certificates', 'id != ""', '', 3000, 0)
      for (var tcod = 0; tcod < todosCod.length; tcod++)
        codigosExistentes[todosCod[tcod].getString('code')] = 1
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

    // ---------- Grava o certificado (user = aluno, issued_by = admin) ----------
    var colCerts = $app.findCollectionByNameOrId('certificates')
    var novo = new Record(colCerts)
    novo.set('user', userId)
    novo.set('course', courseId)
    novo.set('code', code)
    novo.set('student_name', nome)
    novo.set('cpf', cpfFormatado)
    novo.set('workload', carga)
    novo.set('course_title', tituloCurso)
    novo.set('instructors_names', nomesProfessores)
    novo.set('issued_at', new Date().toISOString())
    novo.set('issued_by', auth.id)
    novo.set('admin_note', observacao)
    try {
      $app.save(novo)
    } catch (errSave) {
      console.error(
        '[certificados_admin] falha ao salvar: ' +
          (errSave && errSave.message ? errSave.message : errSave),
      )
      return e.json(500, { error: 'Falha ao emitir o certificado. Tente novamente.' })
    }

    // ---------- E-mail Brevo para o ALUNO (falha NÃO bloqueia) ----------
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
      '</strong> e seu certificado já está disponível.</p>' +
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
    var emailAluno = String(aluno.getString('email') || '')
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
      recLog.set('user', userId)
      $app.save(recLog)
    } catch (lgErr) {
      console.error(
        '[certificados_admin] falha ao gravar email_logs: ' +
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
  'auth',
)
