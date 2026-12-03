/**
 * Vite plugin: substitui o placeholder __SW_BUILD_VERSION__ em dist/sw.js
 * (ou dev-dist/sw.js) pelo timestamp do build, no hook closeBundle.
 *
 * Motivo: o vite.config.ts é gerenciado pela plataforma (o pod recusa
 * alterações nele). O plugin é importado a partir daqui, em um arquivo
 * separado — manter a lógica neste módulo e NÃO tentar alterar o config
 * (o sw.js também tem fallback Date.now() em runtime caso a injeção não
 * ocorra, ex.: dev server).
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const SW_PLACEHOLDER = '__SW_BUILD_VERSION__'

export default function swBuildVersionPlugin() {
  let outDir = 'dist'
  return {
    name: 'vite-plugin-sw-build-version',
    configResolved(config) {
      outDir = config.build.outDir || outDir
    },
    closeBundle: async () => {
      const swPath = path.resolve(process.cwd(), outDir, 'sw.js')
      try {
        let content = await readFile(swPath, 'utf8')
        if (!content.includes(SW_PLACEHOLDER)) {
          console.log(`[sw-build-version] ${swPath} já não tem placeholder — nada a fazer.`)
          return
        }
        const buildVersion = new Date().toISOString()
        content = content.replaceAll(SW_PLACEHOLDER, buildVersion)
        await writeFile(swPath, content)
        console.log(`[sw-build-version] CACHE_VERSION do sw.js = ${buildVersion}`)
      } catch (err) {
        if (err && err.code === 'ENOENT') {
          console.warn(`[sw-build-version] ${swPath} não encontrado — pulando injeção.`)
          return
        }
        throw err
      }
    },
  }
}
