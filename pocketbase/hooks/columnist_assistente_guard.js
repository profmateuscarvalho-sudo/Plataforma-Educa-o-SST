// ---------------------------------------------------------------------------
// columnist_assistente_guard.js — ASSISTENTE DO COLUNISTA, PASSO 1C (guarda).
//
// A migração 0219 já libera o ASSISTENTE ATIVO (vínculo em
// columnist_assistants: columnist = author && assistant = auth && active)
// a criar/editar registros de column_articles via pb.collection direto, com
// as MESMAS restrições de status que o autor (create só "rascunho"; update
// só "rascunho"/"devolvido"). Esta guarda completa o quadro, sem tocar nas
// rotas de columnist_artigos.js (que o frontend não usa):
//
//   onRecordCreateRequest / onRecordUpdateRequest (column_articles):
//     - se quem age NÃO é admin e NÃO é o author (do registro ORIGINAL no
//       update), então é assistente:
//         * grava submitted_by = e.auth.id (quem efetivamente enviou);
//         * NUNCA deixa trocar o campo author num update (restaura o
//           original — vínculo é com o autor, não com o assistente).
//     - quando o status sai de "rascunho"/"devolvido" para "enviado" (o
//       status de envio usado pelo fluxo de coluna — ver
//       columnist_emails.js) e quem age é assistente: recusa com a mensagem
//       EXATA "O colunista ainda precisa aceitar o termo" se o AUTOR ainda
//       não tiver aceite da versão ATIVA do termo (mesma checagem da rota
//       POST /columnista/artigos: registro em columnist_acceptances com
//       user = author && versao = versão ativa). Autor e admin NUNCA passam
//       por esta checagem — comportamento deles não muda.
//
// REGRAS JSVM: sem imports, sem $os; declarações top-level NÃO são visíveis
// dentro dos callbacks — toda a lógica vive INLINE em cada callback. Sem
// SQL de agregação (newQuery COUNT/SUM dá panic que atravessa try/catch) —
// consultas só com findRecordsByFilter e filtro parametrizado {:campo}.
// Falha ao ler algo inesperado NUNCA derruba o request além do pretendido:
// cada leitura sensível tem try/catch próprio e falha fechada (fail-closed).
// ---------------------------------------------------------------------------

// --- CREATE: marca submitted_by quando quem cria não é o autor --------------
onRecordCreateRequest((e) => {
  try {
    var auth = null
    try {
      auth = e.requestInfo().auth || null
    } catch (_) {
      auth = null
    }
    if (!auth) return e.next()

    var admin = false
    try {
      admin = String(auth.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (auth.isSuperuser && auth.isSuperuser()) admin = true
    } catch (_) {}
    if (admin) return e.next()

    var actorId = String(auth.id || '')
    var authorId = ''
    try {
      authorId = String(e.record.get('author') || '')
    } catch (_) {}
    if (!authorId || authorId === actorId) return e.next()

    // Quem age não é admin nem o author → assistente ativo (a regra create
    // da migração 0219 já só deixou chegar até aqui quem tem vínculo).
    // Grava QUEM enviou; o author informado no corpo fica intacto (o vínculo
    // é com a coluna do autor — assistente não reatribui autoria).
    try {
      e.record.set('submitted_by', actorId)
    } catch (_) {}
  } catch (errG) {
    console.error(
      '[colunista-assistente-guard create] erro: ' + (errG && errG.message ? errG.message : errG),
    )
  }
  return e.next()
}, 'column_articles')

// --- UPDATE: preserva author, marca submitted_by e bloqueia envio sem termo --
onRecordUpdateRequest((e) => {
  try {
    var authU = null
    try {
      authU = e.requestInfo().auth || null
    } catch (_) {
      authU = null
    }
    if (!authU) return e.next()

    var adminU = false
    try {
      adminU = String(authU.getString('role') || '') === 'admin'
    } catch (_) {}
    try {
      if (authU.isSuperuser && authU.isSuperuser()) adminU = true
    } catch (_) {}

    // Registro ORIGINAL (antes do request) — e.record já carrega o payload.
    var original = null
    try {
      original = e.record.original()
    } catch (_) {
      original = null
    }

    var authorOriginal = ''
    if (original) {
      try {
        authorOriginal = String(original.get('author') || '')
      } catch (_) {}
    }
    if (!authorOriginal) {
      try {
        authorOriginal = String(
          $app.findRecordById('column_articles', e.record.id).get('author') || '',
        )
      } catch (_) {}
    }
    var actorIdU = String(authU.id || '')

    // Admin e autor seguem TUDO como hoje — zero mudança de comportamento.
    if (adminU || authorOriginal === actorIdU) return e.next()

    // Daqui em diante: ASSISTENTE ativo (a regra update da 0219 só deixou
    // chegar até aqui quem tem vínculo ativo com o autor do registro).
    // 1) Nunca deixa trocar o author num update — mantém o original.
    var authorAgora = ''
    try {
      authorAgora = String(e.record.get('author') || '')
    } catch (_) {}
    if (authorAgora && authorAgora !== authorOriginal) {
      try {
        e.record.set('author', authorOriginal)
      } catch (_) {}
    } else if (!authorAgora && authorOriginal) {
      try {
        e.record.set('author', authorOriginal)
      } catch (_) {}
    }

    // 2) Marca QUEM enviou (submitted_by = assistente).
    try {
      e.record.set('submitted_by', actorIdU)
    } catch (_) {}

    // 3) Saída de rascunho/devolvido para ENVIADO: só com o termo aceito
    //    pelo AUTOR (o colunista da coluna — quem assina o termo é ele).
    var statusAntes = ''
    if (original) {
      try {
        statusAntes = String(original.get('status') || '')
      } catch (_) {}
    }
    var statusAgora = ''
    try {
      statusAgora = String(e.record.get('status') || '')
    } catch (_) {}
    var saiParaEnvio =
      (statusAntes === 'rascunho' || statusAntes === 'devolvido') && statusAgora === 'enviado'
    if (!saiParaEnvio) return e.next()

    var versaoAtiva = ''
    try {
      var termos = $app.findRecordsByFilter('columnist_terms', 'ativo = true', '-created', 1, 0)
      if (termos && termos.length > 0) versaoAtiva = String(termos[0].get('versao') || '')
    } catch (errTermo) {
      console.error(
        '[colunista-assistente-guard] erro ao ler termo ativo: ' +
          (errTermo && errTermo.message ? errTermo.message : errTermo),
      )
    }
    if (!versaoAtiva) {
      throw new BadRequestError('O colunista ainda precisa aceitar o termo')
    }

    var aceites = []
    try {
      aceites = $app.findRecordsByFilter(
        'columnist_acceptances',
        'user = {:u} && versao = {:v}',
        '',
        1,
        0,
        { u: authorOriginal, v: versaoAtiva },
      )
    } catch (errAceite) {
      console.error(
        '[colunista-assistente-guard] erro ao ler aceites do termo: ' +
          (errAceite && errAceite.message ? errAceite.message : errAceite),
      )
      aceites = []
    }
    if (!aceites || aceites.length === 0) {
      throw new BadRequestError('O colunista ainda precisa aceitar o termo')
    }
  } catch (errGuard) {
    // BadRequestError (a recusa do termo) sobe como está — é a resposta
    // pretendida, com a mensagem exata pedida. Qualquer OUTRO erro inesperado
    // é só registrado: a gravação não pode falhar por motivo alheio.
    if (errGuard && errGuard.name === 'BadRequestError') {
      throw errGuard
    }
    console.error(
      '[colunista-assistente-guard update] erro: ' +
        (errGuard && errGuard.message ? errGuard.message : errGuard),
    )
  }
  return e.next()
}, 'column_articles')
