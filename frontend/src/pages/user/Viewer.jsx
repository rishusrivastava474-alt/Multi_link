import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, KeyRound, RotateCw } from 'lucide-react'
import { CredentialModal } from '../../components/LinkCard'
import { Loading, useLoad } from '../../components/ui'
import { api } from '../../lib/api'

/** Shows an assigned website inside PerLink. */
export default function Viewer() {
  const { id } = useParams()
  const { data: link, error } = useLoad(`/user/links/${id}`)
  const [showLogin, setShowLogin] = useState(false)
  const [round, setRound] = useState(0) // remount the frame to reload it
  const loaded = link && String(link.id) === id

  useEffect(() => {
    if (loaded) api.post(`/user/links/${id}/open-log`).catch(() => {})
  }, [loaded, id])

  if (!link) return <Loading error={error} />

  return (
    <div className="flex h-[calc(100vh-6rem)] flex-col gap-3 lg:h-[calc(100vh-4rem)]">
      <div className="flex flex-wrap items-center gap-2">
        <Link className="btn-secondary" to="/links"><ArrowLeft className="h-4 w-4" /> Back</Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{link.name}</h1>
        <button className="btn-secondary" onClick={() => setRound(round + 1)}><RotateCw className="h-4 w-4" /> Reload</button>
        {link.has_credentials && (
          <button className="btn-primary" onClick={() => setShowLogin(true)}><KeyRound className="h-4 w-4" /> View credentials</button>
        )}
      </div>
      <p className="text-xs text-slate-500">Page blank or login not working? This website may not allow opening inside other apps. Tell your admin.</p>
      {/* No allow-popups or allow-top-navigation: the site cannot open tabs or replace PerLink. */}
      <iframe key={`${id}-${round}`} src={link.url} title={link.name} referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
              className="card min-h-0 w-full flex-1" />
      {showLogin && <CredentialModal link={link} showOpen={false} onClose={() => setShowLogin(false)} />}
    </div>
  )
}
