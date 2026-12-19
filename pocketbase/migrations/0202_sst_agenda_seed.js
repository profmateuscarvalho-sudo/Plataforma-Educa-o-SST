// ---------------------------------------------------------------------------
// 0202 — AGENDA SST: semente idempotente de datas comemorativas de 2027.
//
// Insere cada evento APENAS se não existir registro com o mesmo título
// (qualquer status). Todos: status "publicado", type "Campanha ou data
// comemorativa", mode "Online", price "Gratuito".
//
// Padrão da 0193/0201: usa o parâmetro (app) — $app NÃO existe em migrações.
// NENHUM índice.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('sst_agenda')
    } catch (_) {
      console.log('[0202] coleção sst_agenda não existe — semente ignorada')
      return
    }

    function formatarData(dia, mes) {
      // Data UTC meia-noite do dia (PocketBase guarda UTC; 2027 não tem
      // fuso que mude o dia com T03:00:00Z ⇒ dia seguro).
      var mes2 = mes < 10 ? '0' + mes : '' + mes
      var dia2 = dia < 10 ? '0' + dia : '' + dia
      return '2027-' + mes2 + '-' + dia2 + ' 00:00:00.000Z'
    }

    const sementes = [
      {
        title: 'Abril Verde — mês da conscientização em SST',
        start: formatarData(1, 4),
        end: formatarData(30, 4),
      },
      {
        title: 'Dia Mundial da Segurança e Saúde no Trabalho',
        start: formatarData(28, 4),
        end: null,
      },
      {
        title: 'Maio Amarelo — segurança no trânsito',
        start: formatarData(1, 5),
        end: formatarData(31, 5),
      },
      {
        title: 'Dia Nacional de Prevenção de Acidentes do Trabalho',
        start: formatarData(27, 7),
        end: null,
      },
      {
        title: 'Dia Mundial da Saúde Mental',
        start: formatarData(10, 10),
        end: null,
      },
      {
        title: 'Dia do Técnico de Segurança do Trabalho',
        start: formatarData(27, 11),
        end: null,
      },
    ]

    let criados = 0
    let jaExistiam = 0

    for (var i = 0; i < sementes.length; i++) {
      var s = sementes[i]

      // Idempotência: só insere se NÃO houver registro com o mesmo título
      // (qualquer status) — reaplicar não duplica.
      var existentes = app.findRecordsByFilter(
        'sst_agenda',
        'title = "' + s.title.replace(/"/g, '\\"') + '"',
        '-created',
        1,
        0,
      )
      if (existentes && existentes.length > 0) {
        jaExistiam++
        continue
      }

      var rec = new Record(col)
      rec.set('title', s.title)
      rec.set('type', 'Campanha ou data comemorativa')
      rec.set('status', 'publicado')
      rec.set('mode', 'Online')
      rec.set('price', 'Gratuito')
      rec.set('featured', false)
      rec.set('start_date', s.start)
      if (s.end) {
        rec.set('end_date', s.end)
      }
      app.save(rec)
      criados++
    }

    console.log(
      '[0202] semente sst_agenda: ' + criados + ' criados, ' + jaExistiam + ' já existiam',
    )
  },
  (app) => {
    // down: remove apenas os registros da semente que ainda estejam com os
    // valores exatos dela (não apaga edições alteradas pelo admin).
    try {
      var titulos = [
        'Abril Verde — mês da conscientização em SST',
        'Dia Mundial da Segurança e Saúde no Trabalho',
        'Maio Amarelo — segurança no trânsito',
        'Dia Nacional de Prevenção de Acidentes do Trabalho',
        'Dia Mundial da Saúde Mental',
        'Dia do Técnico de Segurança do Trabalho',
      ]
      for (var i = 0; i < titulos.length; i++) {
        var recs = app.findRecordsByFilter(
          'sst_agenda',
          'title = "' + titulos[i] + '"',
          '-created',
          0,
          0,
        )
        for (var j = 0; j < recs.length; j++) {
          app.delete(recs[j])
        }
      }
    } catch (_) {}
  },
)
