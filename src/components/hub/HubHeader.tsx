// Cabeçalho do topo do Hub (v2): logo E. + EDUCAÇÃO / SST+ em Anton, seletor
// de tema (bolinhas) antes da busca, busca em pílula translúcida, selo amarelo
// do plano e avatar com o menu (Meu Perfil / Sair). Vive DENTRO da faixa do
// topo — sem fundo/borda próprios; as cores vêm do objeto de tema.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, LogOut, Search, Ticket, User } from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import logoE from '@/assets/logo-e-13cee.png'
import { HubThemePicker } from '@/components/hub/HubThemePicker'
import type { EmpresaVinculo } from '@/hooks/use-empresa-vinculo'
import type { HubTheme, HubThemeId } from '@/components/hub/hub-themes'

interface HubHeaderProps {
  nome: string
  avatarUrl?: string
  tierLabel: string
  /** Vínculo com empresa parceira (só vem preenchido quando existe). */
  empresaVinculo?: EmpresaVinculo | null
  tema: HubTheme
  temaId: HubThemeId
  onSelectTema: (id: HubThemeId) => void
  onSignOut: () => void
}

export function HubHeader({
  nome,
  avatarUrl,
  tierLabel,
  empresaVinculo,
  tema,
  temaId,
  onSelectTema,
  onSignOut,
}: HubHeaderProps) {
  const navigate = useNavigate()
  const [busca, setBusca] = useState('')

  return (
    <header>
      {/* Linha 1 (desktop): logo + seletor de tema + busca + plano/avatar.
          No celular o seletor fica na linha da saudação (abaixo). */}
      <div className="flex items-center gap-4">
        <Link
          to="/plataforma"
          aria-label="Educação SST+ — Hub de Estudos"
          className="flex shrink-0 items-center gap-[11px] rounded-lg focus-visible:outline-none focus-visible:ring-2"
          style={{ ['--tw-ring-color' as any]: tema.logoPrimario }}
        >
          <img src={logoE} alt="" width={38} height={38} className="h-[38px] w-[38px] shrink-0" />
          <span
            className="whitespace-nowrap text-[20px] leading-none tracking-[0.01em] transition-colors duration-300 sm:text-[28px]"
            style={{ fontFamily: "'Anton', 'Arial Narrow', sans-serif" }}
          >
            <span className="transition-colors duration-300" style={{ color: tema.logoPrimario }}>
              EDUCAÇÃO
            </span>
            <span aria-hidden="true" className="inline-block w-[0.16em]" />
            <span className="transition-colors duration-300" style={{ color: tema.logoSecundario }}>
              SST+
            </span>
          </span>
        </Link>

        {/* Seletor de tema: escondido no mobile (aparece abaixo da saudação) */}
        <div className="ml-auto hidden md:block">
          <HubThemePicker temaId={temaId} onSelect={onSelectTema} tema={tema} />
        </div>

        <form
          role="search"
          className="ml-auto hidden min-w-0 md:block md:ml-0"
          onSubmit={(e) => {
            e.preventDefault()
            const q = busca.trim()
            if (q) navigate(`/cursos?q=${encodeURIComponent(q)}`)
          }}
        >
          <div className="relative w-[280px] max-w-full">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300"
              style={{ color: tema.texto }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar curso, revista ou NR"
              placeholder="Buscar curso, revista, NR..."
              className="h-10 w-full rounded-full border pl-10 pr-4 text-sm transition-colors duration-300 placeholder:text-[color:var(--hub-placeholder)] focus-visible:outline-none focus-visible:ring-2"
              style={{
                borderColor: tema.vidroBorda,
                background: tema.vidroFundo,
                color: tema.texto,
                ['--tw-ring-color' as any]: tema.anel,
                ['--hub-placeholder' as any]: tema.placeholder,
              }}
            />
          </div>
        </form>

        <div className="ml-auto flex items-center gap-3 md:ml-0">
          <span className="hidden rounded-full bg-[#FDBE2D] px-3 py-1.5 text-xs font-bold text-[#1C1B18] sm:inline-block">
            {tierLabel}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Menu do usuário: ${nome}`}
                className="rounded-full focus-visible:outline-none focus-visible:ring-2"
                style={{ ['--tw-ring-color' as any]: tema.anel }}
              >
                <Avatar className="h-9 w-9 border" style={{ borderColor: tema.vidroBorda }}>
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt={nome} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-[#FDBE2D] text-xs font-bold text-[#1C1B18]">
                    {nome.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => navigate('/plataforma/perfil')}>
                <User className="mr-2 h-4 w-4" /> Meu Perfil
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/resgatar')}>
                <Ticket className="mr-2 h-4 w-4" /> Resgatar código
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/plataforma/meus-certificados')}>
                <Award className="mr-2 h-4 w-4" /> Meus certificados
              </DropdownMenuItem>
              {empresaVinculo && (
                <>
                  <DropdownMenuSeparator />
                  <div
                    role="note"
                    className="px-2 py-1.5 text-xs leading-snug text-muted-foreground select-none"
                  >
                    Acesso {empresaVinculo.plano} pela {empresaVinculo.nomeEmpresa} até{' '}
                    {empresaVinculo.contratoAte}
                  </div>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onSignOut}>
                <LogOut className="mr-2 h-4 w-4" /> Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Linha 2 (mobile): seletor de tema abaixo da saudação é renderizado
          pelo Dashboard; aqui só o placeholder do input de busca no mobile. */}
    </header>
  )
}
