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
    <header className="border-b border-[#E6E0D2] bg-[#FAF8F3]">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link
          to="/plataforma"
          aria-label="Educação SST+ — Hub de Estudos"
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FBBF2D]"
          >
            <span
              className="flex items-baseline"
              style={{ fontFamily: "'Anton', 'Arial Narrow', sans-serif" }}
            >
              <span className="text-[21px] leading-none text-white">E</span>
              <span
                aria-hidden="true"
                className="ml-[2px] h-[4.5px] w-[4.5px] rounded-full bg-white"
              />
            </span>
          </span>
          <span
            className="whitespace-nowrap text-[20px] leading-none tracking-[0.01em] text-[#FBBF2D] sm:text-[24px]"
            style={{ fontFamily: "'Anton', 'Arial Narrow', sans-serif" }}
          >
            EDUCAÇÃO
            <span aria-hidden="true" className="inline-block w-[0.16em]" />
            <span className="text-[#05B862]">SST+</span>
          </span>
        </Link>

        <form
          role="search"
          className="ml-auto hidden min-w-0 max-w-xs flex-1 sm:block"
          onSubmit={(e) => {
            e.preventDefault()
            const q = busca.trim()
            if (q) navigate(`/cursos?q=${encodeURIComponent(q)}`)
          }}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F5A4F]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar curso, revista ou NR"
              placeholder="Buscar curso, revista, NR..."
              className="h-9 w-full rounded-full border border-[#E6E0D2] bg-white pl-10 pr-4 text-sm text-[#1C1B18] placeholder:text-[#5F5A4F]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            />
          </div>
        </form>

        <div className="ml-auto flex items-center gap-3 sm:ml-0">
          <span className="hidden rounded-full bg-[#FDBE2D] px-3 py-1.5 text-xs font-bold text-[#1C1B18] sm:inline-block">
            {tierLabel}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Menu do usuário: ${nome}`}
                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
              >
                <Avatar className="h-9 w-9 border border-[#E6E0D2]">
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt={nome} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-[#1C1B18] text-xs font-bold text-[#F4F1E8]">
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
