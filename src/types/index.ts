import { RecordModel } from 'pocketbase'

export interface User extends RecordModel {
  name: string
  email: string
  role: 'admin' | 'student'
  contract_end_date?: string
  phone?: string
  professional_profile?: string
  professional_tags?: string[]
  avatar?: string
  city?: string
  state?: string
  plan_tier?: 'free' | 'prata' | 'ouro'
  subscription_billing?: 'monthly' | 'yearly' | 'none'
  email_verificado?: boolean
  /** Colunista voluntário (contrapartida Plano Prata) — migr. 0195/0197. */
  columnist?: boolean
  column_name?: string
  columnist_terms_accepted_at?: string | null
}

export interface EmailLog extends RecordModel {
  recipient_email: string
  recipient_name: string
  email_type:
    | 'lead'
    | 'activation_free'
    | 'activation_paid'
    | 'payment_confirmed'
    | 'upgrade'
    | 'brevo_sync'
  sent: boolean
  sent_at: string | null
  brevo_synced: boolean
  brevo_list_id: number
  brevo_status: number
  error_message: string
  user?: string
  subscription?: string
  expand?: { user?: User; subscription?: RecordModel }
}

export interface Course extends RecordModel {
  title: string
  description: string
  category: string
  panda_video_id: string
  price: number
  thumbnail: string
  is_free?: boolean
  /** PASSO 1A: instrutores do curso (relation múltipla -> instructors) */
  instructors?: string[]
  /** PASSO 1A: curso "Em breve" — só no catálogo, sem acesso */
  coming_soon?: boolean
  /** PASSO 1A: rótulo curto de lançamento, ex.: "Março de 2027" */
  launch_label?: string
  /** PASSO 1 (venda): subtítulo curto, ex.: "Com Aljan Machado, da Arkhe Consultoria" */
  subtitle?: string
  /** PASSO 1 (venda): apresentação do curso (texto longo) */
  intro?: string
  /** PASSO 1 (venda): um item por linha — "Ao final, você terá referências para" */
  outcomes?: string
  /** PASSO 1 (venda): texto curto, ex.: "6 horas" */
  workload?: string
  /** PASSO 1 (venda): nível, opcional */
  level?: string
  expand?: { instructors?: Instructor[] }
}

export interface Module extends RecordModel {
  title: string
  order: number
  course: string
  /** PASSO 1 (venda): descrição curta do módulo */
  description?: string
  /** PASSO 1 (venda): um tópico por linha — "O que você vai ver" */
  topics?: string
}

export interface Lesson extends RecordModel {
  title: string
  description: string
  panda_video_id: string
  order: number
  module: string
}

export interface Material extends RecordModel {
  title: string
  file: string
  module: string
}

export interface Quiz extends RecordModel {
  title: string
  order: number
  module: string
}

export interface QuizQuestion extends RecordModel {
  quiz: string
  question: string
  options: string[]
  correct_option: string
  explanation?: string
}

export interface Magazine extends RecordModel {
  title: string
  summary: string
  fliphtml5_link: string
  embed_code?: string
  thumbnail: string
  is_featured: boolean
  is_free?: boolean
  language?: 'pt-BR' | 'es' | string
  /** Leitor próprio (Bloco 2) */
  preview_pages?: number
  toc?: unknown
  page_count?: number
  page_ratio?: number
  pages_ready?: boolean
  reader_source?: 'fliphtml5' | 'native' | string
}

export interface SupportMessage extends RecordModel {
  user: string
  subject: string
  message: string
  status: 'pending' | 'answered'
  expand?: { user?: User }
}

export interface News extends RecordModel {
  title: string
  content: string
  category?: string
  image: string | string[]
  images?: string[]
}

export interface Payment extends RecordModel {
  user: string
  amount: number
  status: 'pending' | 'paid' | 'failed'
  ipag_id: string
  product_type: string
  course_id?: string
  mentorship_id?: string
  magazine_id?: string
  billing_cycle?: 'monthly' | 'yearly'
  installments?: number
  promo_applied?: boolean
  selected_slots?: AvailableSlot[]
  expand?: { user?: User }
}

export interface LiveSession extends RecordModel {
  title: string
  description: string
  panda_video_id: string
  status: 'scheduled' | 'live' | 'finished'
  scheduled_at: string
  instructor_name?: string
  instructor_bio?: string
  instructor_photo?: string
  mentor?: string
  instructor?: string
  expand?: { mentor?: Mentor; instructor?: Instructor }
}

export interface LiveMessage extends RecordModel {
  user?: string
  session?: string
  content: string
  is_question: boolean
  speaker_name?: string
  author_name?: string
  status?: 'pending' | 'active' | 'answered' | 'hidden'
  expand?: { user?: User }
}

export interface LessonCompletion extends RecordModel {
  user: string
  lesson: string
}

export interface LessonRating extends RecordModel {
  user: string
  lesson: string
  rating: number
  comment: string
  expand?: { user?: User }
}

export interface AvailableSlot {
  date: string
  time: string
}

export interface Mentor extends RecordModel {
  name: string
  mini_cv: string
  topics: string
  photo: string
  email?: string
  meeting_link?: string
}

/** Faixa de horário da agenda semanal do mentor (mentor_availability) */
export interface MentorAvailability extends RecordModel {
  mentor: string
  weekday: number // 0 = domingo ... 6 = sábado
  start_time: string // "19:00"
  end_time: string // "22:00"
  active?: boolean
}

/** Data bloqueada na agenda do mentor (mentor_blocked_dates) */
export interface MentorBlockedDate extends RecordModel {
  mentor: string
  date: string
  reason?: string
}

/** Reserva de sessão de mentoria (mentorship_bookings) */
export interface MentorshipBooking extends RecordModel {
  mentorship: string
  mentor: string
  user: string
  payment?: string
  start_at: string
  end_at: string
  status: 'reservado' | 'confirmado' | 'cancelado' | 'concluido'
  expires_at?: string
  meeting_link?: string
  notes?: string
  expand?: { user?: User; mentor?: Mentor; mentorship?: Mentorship }
}

/** Slot explícito do novo modelo de agenda (mentorship_slots) */
export interface MentorshipSlot extends RecordModel {
  mentorship: string
  mentor?: string
  start_at: string
  end_at: string
  status: 'livre' | 'reservado' | 'vendido' | 'bloqueado'
  booking?: string
}

/** Dia de horários livres retornado por GET /backend/v1/mentorias/{id}/horarios?mes=AAAA-MM */
export interface MentorshipHorariosDia {
  date: string
  slots: string[]
}

export interface MentorshipHorarios {
  mentorship_id: string
  mentor_id?: string
  session_minutes: number
  /** Preço cheio da mentoria (fonte: mentorships.price, calculado no servidor). */
  price: number
  /** Preço com o desconto de 30% Prata/Ouro já aplicado (calculado no servidor). */
  price_subscriber: number
  mes: string
  total: number
  days: MentorshipHorariosDia[]
}

export interface Instructor extends RecordModel {
  name: string
  bio: string
  photo: string
  topics: string
}

export interface Mentorship extends RecordModel {
  title: string
  description: string
  price: number
  scheduling_link: string
  mentor_name: string
  available_dates: string
  is_free?: boolean
  mentor_bio?: string
  mentor_photo?: string
  mentor?: string
  available_slots?: AvailableSlot[]
  expand?: { mentor?: Mentor }
  session_minutes?: number
  min_notice_hours?: number
  weeks_ahead?: number
  max_slots_per_purchase?: number
}

export interface Lead extends RecordModel {
  name: string
  email: string
  phone: string
  message: string
}

export interface SmtpSettings extends RecordModel {
  host: string
  port: number
  user: string
  password?: string
  sender_name: string
  sender_email: string
  encryption: 'SSL' | 'TLS' | 'None'
}

export interface EmailCampaign extends RecordModel {
  subject: string
  content: string
  total_recipients: number
  status: 'sent' | 'failed'
}

export interface Author extends RecordModel {
  name: string
  email: string
  phone?: string
  bio?: string
  photos?: string[]
  status: 'pending' | 'approved'
  user?: string
  /** Cargo / formação do autor. */
  role_title?: string
  /** "Cidade - UF". */
  city?: string
  /** LinkedIn / Instagram. */
  social?: string
}

export interface Article extends RecordModel {
  title: string
  content: string
  compliance_norms: boolean
  delivery_deadline?: string
  author: string
  magazine?: string
  article_photos?: string[]
  image_authorization?: { signed: boolean; name: string; date: string }
  article_authorization?: { signed: boolean; name: string; date: string }
  status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'em_revisao' | 'ajustes' | 'publicado'
  /** Tema do artigo (select da collection; "Outro" usa theme_other). */
  theme?: string
  theme_other?: string
  summary?: string
  /** Legendas/créditos das fotos (JSON [{ legenda, credito }]). */
  photo_captions?: { legenda: string; credito: string }[] | null
  accepted_terms_at?: string
  submitted_by?: string
  expand?: {
    author?: Author
    magazine?: Magazine
  }
}

export interface ProfessionalConnection extends RecordModel {
  professional_name: string
  email: string
  responses: Record<string, string>
  photos?: string[]
  edition_month?: string
  status: 'pending' | 'approved'
}

export interface SubmissionToken extends RecordModel {
  token: string
  type: 'article' | 'connection'
  expires_at: string
  used: boolean
}

export interface DocProject extends RecordModel {
  title: string
  description: string
  panda_video_id?: string
  youtube_url?: string
  presentation_photos?: string[]
  is_free?: boolean
}

export interface Simulado extends RecordModel {
  title: string
  description: string
  banner: string
  active: boolean
  access_count?: number
  is_free?: boolean
}

export interface SimuladoQuestion extends RecordModel {
  simulado: string
  question: string
  options: string[]
  correct_option: string
  comment?: string
}

export interface SimuladoSubmission extends RecordModel {
  user?: string
  simulado: string
  score?: number
  total_questions?: number
  percentage?: number
  completed_at?: string
  expand?: { simulado?: Simulado }
}

export interface Workplace extends RecordModel {
  professional_name: string
  job_title: string
  city: string
  description: string
  photos?: string[]
}

export interface SubscriptionPlan extends RecordModel {
  name: string
  description: string
  /** Valor MENSAL de referência (0 = Free). */
  price: number
  /** @deprecated não usado desde a reestruturação anual (Bloco 1). */
  price_yearly?: number
  is_coming_soon?: boolean
  interval: 'monthly' | 'yearly'
  features: string[]
  /** Promoção (Bloco 1): desconto no valor mensal com data de término. */
  promo_active?: boolean
  promo_monthly_price?: number
  promo_ends_at?: string
  promo_label?: string
  /** Preço fixo do Pix (opcional): preenchido, É o valor do Pix do plano. */
  pix_price?: number
}

export interface ItineraryStep {
  id: string
  title: string
  done: boolean
}

export interface MindMapNode {
  id: string
  text: string
  x: number
  y: number
  parentId?: string
  color?: string
}

export interface MindMapConnection {
  id: string
  from: string
  to: string
}

export interface MindMapData {
  nodes: MindMapNode[]
  connections: MindMapConnection[]
}

export interface StudentNote extends RecordModel {
  user: string
  title: string
  content: string
  itinerary_data: MindMapData | ItineraryStep[] | null
  is_public?: boolean
  shared_at?: string
  /** Etiquetas curtas (lista de textos). */
  tags?: string[] | null
  /** Nota fixada no topo da lista. */
  pinned?: boolean
  expand?: { user?: User }
}

export interface ProfessionalCase extends RecordModel {
  user: string
  title: string
  content: string
  status?: 'pending' | 'approved'
  expand?: { user?: User }
}

export interface CaseComment extends RecordModel {
  case: string
  user: string
  content: string
  expand?: { user?: User }
}

export interface CaseLike extends RecordModel {
  user: string
  case: string
}

export interface PlatformAnnouncement extends RecordModel {
  title: string
  content: string
  type: 'Texto Customizado' | 'Novo Curso' | 'Documentário' | 'Mentoria' | 'Aula Ao Vivo'
  reference_id: string
  active: boolean
  priority: number
}

export interface AgentKnowledgeBase extends RecordModel {
  title: string
  content: string
  tags: string[]
  source: string
  active: boolean
}

export interface AgentMessage extends RecordModel {
  user: string
  content: string
  role: 'user' | 'assistant'
  conversation_id: string
  expand?: { user?: User }
}

export interface AgentLimitsConfig extends RecordModel {
  limit_free: number
  limit_prata: number
  limit_ouro: number
}

export interface KnowledgeEntry extends RecordModel {
  title: string
  type: 'pdf' | 'image' | 'link' | 'free_text' | 'json'
  file?: string
  url?: string
  raw_text?: string
  json_data?: unknown
  tags: string[]
  status: 'processing' | 'completed' | 'failed'
  error_message?: string
}

export interface KnowledgeChunk extends RecordModel {
  entry: string
  chunk_text: string
  tags: string[]
}

export interface KnowledgeSearchResult {
  text: string
  score: number
  title: string
  tags: string[]
}

export interface AccessEvent extends RecordModel {
  user: string
  area: string
  event_type: 'login' | 'page_view'
  meta?: Record<string, unknown>
  expand?: { user?: User }
}

export interface Banner extends RecordModel {
  title: string
  image: string
  location: 'Home - Topo' | 'Home - Meio' | 'Lateral dos Artigos' | 'Rodapé'
  destination_link: string
  active: boolean
}

// ----- App mobile (Dose do dia, sequência, push) -----

export interface DosePergunta extends RecordModel {
  questao_id: string
  ativa: boolean
  expand?: { questao_id?: SimuladoQuestion }
}

export interface DoseResposta extends RecordModel {
  usuario_id: string
  pergunta_id: string
  data: string
  acertou: boolean
  respondida_em: string
  expand?: { pergunta_id?: DosePergunta }
}

export interface SequenciaUsuario extends RecordModel {
  usuario_id: string
  sequencia_atual: number
  recorde: number
  ultima_data: string
}

export interface PushSubscription extends RecordModel {
  user: string
  endpoint: string
  p256dh: string
  auth: string
}

// Payload retornado pelo endpoint /backend/v1/dose/today.
export interface DoseDoDia {
  answered: boolean
  today: string
  question_id: string
  pergunta_id?: string
  acertou?: boolean
}

// Payload retornado pelo endpoint /backend/v1/dose/answer.
export interface DoseRespostaResult {
  ok: boolean
  acertou: boolean
  sequencia_atual: number
  recorde: number
  today: string
}

// Estatísticas de sequência da dose.
export interface SequenciaStats {
  sequencia_atual: number
  recorde: number
  ultima_data: string
}
