import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  BookOpen,
  Users,
  DollarSign,
  FileText,
  UserX,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'
import { getAdminOverviewStats, AdminOverviewStats } from '@/services/admin-stats'

const ZERO = {
  leads: 0,
  courses: 0,
  students: 0,
  activeSubscribers: 0,
  freeAccounts: 0,
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<AdminOverviewStats>(ZERO)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    // Todas as contagens são resolvidas no servidor (totalItems, perPage=1) —
    // nenhuma lista é baixada. Um card separado mostra as contas Free.
    // Falha de rede/sessão: mostra ERRO na tela, nunca zeros disfarçados.
    getAdminOverviewStats()
      .then((s) => {
        if (!cancelled) setStats(s)
      })
      .catch((err) => {
        console.error('Visão Geral: falha ao carregar estatísticas', err)
        if (!cancelled) {
          setError(
            'Não foi possível carregar as métricas. Verifique sua conexão e faça login novamente se a sessão tiver expirado.',
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const cards = [
    {
      label: 'Total de Alunos',
      val: stats.students.toString(),
      icon: Users,
      color: 'text-blue-500',
    },
    {
      label: 'Cursos Ativos',
      val: stats.courses.toString(),
      icon: BookOpen,
      color: 'text-primary',
    },
    {
      label: 'Assinantes Ativos',
      val: stats.activeSubscribers.toString(),
      icon: FileText,
      color: 'text-green-600',
    },
    {
      label: 'Contas Free',
      val: stats.freeAccounts.toString(),
      icon: UserX,
      color: 'text-slate-400',
    },
    {
      label: 'Leads Capturados',
      val: stats.leads.toString(),
      icon: DollarSign,
      color: 'text-accent',
    },
  ]

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Visão Geral</h2>
        <p className="text-slate-500">Métricas da plataforma de educação SST.</p>
      </div>

      {error && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-3">
                <p className="text-sm font-medium text-destructive">{error}</p>
                <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
                  <RefreshCw className="h-4 w-4 mr-2" aria-hidden />
                  Tentar novamente
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {cards.map((s, i) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-slate-500">{s.label}</CardTitle>
                <s.icon className={`w-5 h-5 ${s.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-secondary">{s.val}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
