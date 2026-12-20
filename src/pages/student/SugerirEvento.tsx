// /plataforma/agenda-sst/sugerir — destino do botão "Sugerir um evento" da
// página pública /agenda-sst. A coleção sst_agenda tem createRule pública e
// anônima (valida status='sugestao' + campos mínimos no SERVIDOR, migração
// 0201) — mas a página pública mandou anônimos para /login?redirect=…, então
// aqui o visitante chega logado e o form grava via pb.collection('sst_agenda')
// normalmente, com o aluno vinculado em submitted_by_user quando existir.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2, Send } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { AGENDA_TIPOS } from '@/services/sst-agenda'
import { useAuth } from '@/hooks/use-auth'
import { BackToHub } from '@/components/student/BackToHub'

const inputCls =
  'w-full rounded-[10px] border border-[#E6E0D2] bg-white px-3 py-2 text-[13.5px] text-[#1C1B18] placeholder:text-[#B4AC9D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]'

export default function SugerirEvento() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState(false)

  const hoje = useMemo(() => new Date().toISOString().slice(0, 10), [])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    const fd = new FormData(e.currentTarget)
    const titulo = String(fd.get('title') || '').trim()
    const tipo = String(fd.get('type') || '')
    const data = String(fd.get('start_date') || '')
    const org = String(fd.get('organizer') || '').trim()
    const link = String(fd.get('link') || '').trim()

    setErro('')
    if (!titulo || !tipo || !data || !org || !link) {
      setErro('Preencha título, tipo, data, organizador e link do evento.')
      return
    }
    setEnviando(true)
    try {
      await pb.collection('sst_agenda').create({
        title: titulo,
        type: tipo,
        start_date: data,
        organizer: org,
        link,
        price: 'Gratuito', // fallback; o servidor normaliza quando faltar
        cidade: String(fd.get('cidade') || '').trim(),
        uf: String(fd.get('uf') || '')
          .trim()
          .toUpperCase(),
        descricao: String(fd.get('descricao') || '').trim(),
        status: 'sugestao', // o servidor SÓ aceita 'sugestao' vindo do cliente
        submitted_by_user: user?.id,
      })
      setOk(true)
    } catch {
      setErro('Não foi possível enviar a sugestão agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  if (ok) {
    return (
      <div className="rounded-[14px] border border-[#E6E0D2] bg-white p-8 text-center">
        <h1 className="font-serif text-[22px] font-bold text-[#1C1B18]">Sugestão enviada!</h1>
        <p className="mt-2 text-[13.5px] text-[#5C574C]">
          Obrigado! A equipe editorial vai revisar o evento antes de publicar na Agenda SST.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/agenda-sst')}
            className="rounded-full bg-[#1C1B18] px-5 py-2 text-[13px] font-bold text-[#FAF8F3] hover:bg-[#3a3830]"
          >
            Ver a agenda
          </button>
          <Link
            to="/plataforma"
            className="rounded-full border border-[#E6E0D2] bg-white px-5 py-2 text-[13px] font-bold text-[#1C1B18] hover:bg-[#F4F1E8]"
          >
            Voltar ao Hub
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <BackToHub />
      <div className="mx-auto max-w-2xl">
        <h1 className="font-serif text-[26px] font-bold text-[#1C1B18]">Sugerir um evento</h1>
        <p className="mt-1 text-[13.5px] text-[#5C574C]">
          Conhece um congresso, feira, curso ou data importante de SST que não está na agenda? Envie
          a sugestão — a equipe editorial revisa antes de publicar.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="ev-title" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
              Título do evento *
            </label>
            <input
              id="ev-title"
              name="title"
              className={inputCls}
              placeholder="Ex.: Congresso Brasileiro de SST 2027"
              autoComplete="off"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-tipo" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
                Tipo *
              </label>
              <select id="ev-tipo" name="type" className={inputCls} defaultValue="">
                <option value="" disabled>
                  Selecione…
                </option>
                {AGENDA_TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ev-data" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
                Data de início *
              </label>
              <input
                id="ev-data"
                name="start_date"
                type="date"
                min={hoje}
                className={inputCls}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-org" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
                Organizador *
              </label>
              <input
                id="ev-org"
                name="organizer"
                className={inputCls}
                autoComplete="off"
                placeholder="Ex.: ABHO"
              />
            </div>
            <div>
              <label htmlFor="ev-link" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
                Link oficial *
              </label>
              <input
                id="ev-link"
                name="link"
                type="url"
                className={inputCls}
                autoComplete="off"
                placeholder="https://…"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:w-1/2">
            <div>
              <label
                htmlFor="ev-cidade"
                className="mb-1 block text-[13px] font-bold text-[#1C1B18]"
              >
                Cidade
              </label>
              <input
                id="ev-cidade"
                name="cidade"
                className={inputCls}
                autoComplete="off"
                placeholder="São Paulo"
              />
            </div>
            <div>
              <label htmlFor="ev-uf" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
                UF
              </label>
              <input
                id="ev-uf"
                name="uf"
                className={inputCls}
                maxLength={2}
                autoComplete="off"
                placeholder="SP"
                aria-describedby="ev-uf-hint"
              />
              <p id="ev-uf-hint" className="mt-1 text-[11.5px] text-[#8A8375]">
                Deixe vazio para eventos online
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="ev-desc" className="mb-1 block text-[13px] font-bold text-[#1C1B18]">
              Descrição
            </label>
            <textarea id="ev-desc" name="descricao" rows={3} className={inputCls} />
          </div>

          {erro && (
            <p role="alert" className="text-[13px] font-semibold text-[#B3261E]">
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="inline-flex items-center gap-2 rounded-full bg-[#FDBE2D] px-6 py-2.5 text-[13.5px] font-bold text-[#1C1B18] hover:bg-[#e0a724] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
          >
            {enviando ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            {enviando ? 'Enviando…' : 'Enviar sugestão'}
          </button>
        </form>
      </div>
    </div>
  )
}
