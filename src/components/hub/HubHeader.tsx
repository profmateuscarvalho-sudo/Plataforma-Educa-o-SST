// Cabeçalho do topo do Hub (v2, fundo verde): logo E. + EDUCAÇÃO (amarelo)
// SST+ (verde bem claro #D3FBE4) em Anton, busca em pílula translúcida
// branca, selo amarelo do plano e avatar com o menu (Meu Perfil / Sair).
// Vive DENTRO da faixa verde — sem fundo/borda próprios.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogOut, Search, User } from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import logoE from '@/assets/logo-e-13cee.png'

interface HubHeaderProps {
  nome: string
  avatarUrl?: string
  tierLabel: string
  onSignOut: () => void
}

export function HubHeader({ nome, avatarUrl, tierLabel, onSignOut }: HubHeaderProps) {
  const navigate = useNavigate()
  const [busca, setBusca] = useState('')

  return (
    <header>
      <div className="flex items-center gap-4">
        <Link
          to="/plataforma"
          aria-label="Educação SST+ — Hub de Estudos"
          className="flex shrink-0 items-center gap-[11px] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
        >
          <img src={logoE} alt="" width={38} height={38} className="h-[38px] w-[38px] shrink-0" />
          <span
            className="whitespace-nowrap text-[20px] leading-none tracking-[0.01em] sm:text-[28px]"
            style={{ fontFamily: "'Anton', 'Arial Narrow', sans-serif" }}
          >
            <span className="text-[#FBBF2D]">EDUCAÇÃO</span>
            <span aria-hidden="true" className="inline-block w-[0.16em]" />
            <span className="text-[#D3FBE4]">SST+</span>
          </span>
        </Link>

        <form
          role="search"
          className="ml-auto hidden min-w-0 md:block"
          onSubmit={(e) => {
            e.preventDefault()
            const q = busca.trim()
            if (q) navigate(`/cursos?q=${encodeURIComponent(q)}`)
          }}
        >
          <div className="relative w-[280px] max-w-full">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E3F3EA]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar curso, revista ou NR"
              placeholder="Buscar curso, revista, NR..."
              className="h-10 w-full rounded-full border border-[rgba(255,255,255,0.28)] bg-[rgba(255,255,255,0.12)] pl-10 pr-4 text-sm text-[#E3F3EA] placeholder:text-[#E3F3EA]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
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
                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
              >
                <Avatar className="h-9 w-9 border border-[rgba(255,255,255,0.28)]">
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
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onSignOut}>
                <LogOut className="mr-2 h-4 w-4" /> Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
