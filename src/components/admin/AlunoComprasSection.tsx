// Seção "Compras" do diálogo de edição de aluno (Admin → Alunos).
// Carrega o histórico de pagamentos via getAlunoCompras (rota server-side
// GET /backend/v1/admin/students/{id}/compras, hook admin_students.js):
// produto, valor, forma de pagamento, status e data. Pagamento vazio mostra
// mensagem discreta. Sem paginação visível — o hook já limita a 50 mais
// recentes por chamada, suficiente para a ficha do aluno.
import { useEffect, useState } from 'react'
import { Loader2, Receipt } from 'lucide-react'
import { getAlunoCompras, type AlunoCompraItem } from '@/services/admin-assinaturas'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

const STATUS_META: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Pago', cls: 'bg-emerald-500 text-white border-transparent hover:bg-emerald-600' },
  pending: { label: 'Pendente', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  failed: { label: 'Recusado', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
}

function formatarData(data: string): string {
  if (!data) return '—'
  const d = new Date(data)
  if (isNaN(d.getTime())) return data
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function AlunoComprasSection({ alunoId }: { alunoId: string }) {
  const [compras, setCompras] = useState<AlunoCompraItem[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    setLoading(true)
    setErro('')
    getAlunoCompras(alunoId)
      .then((items) => {
        if (vivo) setCompras(items)
      })
      .catch((err: unknown) => {
        console.error(err)
        if (vivo) setErro('Não foi possível carregar o histórico de compras.')
      })
      .finally(() => {
        if (vivo) setLoading(false)
      })
    return () => {
      vivo = false
    }
  }, [alunoId])

  if (loading) {
    return (
      <div className="rounded-md border bg-slate-50 p-6 flex items-center justify-center gap-2 text-sm text-slate-500 lg:col-span-2">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        Carregando compras...
      </div>
    )
  }

  if (erro) {
    return (
      <div
        className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 lg:col-span-2"
        role="alert"
      >
        {erro}
      </div>
    )
  }

  if (compras.length === 0) {
    return (
      <div className="rounded-md border bg-slate-50 p-4 text-sm text-slate-500 flex items-center gap-2 lg:col-span-2">
        <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
        Nenhuma compra registrada
      </div>
    )
  }

  return (
    <div className="rounded-md border overflow-x-auto lg:col-span-2">
      <table className="w-full text-sm">
        <caption className="sr-only">Histórico de compras do aluno</caption>
        <thead>
          <tr className="bg-slate-50 text-slate-600 text-left">
            <th className="p-3 font-semibold" scope="col">
              Produto
            </th>
            <th className="p-3 font-semibold" scope="col">
              Valor
            </th>
            <th className="p-3 font-semibold" scope="col">
              Forma
            </th>
            <th className="p-3 font-semibold" scope="col">
              Status
            </th>
            <th className="p-3 font-semibold" scope="col">
              Data
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {compras.map((c) => {
            const st = STATUS_META[c.status] || { label: c.status || '—', cls: '' }
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="p-3 font-medium text-slate-800">
                  {c.produto_nome || c.produto_tipo}
                </td>
                <td className="p-3 whitespace-nowrap">{brl.format(c.valor || 0)}</td>
                <td className="p-3 whitespace-nowrap text-slate-500">{c.forma || '—'}</td>
                <td className="p-3">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${st.cls}`}
                  >
                    {st.label}
                  </span>
                </td>
                <td className="p-3 whitespace-nowrap text-slate-500">{formatarData(c.data)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
