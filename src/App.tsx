import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/hooks/use-auth'
import { SubscriptionPlansProvider } from '@/hooks/use-subscription-plans'

import Layout from './components/Layout'
import AdminLayout from './components/AdminLayout'
import StudentLayout from './components/StudentLayout'
import StudentProfile from './pages/student/Profile'

import Index from './pages/Index'
import Cursos from './pages/Cursos'
import CourseDetails from './pages/CourseDetails'
import Mentorias from './pages/Mentorias'
import Revistas from './pages/Revistas'
import Noticias from './pages/Noticias'
import AgendaSST from './pages/AgendaSST'
import SugerirEvento from './pages/student/SugerirEvento'
import { AgendaGuard } from './components/AgendaGuard'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Ativar from './pages/Ativar'
import SubscriptionPending from './pages/SubscriptionPending'
import NotFound from './pages/NotFound'

import ArticleSubmission from './pages/public/ArticleSubmission'
import ProfessionalConnection from './pages/public/ProfessionalConnection'
import WorkplaceSubmission from './pages/public/WorkplaceSubmission'
import PublicSimulados from './pages/public/Simulados'
import SimuladoSession from './pages/public/SimuladoSession'
import Planos from './pages/Planos'
import Assinar from './pages/Assinar'
import Resgatar from './pages/Resgatar'

import StudentDashboard from './pages/student/Dashboard'
import CourseLesson from './pages/student/Lesson'
import StudentDocumentaries from './pages/student/Documentaries'
import DocumentaryViewer from './pages/student/DocumentaryViewer'
import StudentNotebook from './pages/student/Notebook'
import MinhaColuna from './pages/student/MinhaColuna'
import ColumnArticleEditor from './pages/student/ColumnArticleEditor'
import StudentSimulados from './pages/student/Simulados'
import SubmeterArtigo from './pages/student/SubmeterArtigo'
import MagazineReader from './pages/student/MagazineReader'
import CertificateIssued from './pages/student/CertificateIssued'
import CertificadoPage from './pages/student/CertificadoPage'
import MeusCertificados from './pages/student/MeusCertificados'
import MinhasMentorias from './pages/student/MinhasMentorias'
import MinhaAgendaMentor from './pages/student/MinhaAgendaMentor'
import PainelMentoriasAdmin from './pages/admin/PainelMentorias'

import AdminDashboard from './pages/admin/Dashboard'
import AdminAccessDashboard from './pages/admin/AccessDashboard'
import AdminCourses from './pages/admin/Courses'
import AdminCertificados from './pages/admin/Certificados'
import AdminCourseBuilder from './pages/admin/CourseBuilder'
import AdminMagazines from './pages/admin/Magazines'
import AdminVendas from './pages/admin/Vendas'
import AdminCupons from './pages/admin/Cupons'
import AdminEmpresas from './pages/admin/Empresas'
import AdminLives from './pages/admin/Lives'
import StudentLive from './pages/student/Live'
import StudentLiveSessions from './pages/student/LiveSessions'
import NewsDetails from './pages/NewsDetails'
import AdminMagazineArticles from './pages/admin/MagazineArticles'
import AdminMagazineConnections from './pages/admin/MagazineConnections'
import AdminMagazineWorkplaces from './pages/admin/MagazineWorkplaces'
import AdminMagazineSettings from './components/admin/MagazineHomeSettings'
import AdminNews from './pages/admin/News'
import AdminLeads from './pages/admin/Leads'
import AdminLeadImport from './pages/admin/LeadImport'
import AdminMentorships from './pages/admin/Mentorships'
import AdminMentores from './pages/admin/Mentores'
import AdminStudents from './pages/admin/Students'
import AdminDocumentaries from './pages/admin/Documentaries/List'
import AdminDocumentaryWizard from './pages/admin/Documentaries/Wizard'
import AdminSimulados from './pages/admin/Simulados/List'
import AdminSimuladoWizard from './pages/admin/Simulados/Wizard'
import DocumentaryPitch from './pages/public/DocumentaryPitch'
import AdminSubscriptionPlans from './pages/admin/SubscriptionPlans'
import AdminAnnouncements from './pages/admin/Announcements'
import AdminCases from './pages/admin/Cases'
import AdminEmailLog from './pages/admin/EmailLog'
import AdminAgentHub from './pages/admin/AgentHub'
import AdminProfessionalTags from './pages/admin/ProfessionalTags'
import AdminKnowledgeBase from './pages/admin/KnowledgeBase'
import AdminTermoColunista from './pages/admin/TermoColunista'
import AdminColunistas from './pages/admin/Colunistas'
import AdminAgendaSST from './pages/admin/AgendaSST'
import DiaDoTst from './pages/DiaDoTst'
import AdminDiaTst from './pages/admin/DiaTst'
import Convite from './pages/Convite'
import { MetaPixelTracker } from './components/MetaPixelTracker'
import PrivacyPolicy from './pages/PrivacyPolicy'

const App = () => (
  <BrowserRouter>
    <MetaPixelTracker />
    <AuthProvider>
      <SubscriptionPlansProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Index />} />
              <Route path="/cursos" element={<Cursos />} />
              <Route path="/cursos/:id" element={<CourseDetails />} />
              <Route path="/mentorias" element={<Mentorias />} />
              <Route path="/revistas" element={<Revistas />} />
              <Route path="/noticias" element={<Noticias />} />
              <Route path="/agenda-sst" element={<AgendaSST />} />
              <Route path="/noticias/:id" element={<NewsDetails />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/reset-password/:token" element={<ResetPassword />} />
              <Route path="/confirm-password-reset/:token" element={<ResetPassword />} />
              <Route path="/ativar" element={<Ativar />} />
              <Route path="/subscription-pending" element={<SubscriptionPending />} />

              <Route path="/submeter-artigo" element={<ArticleSubmission />} />
              <Route path="/conexao-profissional/:token" element={<ProfessionalConnection />} />
              <Route path="/meu-local-trabalho" element={<WorkplaceSubmission />} />

              <Route path="/simulados" element={<PublicSimulados />} />
              <Route path="/simulados/:id" element={<SimuladoSession />} />
              <Route path="/planos" element={<Planos />} />
              <Route path="/assinar" element={<Assinar />} />
              <Route path="/resgatar" element={<Resgatar />} />
              <Route path="/documentarios/:id" element={<DocumentaryPitch />} />
              <Route path="/convite" element={<Convite />} />
              <Route path="/politica-de-privacidade" element={<PrivacyPolicy />} />
              <Route path="/dia-do-tst" element={<DiaDoTst />} />
            </Route>

            <Route path="/anuncie" element={<Navigate to="/revistas" replace />} />
            <Route path="/anuncie-na-revista" element={<Navigate to="/revistas" replace />} />

            <Route path="/plataforma/documentarios/:id" element={<DocumentaryViewer />} />
            <Route path="/plataforma/simulados/:id" element={<SimuladoSession />} />

            {/* App mobile antigo (v0.0.556+): todas as rotas /app/* viram
                redirecionamento (replace) para o Hub novo em /plataforma. */}
            <Route path="/app" element={<Navigate to="/plataforma" replace />} />
            <Route path="/app/*" element={<Navigate to="/plataforma" replace />} />
            <Route path="/app/estudar" element={<Navigate to="/plataforma" replace />} />
            <Route path="/app/perfil" element={<Navigate to="/plataforma/perfil" replace />} />

            <Route element={<StudentLayout />}>
              <Route path="/plataforma" element={<StudentDashboard />} />
              <Route path="/plataforma/curso/:id" element={<CourseLesson />} />
              <Route path="/plataforma/curso/:id/aula" element={<CourseLesson />} />
              <Route path="/plataforma/curso/:id/aula/*" element={<CourseLesson />} />
              <Route path="/plataforma/curso/:id/modulo/*" element={<CourseLesson />} />
              <Route path="/plataforma/documentarios" element={<StudentDocumentaries />} />
              <Route path="/plataforma/caderno" element={<StudentNotebook />} />
              <Route path="/plataforma/submeter-artigo" element={<SubmeterArtigo />} />
              <Route path="/plataforma/minha-coluna" element={<MinhaColuna />} />
              <Route path="/plataforma/minha-coluna/artigo/:id" element={<ColumnArticleEditor />} />
              <Route path="/plataforma/simulados" element={<StudentSimulados />} />
              <Route path="/plataforma/revista/:id" element={<MagazineReader />} />
              <Route path="/plataforma/certificados/:id" element={<CertificadoPage />} />
              <Route path="/plataforma/meus-certificados" element={<MeusCertificados />} />
              <Route path="/plataforma/minhas-mentorias" element={<MinhasMentorias />} />
              <Route path="/plataforma/agenda-mentor" element={<MinhaAgendaMentor />} />
              <Route path="/plataforma/agora" element={<Navigate to="/plataforma" replace />} />
              <Route path="/plataforma/agora/*" element={<Navigate to="/plataforma" replace />} />
              <Route path="/plataforma/cases" element={<Navigate to="/plataforma" replace />} />
              <Route path="/plataforma/live/:id" element={<StudentLive />} />
              <Route path="/plataforma/live-sessions" element={<StudentLiveSessions />} />
              <Route path="/plataforma/perfil" element={<StudentProfile />} />
              <Route
                path="/plataforma/agenda-sst/sugerir"
                element={
                  <AgendaGuard>
                    <SugerirEvento />
                  </AgendaGuard>
                }
              />
            </Route>

            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/acessos" element={<AdminAccessDashboard />} />
              <Route path="/admin/cursos" element={<AdminCourses />} />
              <Route path="/admin/certificados" element={<AdminCertificados />} />
              <Route path="/admin/cursos/:id" element={<AdminCourseBuilder />} />
              <Route path="/admin/alunos" element={<AdminStudents />} />
              <Route path="/admin/mentorias" element={<AdminMentorships />} />
              <Route path="/admin/mentorias/sessoes" element={<PainelMentoriasAdmin />} />
              <Route path="/admin/mentores" element={<AdminMentores />} />
              <Route path="/admin/documentarios" element={<AdminDocumentaries />} />
              <Route path="/admin/documentarios/novo" element={<AdminDocumentaryWizard />} />
              <Route path="/admin/documentarios/:id/editar" element={<AdminDocumentaryWizard />} />
              <Route path="/admin/simulados" element={<AdminSimulados />} />
              <Route path="/admin/simulados/novo" element={<AdminSimuladoWizard />} />
              <Route path="/admin/simulados/:id/editar" element={<AdminSimuladoWizard />} />
              <Route path="/admin/revistas" element={<AdminMagazines />} />
              <Route path="/admin/revistas/artigos" element={<AdminMagazineArticles />} />
              <Route path="/admin/revistas/conexoes" element={<AdminMagazineConnections />} />
              <Route path="/admin/revistas/locais" element={<AdminMagazineWorkplaces />} />
              <Route path="/admin/revistas/configuracoes" element={<AdminMagazineSettings />} />
              <Route path="/admin/noticias" element={<AdminNews />} />
              <Route path="/admin/leads" element={<AdminLeads />} />
              <Route path="/admin/dia-tst" element={<AdminDiaTst />} />
              <Route path="/admin/leads/import" element={<AdminLeadImport />} />
              <Route path="/admin/vendas" element={<AdminVendas />} />
              <Route path="/admin/cupons" element={<AdminCupons />} />
              <Route path="/admin/empresas" element={<AdminEmpresas />} />
              <Route path="/admin/pagamentos" element={<Navigate to="/admin/vendas" replace />} />
              <Route path="/admin/lives" element={<AdminLives />} />
              <Route path="/admin/planos" element={<AdminSubscriptionPlans />} />
              <Route path="/admin/avisos" element={<AdminAnnouncements />} />
              <Route path="/admin/casos" element={<AdminCases />} />
              <Route path="/admin/email-log" element={<AdminEmailLog />} />
              <Route path="/admin/tags" element={<AdminProfessionalTags />} />
              <Route path="/admin/base-conhecimento" element={<AdminKnowledgeBase />} />
              <Route path="/admin/agente-ia" element={<AdminAgentHub />} />
              <Route path="/admin/termo-colunista" element={<AdminTermoColunista />} />
              <Route path="/admin/colunistas" element={<AdminColunistas />} />
              <Route path="/admin/agenda-sst" element={<AdminAgendaSST />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>{' '}
        </TooltipProvider>
      </SubscriptionPlansProvider>
    </AuthProvider>
  </BrowserRouter>
)

export default App
