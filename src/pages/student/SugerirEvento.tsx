// /plataforma/agenda-sst/sugerir — destino do botão "Sugerir um evento" da
// página pública /agenda-sst. Coleção sst_agenda (migração 0201): create exige
// submitted_by = auth.id e status AUSENTE — o servidor força 'pendente'. Este
// form NUNCA envia status e sempre envia submitted_by = user.id.
// Após enviar: confirmação + "Minhas sugestões" (filter submitted_by = user.id,
// selo colorido por status — listRule cobre submitted_by = auth.id).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Send, CalendarDays, MapPin, Globe, RefreshCw } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { AGENDA_TIPOS, hojeISO, parteData } from '@/services/sst-agenda'
import { useAuth } from '@/hooks/use-auth'
import { BackToHub } from '@/components/student/BackToHub'

const inputCls =
  'w-full rounded-[10px] border border-[#E6E0D2] bg-white px-3 py-2 text-[13.5px] text-[#1C1B18] placeholder:text-[#B4AC9D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]'

const labelCls = 'mb-1 block text-[13px] font-bold text-[#1C1B18]'

const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]

type MinhaSugestao = {
  id: string
  title: string
  type: string
  start_date: string
  status: 'pendente' | 'publicado' | 'recusado'
  created: string
}

const SELA_STATUS: Record<MinhaSugestao['status'], { rotulo: string; classe: string }> = {
  pendente: {
    rotulo: 'Pendente',
    classe: 'bg-amber-100 text-amber-800 hover:bg-amber-100',
  },
  publicado: {
    rotulo: 'Publicado',
    classe: 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100',
  },
  recusado: {
    rotulo: 'Recusado',
    classe: 'bg-rose-100 text-rose-800 hover:bg-rose-100',
  },
}

// DATA PURA: mostra a parte AAAA-MM-DD gravada, sem converter fuso
// (new Date('2027-10-10') cai no dia 9 em horário de Brasília).
function fmtData(iso: string) {
  const pura = parteData(iso)
  if (!pura) return ''
  const [y, m, d] = pura.split('-').map(Number)
  if (!y || !m || !d) return pura
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

export default function SugerirEvento() {
  const { user } = useAuth()
  const [enviando, setEnviando] = useState(false)
  const [carregandoMinhas, setCarregandoMinhas] = useState(true)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState(false)
  const [minhas, setMinhas] = useState<MinhaSugestao[]>([])

  const hoje = useMemo(() => hojeISO(), [])

  async function carregarMinhas() {
    if (!user) return
    setCarregandoMinhas(true)
    try {
      const recs = await pb.collection('sst_agenda').getFullList({
        filter: `submitted_by='${user.id}'`,
        sort: '-created',
        fields: 'id,title,type,start_date,status,created',
      })
      setMinhas(
        recs.map((r: any) => ({
          id: r.id,
          title: r.title ?? '',
          type: r.type ?? '',
          start_date: r.start_date ?? '',
          status: (r.status ?? 'pendente') as MinhaSugestao['status'],
          created: r.created ?? '',
        })),
      )
    } catch {
      setMinhas([])
    } finally {
      setCarregandoMinhas(false)
    }
  }

  useEffect(() => {
    carregarMinhas()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    const formEl = e.currentTarget
    const fd = new FormData(formEl)
    const titulo = String(fd.get('title') || '').trim()
    const tipo = String(fd.get('type') || '')
    const data = String(fd.get('start_date') || '')
    const mode = String(fd.get('mode') || 'Presencial')
    const online = mode === 'Online'

    setErro('')
    if (!titulo || !tipo || !data) {
      setErro('Preencha título, tipo e data de início do evento.')
      return
    }
    if (!online && !String(fd.get('city') || '').trim()) {
      setErro('Informe a cidade do evento (ou marque a modalidade Online).')
      return
    }

    setEnviando(true)
    try {
      // status NÃO vai no create — a regra exige status:isset=false e o
      // servidor força 'pendente'. submitted_by é obrigatório na regra.
      // Upload via FormData (padrão do projeto, cf. submeter-artigo.ts).
      const imagem = fd.get('image')
      const upload = new FormData()
      upload.append('title', titulo)
      upload.append('organizer', String(fd.get('organizer') || '').trim())
      upload.append('type', tipo)
      upload.append('start_date', data)
      upload.append('end_date', String(fd.get('end_date') || ''))
      upload.append('mode', mode)
      upload.append('city', online ? '' : String(fd.get('city') || '').trim())
      upload.append(
        'uf',
        online
          ? ''
          : String(fd.get('uf') || '')
              .trim()
              .toUpperCase(),
      )
      upload.append('venue', String(fd.get('venue') || '').trim())
      upload.append('link', String(fd.get('link') || '').trim())
      upload.append('price', String(fd.get('price') || 'Gratuito'))
      upload.append(
        'description',
        String(fd.get('description') || '')
          .trim()
          .slice(0, 1000),
      )
      upload.append('contact_email', String(fd.get('contact_email') || '').trim())
      upload.append('submitted_by', user?.id || '')
      if (imagem instanceof File && imagem.size > 0) upload.append('image', imagem)
      await pb.collection('sst_agenda').create(upload)
      setOk(true)
      setErro('')
      carregarMinhas()
      formEl.reset()
    } catch {
      setErro('Não foi possível enviar a sugestão agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[#F6F3EC]">
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BackToHub />
          <Link
            to="/agenda-sst"
            className="inline-flex items-center gap-2 rounded-full border border-[#E6E0D2] bg-white px-4 h-10 text-sm font-semibold text-[#1C1B18] hover:bg-[#F4F1E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] focus-visible:ring-offset-2"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Ver Agenda SST
          </Link>
        </div>

        {ok && (
          <div
            role="status"
            className="mt-4 rounded-[14px] border border-[#E6E0D2] bg-white p-6 text-center"
          >
            <h2 className="font-serif text-[20px] font-bold text-[#1C1B18]">
              Recebemos sua sugestão — vamos revisar e publicar na Agenda SST.
            </h2>
          </div>
        )}

        <h1 className="mt-6 font-serif text-[26px] font-bold text-[#1C1B18]">Sugerir um evento</h1>
        <p className="mt-1 text-[13.5px] text-[#5C574C]">
          Conhece um congresso, feira, curso ou data importante de SST que não está na agenda? Envie
          a sugestão — a equipe editorial revisa antes de publicar.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="ev-title" className={labelCls}>
              Título do evento *
            </label>
            <input
              id="ev-title"
              name="title"
              className={inputCls}
              placeholder="Ex.: Congresso Brasileiro de SST 2027"
              maxLength={300}
              autoComplete="off"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-org" className={labelCls}>
                Organizador
              </label>
              <input
                id="ev-org"
                name="organizer"
                className={inputCls}
                maxLength={200}
                autoComplete="off"
                placeholder="Ex.: ABHO"
              />
            </div>
            <div>
              <label htmlFor="ev-tipo" className={labelCls}>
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
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-data" className={labelCls}>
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
            <div>
              <label htmlFor="ev-fim" className={labelCls}>
                Data de fim (opcional)
              </label>
              <input
                id="ev-fim"
                name="end_date"
                type="date"
                min={hoje}
                className={inputCls}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-mode" className={labelCls}>
                Modalidade
              </label>
              <select id="ev-mode" name="mode" className={inputCls} defaultValue="Presencial">
                <option>Presencial</option>
                <option>Online</option>
                <option>Híbrido</option>
              </select>
            </div>
            <div>
              <label htmlFor="ev-preco" className={labelCls}>
                Preço
              </label>
              <select id="ev-preco" name="price" className={inputCls} defaultValue="Gratuito">
                <option>Gratuito</option>
                <option>Pago</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="ev-city" className={labelCls}>
                Cidade
              </label>
              <input
                id="ev-city"
                name="city"
                className={inputCls}
                maxLength={120}
                autoComplete="off"
                placeholder="São Paulo"
              />
            </div>
            <div>
              <label htmlFor="ev-uf" className={labelCls}>
                UF
              </label>
              <select id="ev-uf" name="uf" className={inputCls} defaultValue="">
                <option value="">—</option>
                {UFS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="ev-venue" className={labelCls}>
                Local (venue)
              </label>
              <input
                id="ev-venue"
                name="venue"
                className={inputCls}
                maxLength={300}
                autoComplete="off"
                placeholder="Ex.: Expo Center Norte"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ev-link" className={labelCls}>
              Link oficial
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

          <div>
            <label htmlFor="ev-contato" className={labelCls}>
              E-mail de contato
            </label>
            <input
              id="ev-contato"
              name="contact_email"
              type="email"
              className={inputCls}
              autoComplete="email"
              defaultValue={user?.email || ''}
            />
          </div>

          <div>
            <label htmlFor="ev-desc" className={labelCls}>
              Descrição (até 1000 caracteres)
            </label>
            <textarea
              id="ev-desc"
              name="description"
              rows={4}
              maxLength={1000}
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="ev-image" className={labelCls}>
              Imagem (opcional)
            </label>
            <input
              id="ev-image"
              name="image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="block w-full text-[13px] text-[#5C574C] file:mr-3 file:rounded-[10px] file:border-0 file:bg-[#1C1B18] file:px-4 file:py-2 file:text-[13px] file:font-bold file:text-[#FAF8F3] hover:file:bg-[#3a3830]"
            />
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

        {/* Minhas sugestões */}
        <section aria-labelledby="minhas-sugestoes-titulo" className="mt-10">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="minhas-sugestoes-titulo"
              className="font-serif text-[19px] font-bold text-[#1C1B18]"
            >
              Minhas sugestões
            </h2>
            <button
              type="button"
              onClick={carregarMinhas}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E0D2] bg-white px-3 py-1.5 text-[12px] font-bold text-[#1C1B18] hover:bg-[#F4F1E8]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Atualizar
            </button>
          </div>

          {carregandoMinhas ? (
            <div className="mt-4 flex items-center gap-2 text-[13px] text-[#5C574C]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Carregando…
            </div>
          ) : minhas.length === 0 ? (
            <p className="mt-4 text-[13px] text-[#5C574C]">
              Você ainda não enviou nenhuma sugestão.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {minhas.map((s) => {
                const selo = SELA_STATUS[s.status] ?? SELA_STATUS.pendente
                return (
                  <li
                    key={s.id}
                    className="rounded-[14px] border border-[#E6E0D2] bg-white px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-[#1C1B18]">{s.title}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${selo.classe}`}
                      >
                        {selo.rotulo}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#8A8375]">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        {fmtData(s.start_date)}
                      </span>
                      {s.type && <span>{s.type}</span>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
