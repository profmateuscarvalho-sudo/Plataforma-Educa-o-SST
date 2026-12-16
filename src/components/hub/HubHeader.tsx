import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogOut, Search, User } from 'lucide-react'
import { SquareLogo, Logo } from '@/components/ui/Logos'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const menu = [
  { rotulo: 'Início', href: '/plataforma', ativo: true },
  { rotulo: 'Estudar', href: '/plataforma#estudar', ativo: false },
  { rotulo: 'Revistas', href: '/revistas', ativo: false },
  { rotulo: 'Mentorias', href: '/mentorias', ativo: false },
]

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
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
        >
          <SquareLogo variant="yellow" className="h-8 w-8" />
          <Logo className="hidden text-[#1C1B18] sm:block" />
        </Link>

        <nav aria-label="Menu do hub" className="ml-2 hidden items-center gap-1 md:flex">
          {menu.map((m) => (
            <Link
              key={m.rotulo}
              to={m.href}
              aria-current={m.ativo ? 'page' : undefined}
              className={
                m.ativo
                  ? 'rounded-full bg-[#1C1B18] px-4 py-1.5 text-sm font-semibold text-[#FAF8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]'
                  : 'rounded-full px-3 py-1.5 text-sm font-semibold text-[#1C1B18] hover:bg-[#E6E0D2]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]'
              }
            >
              {m.rotulo}
            </Link>
          ))}
        </nav>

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
