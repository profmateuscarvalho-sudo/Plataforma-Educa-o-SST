// Temas da faixa de topo do Hub (/plataforma). Um ÚNICO objeto de tema
// (variáveis por tema) alimenta Dashboard (faixa), HubHeader, HubGreeting e
// HubEditionOfMonth — nenhum componente é duplicado. Padrão = "verde"
// (o visual v2 original).
export type HubThemeId = 'verde' | 'aurora' | 'escuro'

export interface HubTheme {
  id: HubThemeId
  /** Fundo completo da faixa (degradês empilhados) */
  background: string
  /** Texto padrão do topo (#E3F3EA no verde) */
  texto: string
  /** Texto mais suave (mês/ano da edição) */
  textoSuave: string
  /** Texto de data/etiqueta pequena */
  data: string
  /** Cor do logotipo "EDUCAÇÃO" */
  logoPrimario: string
  /** Cor do logotipo "SST+" */
  logoSecundario: string
  /** Vidro branco: fundo translúcido (busca, pílulas e card da edição) */
  vidroFundo: string
  /** Vidro branco: borda translúcida */
  vidroBorda: string
  /** Texto principal da saudação (branco no verde/escuro, #1C1B18 no aurora) */
  titulo: string
  /** Etiqueta "EDIÇÃO DO MÊS" */
  etiqueta: string
  /** Botão "Todas as edições" (contorno) */
  outlineBorda: string
  outlineTexto: string
  outlineHover: string
  /** Anel de foco e do seletor de tema */
  anel: string
  /** Placeholder/input da busca */
  placeholder: string
  /** Fundo translúcido do hover no botão de contorno */
  hoverFundo: string
  /** Sombra da capa da revista */
  capaSombra: string
}

export const HUB_TEMAS: Record<HubThemeId, HubTheme> = {
  verde: {
    id: 'verde',
    background:
      'radial-gradient(700px 460px at 92% 30%, rgba(253,190,45,0.38), transparent 60%), linear-gradient(120deg, #0E5A3C 0%, #17784F 48%, #3FA36F 100%)',
    texto: '#E3F3EA',
    textoSuave: '#E3F3EA',
    data: '#C6E6D4',
    logoPrimario: '#FBBF2D',
    logoSecundario: '#D3FBE4',
    vidroFundo: 'rgba(255,255,255,0.12)',
    vidroBorda: 'rgba(255,255,255,0.28)',
    titulo: '#FFFFFF',
    etiqueta: '#FBBF2D',
    outlineBorda: 'rgba(255,255,255,0.5)',
    outlineTexto: '#FFFFFF',
    outlineHover: 'rgba(255,255,255,0.12)',
    anel: '#FBBF2D',
    placeholder: 'rgba(227,243,234,0.8)',
    hoverFundo: 'rgba(255,255,255,0.12)',
    capaSombra: '0 30px 60px rgba(0,0,0,0.45)',
  },
  aurora: {
    id: 'aurora',
    background:
      'radial-gradient(900px 520px at 8% -15%, rgba(253,190,45,0.55), transparent 60%), radial-gradient(760px 520px at 100% 0%, rgba(43,209,126,0.30), transparent 62%), radial-gradient(700px 400px at 55% 120%, rgba(253,190,45,0.18), transparent 60%), linear-gradient(180deg, #FFFBF1 0%, #F6F3EC 100%)',
    texto: '#4A463D',
    textoSuave: '#4A463D',
    data: '#6B655A',
    logoPrimario: '#E9A800',
    logoSecundario: '#0E9F57',
    vidroFundo: 'rgba(255,255,255,0.75)',
    vidroBorda: '#E6DCC4',
    titulo: '#1C1B18',
    etiqueta: '#A77800',
    outlineBorda: 'rgba(28,27,24,0.35)',
    outlineTexto: '#1C1B18',
    outlineHover: 'rgba(28,27,24,0.08)',
    anel: '#1C1B18',
    placeholder: 'rgba(74,70,61,0.7)',
    hoverFundo: 'rgba(28,27,24,0.08)',
    capaSombra: '0 30px 60px rgba(74,70,61,0.18)',
  },
  escuro: {
    id: 'escuro',
    background:
      'radial-gradient(700px 460px at 90% 25%, rgba(253,190,45,0.22), transparent 60%), radial-gradient(600px 400px at 0% 0%, rgba(43,209,126,0.12), transparent 60%), linear-gradient(135deg, #0B1410 0%, #13201A 55%, #1B2E25 100%)',
    texto: '#D5DBD6',
    textoSuave: '#D5DBD6',
    data: '#B9C2BB',
    logoPrimario: '#FBBF2D',
    logoSecundario: '#2BD17E',
    vidroFundo: 'rgba(255,255,255,0.08)',
    vidroBorda: 'rgba(255,255,255,0.16)',
    titulo: '#FFFFFF',
    etiqueta: '#FBBF2D',
    outlineBorda: 'rgba(255,255,255,0.35)',
    outlineTexto: '#FFFFFF',
    outlineHover: 'rgba(255,255,255,0.12)',
    anel: '#FFFFFF',
    placeholder: 'rgba(213,219,214,0.7)',
    hoverFundo: 'rgba(255,255,255,0.12)',
    capaSombra: '0 30px 60px rgba(0,0,0,0.45)',
  },
}

/** Card da edição do mês: no tema escuro tem fundo/borda dourados próprios. */
export function fundoCardEdicao(tema: HubTheme): string {
  if (tema.id === 'escuro') {
    return 'linear-gradient(135deg, rgba(251,191,45,0.16), rgba(251,191,45,0.04))'
  }
  return tema.vidroFundo
}

export function bordaCardEdicao(tema: HubTheme): string {
  return tema.id === 'escuro' ? 'rgba(251,191,45,0.28)' : tema.vidroBorda
}

export const HUB_THEME_IDS: HubThemeId[] = ['verde', 'aurora', 'escuro']

export function temaPorId(id?: string | null): HubThemeId {
  return id === 'aurora' || id === 'escuro' ? id : 'verde'
}
