// Seletor de tema do topo do Hub: 3 bolinhas de 18px (cada uma mostra o
// próprio degradê em miniatura), rótulo "Tema" à esquerda, canto superior
// direito ANTES da busca. A selecionada ganha anel de 2px (branco nos temas
// escuros, #1C1B18 no claro). Botões com aria-label e aria-pressed.
import { HUB_TEMAS, type HubTheme, type HubThemeId } from '@/components/hub/hub-themes'

interface HubThemePickerProps {
  temaId: HubThemeId
  onSelect: (id: HubThemeId) => void
  /** Cores do tema ATIVO (para rótulo/anel) */
  tema: HubTheme
}

const ORDEM: HubThemeId[] = ['verde', 'aurora', 'escuro']
const LABELS: Record<HubThemeId, string> = {
  verde: 'Tema verde',
  aurora: 'Tema claro',
  escuro: 'Tema escuro',
}

export function HubThemePicker({ temaId, onSelect, tema }: HubThemePickerProps) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Escolher o tema do topo">
      <span
        className="text-[11px] font-semibold uppercase tracking-[0.1em]"
        style={{ color: tema.data }}
      >
        Tema
      </span>
      <div className="flex items-center gap-1.5">
        {ORDEM.map((id) => {
          const t = HUB_TEMAS[id]
          const ativo = id === temaId
          return (
            <button
              key={id}
              type="button"
              aria-label={LABELS[id]}
              aria-pressed={ativo}
              onClick={() => onSelect(id)}
              className="h-[18px] w-[18px] rounded-full transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
              style={{
                background: t.background,
                boxShadow: ativo
                  ? `0 0 0 2px ${t.id === 'aurora' ? '#1C1B18' : '#FFFFFF'}`
                  : undefined,
                // anel de foco segue a cor do tema ativo
                // (focus-visible:ring herda a cor via variável CSS abaixo)
                ['--tw-ring-color' as any]: tema.anel,
                border: ativo ? 'none' : `1px solid ${t.vidroBorda}`,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
