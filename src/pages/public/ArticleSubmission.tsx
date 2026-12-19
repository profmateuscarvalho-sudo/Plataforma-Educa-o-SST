// /submeter-artigo (página pública antiga): a submissão agora vive no Hub, em
// /plataforma/submeter-artigo. Logado, redireciona direto; sem login, vai ao
// login com volta para cá.
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'

export default function ArticleSubmission() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (pb.authStore.isValid) {
      navigate('/plataforma/submeter-artigo', { replace: true })
    } else {
      const volta = encodeURIComponent(location.pathname + location.search)
      navigate(`/login?redirect=${volta}`, { replace: true })
    }
  }, [navigate, location.pathname, location.search])

  return null
}
