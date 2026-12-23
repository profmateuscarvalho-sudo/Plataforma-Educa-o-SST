import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

/**
 * Geração do PDF do certificado: 2 páginas A4 paisagem nítidas.
 * html2canvas (escala 2) sobre cada folha renderizada + jsPDF (A4 landscape).
 */
const LARGURA_FOLHA = 1122
const ALTURA_FOLHA = 793

export async function baixarCertificadoPdf(opcoes: {
  frente: HTMLElement
  verso: HTMLElement
  nomeArquivo: string
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pagLargura = doc.internal.pageSize.getWidth()
  const pagAltura = doc.internal.pageSize.getHeight()

  const folhas = [opcoes.frente, opcoes.verso]

  for (let i = 0; i < folhas.length; i++) {
    const canvas = await html2canvas(folhas[i], {
      scale: 2,
      backgroundColor: '#FAF8F3',
      useCORS: true,
      logging: false,
    })
    if (i > 0) doc.addPage()
    doc.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pagLargura, pagAltura)
  }

  doc.save(opcoes.nomeArquivo)
}

export { LARGURA_FOLHA, ALTURA_FOLHA }
