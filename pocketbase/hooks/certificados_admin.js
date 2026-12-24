// ---------------------------------------------------------------------------
// certificados_admin.js — emissão do CERTIFICADO pelo ADMIN em nome do aluno.
//
//   GET  /backend/v1/admin/certificados/alunos?course=[&email=]   (só admin)
//        → lista de alunos com ≥ 1 lesson_completion em aulas do curso, com
//          user_id, name, email, aulas_concluidas/total, avaliacoes_feitas/
//          total, apto (MESMA regra da rota do aluno) e certificado (id+code
//          se já existir para o par, senão null). Com &email=, inclui o
//          usuário do e-mail MESMO com 0 aulas concluídas (ou 404 se não
//          existir usuário com esse e-mail).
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
// (nunca newQuery COUNT/SUM); middleware de autenticação SEMPRE
// $apis.requireAuth() (a string 'auth' derruba a rota com
// "ReferenceError: auth is not defined"); lesson_completions global SEMPRE
// paginado de 500 em 500 (busca única de 50000 estoura); todo bloco envolto
// em try/catch devolvendo 500 com a mensagem REAL em error.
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
    var curso = null
    try {
      curso = $app.findRecordById('courses', courseId)
    } catch (errC) {
      return e.json(404, {
        error: 'Curso não encontrado: ' + (errC && errC.message ? errC.message : errC),
      })
    }

    // ---------- Aulas do curso (IDs em memória) ----------
    var modulos = []
    var idsAulas = {}
    var totalAulas = 0
    var quizzesCurso = []
    var concluidasPorUser = {} // user_id → { lesson_id: 1 }
    var lista = []

    try {
      modulos = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
        c: courseId,
      })
    } catch (errM) {
      console.error(
        '[certificados_admin/alunos] modules: ' + (errM && errM.message ? errM.message : errM),
      )
      return e.json(500, { error: 'modules: ' + (errM && errM.message ? errM.message : errM) })
    }

    // Aulas por módulo.
    for (var m = 0; m < modulos.length; m++) {
      try {
        var aulas = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
          m: modulos[m].id,
        })
        for (var a = 0; a < aulas.length; a++) {
          if (!idsAulas[aulas[a].id]) {
            idsAulas[aulas[a].id] = 1
            totalAulas++
          }
        }
      } catch (errL) {
        console.error(
          '[certificados_admin/alunos] lessons: ' + (errL && errL.message ? errL.message : errL),
        )
        return e.json(500, { error: 'lessons: ' + (errL && errL.message ? errL.message : errL) })
      }
    }

    // ---------- Quizzes do curso (IDs em memória) ----------
    for (var mq = 0; mq < modulos.length; mq++) {
      try {
        var qs = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
          m: modulos[mq].id,
        })
        for (var q = 0; q < qs.length; q++) quizzesCurso.push(qs[q].id)
      } catch (errQ) {
        console.error(
          '[certificados_admin/alunos] quizzes: ' + (errQ && errQ.message ? errQ.message : errQ),
        )
        return e.json(500, { error: 'quizzes: ' + (errQ && errQ.message ? errQ.message : errQ) })
      }
    }

    // ---------- Alunos com ≥ 1 conclusão em aula do curso ----------
    // lesson_completions de TODOS os usuários paginado de 500 em 500
    // (busca única de 50000 estoura) + filtro em memória.
    var PAGE = 500
    for (var off = 0; ; off += PAGE) {
      var lote = []
      try {
        lote = $app.findRecordsByFilter('lesson_completions', 'id != ""', '', PAGE, off)
      } catch (errP) {
        console.error(
          '[certificados_admin/alunos] lesson_completions p=' +
            off +
            ': ' +
            (errP && errP.message ? errP.message : errP),
        )
        return e.json(500, {
          error:
            'lesson_completions (offset ' +
            off +
            '): ' +
            (errP && errP.message ? errP.message : errP),
        })
      }
      if (lote.length === 0) break
      for (var tc = 0; tc < lote.length; tc++) {
        var lessonId = String(lote[tc].getString('lesson') || '')
        if (!idsAulas[lessonId]) continue
        var uidC = String(lote[tc].getString('user') || '')
        if (!concluidasPorUser[uidC]) concluidasPorUser[uidC] = {}
        concluidasPorUser[uidC][lessonId] = 1
      }
      if (lote.length < PAGE) break
    }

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

      var feitos = {}
      try {
        var tentativas = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
          u: userId,
        })
        for (var t = 0; t < tentativas.length; t++) feitos[tentativas[t].getString('quiz')] = 1
      } catch (errT) {
        console.error(
          '[certificados_admin/alunos] quiz_attempts ' +
            userId +
            ': ' +
            (errT && errT.message ? errT.message : errT),
        )
        return e.json(500, {
          error: 'quiz_attempts (' + userId + '): ' + (errT && errT.message ? errT.message : errT),
        })
      }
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

    // ---------- Busca opcional por e-mail (aluno que NÃO marcou aula nenhuma) ----------
    // Com ?email=, o usuário procurado entra na lista MESMO com 0 aulas
    // concluídas (o caso de quem "não conseguiu"). E-mail comparado em
    // memória, sem diferenciar maiúsculas/minúsculas (filtro com texto pode
    // falhar silenciosamente na JSVM).
    var emailBusca = String(e.requestInfo().query.email || '')
      .trim()
      .toLowerCase()
    if (emailBusca) {
      var alunoEmail = null
      try {
        var PAGEU = 500
        for (var offU = 0; offU < 50000; offU += PAGEU) {
          var loteU = $app.findRecordsByFilter('users', 'id != ""', '', PAGEU, offU)
          if (loteU.length === 0) break
          for (var iu = 0; iu < loteU.length; iu++) {
            var em = String(loteU[iu].getString('email') || '')
              .trim()
              .toLowerCase()
            if (em === emailBusca) {
              alunoEmail = loteU[iu]
              break
            }
          }
          if (alunoEmail || loteU.length < PAGEU) break
        }
      } catch (errUE) {
        console.error(
          '[certificados_admin/alunos] users email: ' +
            (errUE && errUE.message ? errUE.message : errUE),
        )
        return e.json(500, {
          error: 'users (email): ' + (errUE && errUE.message ? errUE.message : errUE),
        })
      }
      if (!alunoEmail) {
        return e.json(404, { error: 'Nenhum usuário com esse e-mail' })
      }

      var uidE = alunoEmail.id
      // Já listado (tem aulas concluídas no curso): não duplica.
      var jaNaLista = false
      for (var jl = 0; jl < lista.length; jl++) {
        if (lista[jl].user_id === uidE) {
          jaNaLista = true
          break
        }
      }
      if (!jaNaLista) {
        var concluidasE = 0
        var mapaE = concluidasPorUser[uidE]
        if (mapaE) {
          for (var lidE in mapaE) concluidasE++
        }

        var feitosE = {}
        try {
          var tentativasE = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
            u: uidE,
          })
          for (var tE = 0; tE < tentativasE.length; tE++)
            feitosE[tentativasE[tE].getString('quiz')] = 1
        } catch (errTE) {
          console.error(
            '[certificados_admin/alunos] quiz_attempts ' +
              uidE +
              ': ' +
              (errTE && errTE.message ? errTE.message : errTE),
          )
          return e.json(500, {
            error:
              'quiz_attempts (' + uidE + '): ' + (errTE && errTE.message ? errTE.message : errTE),
          })
        }
        var feitasE = 0
        for (var qfE = 0; qfE < quizzesCurso.length; qfE++) {
          if (feitosE[quizzesCurso[qfE]]) feitasE++
        }
        var aptoE =
          totalAulas > 0 &&
          concluidasE === totalAulas &&
          quizzesCurso.length > 0 &&
          feitasE === quizzesCurso.length

        var certE = null
        try {
          var certsE = $app.findRecordsByFilter(
            'certificates',
            'user = {:u} && course = {:c}',
            '-created',
            1,
            0,
            { u: uidE, c: courseId },
          )
          if (certsE.length > 0) {
            certE = { id: certsE[0].id, code: certsE[0].getString('code') }
          }
        } catch (_) {}

        lista.push({
          user_id: uidE,
          name: String(alunoEmail.getString('name') || ''),
          email: String(alunoEmail.getString('email') || ''),
          aulas_concluidas: concluidasE,
          aulas_total: totalAulas,
          avaliacoes_feitas: feitasE,
          avaliacoes_total: quizzesCurso.length,
          apto: aptoE,
          certificado: certE,
        })
      }
    }

    return e.json(200, { alunos: lista })
  },
  $apis.requireAuth(),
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
    var curso2 = null
    try {
      curso2 = $app.findRecordById('courses', courseId)
    } catch (errC2) {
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
    var modulos2 = []
    var idsAulas = []
    var aulasTotal = 0
    var quizzesCurso2 = []
    var avaliacoesTotal = 0
    var avaliacoesFeitas = 0
    var aulasConcluidas = 0

    try {
      modulos2 = $app.findRecordsByFilter('modules', 'course = {:c}', 'order', 500, 0, {
        c: courseId,
      })
    } catch (errM2) {
      return e.json(500, { error: 'modules: ' + (errM2 && errM2.message ? errM2.message : errM2) })
    }
    for (var m2 = 0; m2 < modulos2.length; m2++) {
      try {
        var aulas2 = $app.findRecordsByFilter('lessons', 'module = {:m}', 'order', 500, 0, {
          m: modulos2[m2].id,
        })
        for (var a2 = 0; a2 < aulas2.length; a2++) idsAulas.push(aulas2[a2].id)
      } catch (errL2) {
        return e.json(500, {
          error: 'lessons: ' + (errL2 && errL2.message ? errL2.message : errL2),
        })
      }
    }
    aulasTotal = idsAulas.length

    try {
      var comps = $app.findRecordsByFilter('lesson_completions', 'user = {:u}', '', 2000, 0, {
        u: userId,
      })
      var idsConcl = {}
      for (var c = 0; c < comps.length; c++) idsConcl[comps[c].getString('lesson')] = 1
      for (var ia = 0; ia < aulasTotal; ia++) {
        if (idsConcl[idsAulas[ia]]) aulasConcluidas++
      }
    } catch (errP2) {
      return e.json(500, {
        error: 'lesson_completions: ' + (errP2 && errP2.message ? errP2.message : errP2),
      })
    }

    for (var mq2 = 0; mq2 < modulos2.length; mq2++) {
      try {
        var qs2 = $app.findRecordsByFilter('quizzes', 'module = {:m}', 'order', 100, 0, {
          m: modulos2[mq2].id,
        })
        for (var q2 = 0; q2 < qs2.length; q2++) quizzesCurso2.push(qs2[q2].id)
      } catch (errQ2) {
        return e.json(500, {
          error: 'quizzes: ' + (errQ2 && errQ2.message ? errQ2.message : errQ2),
        })
      }
    }
    avaliacoesTotal = quizzesCurso2.length

    try {
      var tentativas2 = $app.findRecordsByFilter('quiz_attempts', 'user = {:u}', '', 2000, 0, {
        u: userId,
      })
      var feitos2 = {}
      for (var t2 = 0; t2 < tentativas2.length; t2++) feitos2[tentativas2[t2].getString('quiz')] = 1
      for (var qf2 = 0; qf2 < quizzesCurso2.length; qf2++) {
        if (feitos2[quizzesCurso2[qf2]]) avaliacoesFeitas++
      }
    } catch (errT2) {
      return e.json(500, {
        error: 'quiz_attempts: ' + (errT2 && errT2.message ? errT2.message : errT2),
      })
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
    var tituloCurso = String(curso2.getString('title') || '')
    var carga = String(curso2.getString('workload') || '')
    var instrIds = curso2.getStringSlice('instructors')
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
      return e.json(500, {
        error:
          'Falha ao emitir o certificado: ' +
          (errSave && errSave.message ? errSave.message : errSave),
      })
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
  $apis.requireAuth(),
)
