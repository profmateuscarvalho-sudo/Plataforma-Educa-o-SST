// ============================================================================
// "Enviar para a Revista" (causos + artigos) — GUARDA DO SERVIDOR.
// ----------------------------------------------------------------------------
//   (1) CRIAÇÃO: o status é FORÇADO a "recebido", ignorando o que vier no body.
//   (2) ATUALIZAÇÃO: subir o status para aprovado_reserva / selecionado /
//       publicado exige o checklist da revisão (submission_reviews) com os 3
//       itens marcados. Sem eles, bloqueia (400).
//       Itens (chaves booleanas de submission_reviews.checklist):
//         conteudo_revisado, autorizacao_uso, dados_autor_conferidos
//
// Regras JSVM desta plataforma: sem imports, sem declarações top-level
// visíveis nos callbacks (tudo inline), usar $app e console.
// ============================================================================

// --- (1) criação: status sempre "recebido" ---------------------------------
onRecordCreateRequest((e) => {
  e.record.set('status', 'recebido')
  e.record.set('published_at', '')
  e.record.set('magazine', '')
  return e.next()
}, 'magazine_submissions')

// --- (2) atualização: gate do checklist para status de aceite --------------
onRecordUpdateRequest((e) => {
  var agora = String(e.record.getString('status') || '').trim()
  var antes = ''
  try {
    antes = String(e.record.original().getString('status') || '').trim()
  } catch (_) {}

  var exigeChecklist =
    (agora === 'aprovado_reserva' || agora === 'selecionado' || agora === 'publicado') &&
    agora !== antes
  if (!exigeChecklist) return e.next()

  var itens = ['conteudo_revisado', 'autorizacao_uso', 'dados_autor_conferidos']
  var checklist = {}
  try {
    var revs = $app.findRecordsByFilter('submission_reviews', 'submission = {:sid}', '', 1, 0, {
      sid: e.record.id,
    })
    if (revs && revs.length) {
      var bruto = revs[0].get('checklist')
      if (typeof bruto === 'string') {
        checklist = bruto ? JSON.parse(bruto) : {}
      } else if (bruto && typeof bruto === 'object') {
        checklist = bruto
      }
    }
  } catch (errRev) {
    console.error(
      '[magazine-submissions] falha ao ler checklist: ' +
        (errRev && errRev.message ? errRev.message : errRev),
    )
    checklist = {}
  }

  var faltando = itens.filter((k) => !checklist || checklist[k] !== true)
  if (faltando.length) {
    throw new BadRequestError(
      'Para mudar o status para "' +
        agora +
        '" marque antes os 3 itens do checklist de revisão. Faltando: ' +
        faltando.join(', '),
    )
  }
  return e.next()
}, 'magazine_submissions')
