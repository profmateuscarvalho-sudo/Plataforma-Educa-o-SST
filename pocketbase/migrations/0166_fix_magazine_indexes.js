// 0166 — Correção dos índices únicos das coleções do leitor de revista.
// A 0165 registrou os índices via col.addIndex(name, true, 'magazine', 'page_number'):
// o 4º argumento é cláusula WHERE, então o índice ficou UNIQUE (magazine)
// WHERE page_number — bloquearia mais de uma página por revista. Aqui derruba
// os índices errados (físico + metadados) e recria com a expressão correta
// de colunas. Idempotente: DROP IF EXISTS + removeIndex toleram já-não-existir.

migrate(
  (app) => {
    // 1) derruba os índices físicos errados (criados pela 0165)
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_pages_magazine_page').execute()
    } catch (e1) {
      console.log('[0166] drop idx magazine_pages: ' + e1)
    }
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_reads_user_magazine').execute()
    } catch (e2) {
      console.log('[0166] drop idx magazine_reads: ' + e2)
    }

    // 2) limpa os metadados da coleção (removeIndex tolera ausente? — protegido)
    const pages = app.findCollectionByNameOrId('magazine_pages')
    try {
      pages.removeIndex('idx_magazine_pages_magazine_page')
    } catch (e3) {
      console.log('[0166] removeIndex magazine_pages: ' + e3)
    }
    app.save(pages)

    const reads = app.findCollectionByNameOrId('magazine_reads')
    try {
      reads.removeIndex('idx_magazine_reads_user_magazine')
    } catch (e4) {
      console.log('[0166] removeIndex magazine_reads: ' + e4)
    }
    app.save(reads)

    // 3) recria com a expressão correta de colunas (unique = true)
    pages.addIndex('idx_magazine_pages_magazine_page', true, 'magazine, page_number', '')
    app.save(pages)

    reads.addIndex('idx_magazine_reads_user_magazine', true, 'user, magazine', '')
    app.save(reads)

    // 4) garante o índice físico com a mesma definição (idempotente)
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_pages_magazine_page ON magazine_pages (magazine, page_number)',
      )
      .execute()
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_reads_user_magazine ON magazine_reads (user, magazine)',
      )
      .execute()

    console.log('[0166] índices únicos recriados com colunas corretas')
  },
  (app) => {
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_pages_magazine_page').execute()
    } catch (e) {}
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_reads_user_magazine').execute()
    } catch (e) {}
  },
)
