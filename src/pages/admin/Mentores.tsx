import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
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
import type { Mentor } from '@/types'

// ---------------------------------------------------------------------------
// TELA ÚNICA "MENTORES" (admin) — /admin/mentores
// Seletor de mentor + registro único com abas Mentor / Sessão / Disponibilidade.
// ---------------------------------------------------------------------------

export default function AdminMentores() {
  const [params, setParams] = useSearchParams()
  const [mentores, setMentores] = useState<Mentor[]>([])
  const [loading, setLoading] = useState(true)
  const mentorId = params.get('mentor') || ''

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
    if (!loading && !mentorId && mentores.length > 0) {
      setParams({ mentor: mentores[0].id }, { replace: true })
    }
  }, [loading, mentorId, mentores, setParams])

  const selecionado = mentores.find((m) => m.id === mentorId) || null

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Mentores</h2>
        <p className="text-muted-foreground mt-1">
          Registro único: dados do mentor, dados da sessão e disponibilidade
        </p>
      </div>

      <div className="max-w-xs space-y-1.5">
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

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : selecionado ? (
        <MentorUnico key={selecionado.id} mentorId={selecionado.id} />
      ) : (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Nenhum mentor cadastrado ainda.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
