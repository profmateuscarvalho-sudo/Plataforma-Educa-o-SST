// ---------------------------------------------------------------------------
// 0205 — AGENDA SST: semente do Calendário SST 2027 da Revista (25 eventos).
//
// Idempotente por título: pula o evento se já existir registro com o mesmo
// título (qualquer status). Todos: status "publicado". Campos vazios na lista
// ficam vazios (sem inventar preço). Links sem https recebem https://.
// Datas AAAA-MM-DD gravadas como meia-noite UTC (sem deslocamento de fuso).
// Atualiza também a descrição do "Dia Mundial da Segurança e Saúde no
// Trabalho" (semeado na 0202) para o novo texto.
//
// Padrão da 0193/0202: usa o parâmetro (app) — $app NÃO existe em migrações.
// NENHUM índice.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('sst_agenda')
    } catch (_) {
      console.log('[0205] coleção sst_agenda não existe — semente ignorada')
      return
    }

    function data(ano, mes, dia) {
      var m2 = mes < 10 ? '0' + mes : '' + mes
      var d2 = dia < 10 ? '0' + dia : '' + dia
      return ano + '-' + m2 + '-' + d2 + ' 00:00:00.000Z'
    }

    // Link sem protocolo recebe https:// (campo url do PocketBase exige).
    function link(l) {
      if (!l) return ''
      if (l.indexOf('http://') === 0 || l.indexOf('https://') === 0) return l
      return 'https://' + l
    }

    // "São Paulo/SP, Transamerica Expo Center" -> cidade, uf, local.
    function local(composto) {
      var r = { cidade: '', uf: '', local: '' }
      if (!composto) return r
      var partes = composto.split(',')
      var cidadeUf = (partes[0] || '').split('/')
      r.cidade = (cidadeUf[0] || '').trim()
      r.uf = (cidadeUf[1] || '').trim()
      r.local = (partes[1] || '').trim()
      return r
    }

    // título | organizador | tipo | início | fim ('' = sem) | modalidade |
    // cidade/UF/local | link | destaque | descrição
    const sementes = [
      [
        'Janeiro Branco — campanha de saúde mental',
        '',
        'Campanha ou data comemorativa',
        [2027, 1, 1],
        [2027, 1, 31],
        'Online',
        '',
        '',
        false,
        '',
      ],
      [
        'CANPAT Construção 2027',
        'MTE e Fundacentro',
        'Campanha ou data comemorativa',
        [2027, 1, 1],
        [2027, 12, 31],
        'Online',
        '',
        '',
        false,
        'Campanha Nacional de Prevenção de Acidentes do Trabalho na construção, o ano todo.',
      ],
      [
        'Mentoria Coletiva de Indicadores Preventivos',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 1, 26],
        '',
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        '4 encontros quinzenais, on-line.',
      ],
      [
        'Prêmio Fatores Humanos 2027 — últimas inscrições',
        'Insight Fatores Humanos',
        'Outro',
        [2027, 1, 31],
        '',
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'Prazo final de inscrições. Final e premiação no 2º Insight Connection (07/05).',
      ],
      [
        'Lives da CANPAT Construção',
        'MTE',
        'Webinar ou live',
        [2027, 2, 1],
        [2027, 11, 30],
        'Online',
        '',
        '',
        false,
        'Uma live por mês, de fevereiro a novembro.',
      ],
      [
        'Trilha de cursos Insight',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 3, 1],
        [2027, 11, 30],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        true,
        'Um curso on-line e ao vivo por mês, de março a novembro, da gestão psicossocial à segurança psicológica.',
      ],
      [
        'Curso Gestão Psicossocial',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 3, 17],
        [2027, 3, 18],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Lançamento da CANPAT 2027 (previsão)',
        'MTE',
        'Campanha ou data comemorativa',
        [2027, 4, 1],
        [2027, 4, 30],
        'Online',
        '',
        '',
        false,
        'Data a confirmar pelo MTE.',
      ],
      [
        'SafetyLAB Festival',
        'SafetyLAB',
        'Congresso',
        [2027, 4, 15],
        [2027, 4, 16],
        'Presencial',
        'Rio de Janeiro/RJ, ExpoRio Cidade Nova',
        'https://safetylabfestival.com',
        true,
        'Dois dias de painéis, cases e metodologias para aprender e viver a segurança.',
      ],
      [
        'Curso Fatores Humanos e Visão do Erro',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 4, 26],
        [2027, 4, 27],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        '2º Insight Connection — Segurança em Movimento',
        'Insight Fatores Humanos',
        'Seminário',
        [2027, 5, 7],
        '',
        'Presencial',
        'São Paulo/SP',
        'https://insightfatoreshumanos.com.br',
        true,
        'Com a final e a premiação do Prêmio Fatores Humanos.',
      ],
      [
        'Expo Incêndio 2027',
        '',
        'Feira',
        [2027, 5, 12],
        [2027, 5, 14],
        'Presencial',
        'São Paulo/SP, Transamerica Expo Center',
        '',
        false,
        '',
      ],
      [
        'Curso NeuroSafety',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 5, 18],
        [2027, 5, 19],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Curso Segurança e Performance Inspiradas na Aviação',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 6, 22],
        [2027, 6, 23],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Congresso Trabalho, Stress e Saúde',
        'ISMA-BR',
        'Congresso',
        [2027, 6, 29],
        [2027, 6, 30],
        'Presencial',
        'Porto Alegre/RS',
        '',
        false,
        '',
      ],
      [
        'EBHO/CBHO 2027 (previsão)',
        'ABHO',
        'Congresso',
        [2027, 8, 1],
        [2027, 8, 31],
        'Presencial',
        'São Paulo/SP',
        '',
        false,
        'Encontro e congresso da ABHO. Data a confirmar.',
      ],
      [
        'Curso Liderança e Comunicação em EHS',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 8, 17],
        [2027, 8, 19],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Expo Proteção e Emergência 2027',
        '',
        'Feira',
        [2027, 8, 24],
        [2027, 8, 26],
        'Presencial',
        'São Paulo/SP, São Paulo Expo',
        '',
        false,
        '',
      ],
      [
        'Setembro Amarelo — prevenção do suicídio',
        '',
        'Campanha ou data comemorativa',
        [2027, 9, 1],
        [2027, 9, 30],
        'Online',
        '',
        '',
        false,
        '',
      ],
      [
        'Curso Facilitadores de Aprendizagem',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 9, 14],
        [2027, 9, 15],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Proteminas 2027',
        '',
        'Feira',
        [2027, 10, 5],
        [2027, 10, 7],
        'Presencial',
        'Belo Horizonte/MG, Expominas',
        '',
        false,
        '',
      ],
      [
        'Behavior Nexus',
        'Maurício Louzada',
        'Seminário',
        [2027, 10, 23],
        '',
        '',
        '',
        '',
        false,
        '',
      ],
      [
        'Curso Indicadores Preventivos na Prática de EHS',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 10, 26],
        [2027, 10, 27],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Curso Segurança Psicológica',
        'Insight Fatores Humanos',
        'Curso',
        [2027, 11, 23],
        [2027, 11, 24],
        'Online',
        '',
        'insightfatoreshumanos.com.br',
        false,
        'On-line, ao vivo.',
      ],
      [
        'Encerramento da CANPAT Construção 2027',
        'MTE e Fundacentro',
        'Campanha ou data comemorativa',
        [2027, 12, 1],
        [2027, 12, 31],
        'Online',
        '',
        '',
        false,
        '',
      ],
    ]

    let criados = 0
    let jaExistiam = 0

    for (var i = 0; i < sementes.length; i++) {
      var s = sementes[i]
      var loc = local(s[6])

      // Idempotência: só insere se NÃO houver registro com o mesmo título
      // (qualquer status) — reaplicar não duplica.
      var existentes = app.findRecordsByFilter(
        'sst_agenda',
        'title = "' + s[0].replace(/"/g, '\\"') + '"',
        '-created',
        1,
        0,
      )
      if (existentes && existentes.length > 0) {
        jaExistiam++
        continue
      }

      var rec = new Record(col)
      rec.set('title', s[0])
      if (s[1]) rec.set('organizer', s[1])
      rec.set('type', s[2])
      rec.set('start_date', data(s[3][0], s[3][1], s[3][2]))
      if (s[4]) rec.set('end_date', data(s[4][0], s[4][1], s[4][2]))
      if (s[5]) rec.set('mode', s[5])
      if (loc.cidade) rec.set('city', loc.cidade)
      if (loc.uf) rec.set('uf', loc.uf)
      if (loc.local) rec.set('venue', loc.local)
      var l = link(s[7])
      if (l) rec.set('link', l)
      rec.set('featured', s[8])
      if (s[9]) rec.set('description', s[9])
      rec.set('status', 'publicado')
      app.save(rec)
      criados++
    }

    // Atualiza a descrição do Dia Mundial (semeado na 0202, sem descrição).
    try {
      var diaMundial = app.findRecordsByFilter(
        'sst_agenda',
        'title = "Dia Mundial da Segurança e Saúde no Trabalho"',
        '-created',
        0,
        0,
      )
      for (var k = 0; k < diaMundial.length; k++) {
        var alvo = diaMundial[k]
        var novo = 'Também Dia em Memória das Vítimas de Acidentes do Trabalho.'
        if (alvo.getString('description') !== novo) {
          alvo.set('description', novo)
          app.save(alvo)
        }
      }
    } catch (erro) {
      console.log('[0205] falha ao atualizar descrição do Dia Mundial: ' + erro)
    }

    console.log(
      '[0205] semente Calendário 2027: ' + criados + ' criados, ' + jaExistiam + ' já existiam',
    )
  },
  (app) => {
    // down: remove apenas os registros da semente que ainda estejam com os
    // títulos dela; devolve a descrição do Dia Mundial ao vazio.
    try {
      var titulos = [
        'Janeiro Branco — campanha de saúde mental',
        'CANPAT Construção 2027',
        'Mentoria Coletiva de Indicadores Preventivos',
        'Prêmio Fatores Humanos 2027 — últimas inscrições',
        'Lives da CANPAT Construção',
        'Trilha de cursos Insight',
        'Curso Gestão Psicossocial',
        'Lançamento da CANPAT 2027 (previsão)',
        'SafetyLAB Festival',
        'Curso Fatores Humanos e Visão do Erro',
        '2º Insight Connection — Segurança em Movimento',
        'Expo Incêndio 2027',
        'Curso NeuroSafety',
        'Curso Segurança e Performance Inspiradas na Aviação',
        'Congresso Trabalho, Stress e Saúde',
        'EBHO/CBHO 2027 (previsão)',
        'Curso Liderança e Comunicação em EHS',
        'Expo Proteção e Emergência 2027',
        'Setembro Amarelo — prevenção do suicídio',
        'Curso Facilitadores de Aprendizagem',
        'Proteminas 2027',
        'Behavior Nexus',
        'Curso Indicadores Preventivos na Prática de EHS',
        'Curso Segurança Psicológica',
        'Encerramento da CANPAT Construção 2027',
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
      var diaMundial = app.findRecordsByFilter(
        'sst_agenda',
        'title = "Dia Mundial da Segurança e Saúde no Trabalho"',
        '-created',
        0,
        0,
      )
      for (var k = 0; k < diaMundial.length; k++) {
        diaMundial[k].set('description', '')
        app.save(diaMundial[k])
      }
    } catch (_) {}
  },
)
