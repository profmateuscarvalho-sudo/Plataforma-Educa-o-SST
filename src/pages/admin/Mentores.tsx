import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import pb from '@/lib/pocketbase/client'
import MentorUnico from '@/components/admin/MentorUnico'
import MentorDadosTab, { type NovoMentorDados } from '@/components/admin/MentorDadosTab'
import { escaparValorFiltro } from '@/lib/mentor-validation'
import { extrairMensagemErro } from '@/services/mentorias-admin'
import type { Mentor } from '@/types'

// ---------------------------------------------------------------------------
// TELA ÚNICA "MENTORES" (admin) — /admin/mentores
// Seletor de mentor + "+ Novo mentor" + registro único com abas Mentor / Sessão /
// Disponibilidade. Modo criação: ?novo=1 mostra a aba Mentor em branco.
// ---------------------------------------------------------------------------

export default function AdminMentores() {
  const [params, setParams] = useSearchParams()
  const [mentores, setMentores] = useState<Mentor[]>([])
  const [loading, setLoading] = useState(true)
  const mentorId = params.get('mentor') || ''
  const criandoNovo = params.get('novo') === '1'

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const res = await pb.collection('mentors').getList<Mentor>(1, 100, { sort: 'name' })
        if (vivo) setMentores(res.items)
      } finally {
        if (vivo) setLoading(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  useEffect(() => {
    if (!loading && !mentorId && !criandoNovo && mentores.length > 0) {
      setParams({ mentor: mentores[0].id }, { replace: true })
    }
  }, [loading, mentorId, criandoNovo, mentores, setParams])

  async function criarMentor(dados: NovoMentorDados) {
    const email = dados.email.trim()
    // Checagem no servidor (além da lista carregada): evita duplicar e-mail.
    const duplicado = await pb
      .collection('mentors')
      .getList(1, 1, { filter: `email = "${escaparValorFiltro(email)}"` })
    if (duplicado.totalItems > 0) {
      throw new Error('Já existe um mentor com este e-mail.')
    }

    const fd = new FormData()
    fd.append('name', dados.name.trim())
    fd.append('mini_cv', dados.mini_cv)
    fd.append('topics', dados.topics.trim())
    fd.append('email', email)
    if (dados.photo) fd.append('photo', dados.photo)

    const criado = await pb.collection('mentors').create<Mentor>(fd)
    setMentores((atual) =>
      [...atual, criado].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    )
    setParams({ mentor: criado.id }, { replace: true })
  }

  const selecionado = mentores.find((m) => m.id === mentorId) || null

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Mentores</h2>
        <p className="text-muted-foreground mt-1">
          Registro único: dados do mentor, dados da sessão e disponibilidade
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="max-w-xs min-w-60 flex-1 space-y-1.5">
          <span className="text-sm font-medium" id="label-mentor">
            Mentor
          </span>
          <Select value={mentorId || undefined} onValueChange={(v) => setParams({ mentor: v })}>
            <SelectTrigger aria-labelledby="label-mentor">
              <SelectValue placeholder="Escolha um mentor" />
            </SelectTrigger>
            <SelectContent>
              {mentores.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => setParams({ novo: '1' })} disabled={criandoNovo}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          Novo mentor
        </Button>
      </div>

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : criandoNovo ? (
        <Card>
          <CardHeader className="pb-0">
            <CardTitle className="text-lg">Novo mentor</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <MentorDadosTab mentor={null} mentoresExistentes={mentores} onCriar={criarMentor} />
            <Button
              variant="ghost"
              className="mt-3"
              onClick={() => setParams(mentores[0] ? { mentor: mentores[0].id } : {})}
            >
              Cancelar
            </Button>
          </CardContent>
        </Card>
      ) : selecionado ? (
        <MentorUnico key={selecionado.id} mentorId={selecionado.id} />
      ) : (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Nenhum mentor cadastrado ainda. Use “Novo mentor” para criar o primeiro.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
