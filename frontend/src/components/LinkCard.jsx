import { useEffect, useState } from 'react'
import { Copy, ExternalLink, Eye, EyeOff, KeyRound } from 'lucide-react'
import { api, errorText } from '../lib/api'
import { Badge, Loading, Modal, SiteIcon, useToast } from './ui'

const logOpen = (id) => api.post(`/user/links/${id}/open-log`).catch(() => {})

function OpenButton({ link, className }) {
  return (
    <a className={className} href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => logOpen(link.id)}>
      <ExternalLink className="h-4 w-4" /> Open website
    </a>
  )
}

// Fetched only when this modal opens, and dropped when it closes.
function CredentialModal({ link, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [show, setShow] = useState(false)
  const toast = useToast()

  useEffect(() => {
    let current = true
    api.get(`/user/links/${link.id}/credentials`)
      .then((r) => current && setData(r.data))
      .catch((e) => current && setError(errorText(e)))
    return () => { current = false }
  }, [link.id])

  const copy = async (field, value, label) => {
    try {
      await navigator.clipboard.writeText(value)
      toast(`${label} copied to clipboard`)
      api.post(`/user/links/${link.id}/copy-log`, { field }).catch(() => {})
    } catch {
      toast('Your browser blocked copying. Select the text instead.', 'error')
    }
  }

  return (
    <Modal title={link.name} onClose={onClose}>
      {!data ? <Loading error={error} /> : (
        <div className="space-y-4">
          <div>
            <p className="mb-1 text-sm font-medium">Login email / username</p>
            <div className="flex gap-2">
              <input className="input" readOnly value={data.login_identifier} aria-label="Login email or username" />
              <button className="btn-secondary" onClick={() => copy('username', data.login_identifier, 'Login')} aria-label="Copy login"><Copy className="h-4 w-4" /></button>
            </div>
          </div>
          <div>
            <p className="mb-1 text-sm font-medium">Password</p>
            <div className="flex gap-2">
              <input className="input font-mono" readOnly aria-label="Password" value={show ? data.password : '••••••••••••'} />
              <button className="btn-secondary" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button className="btn-secondary" onClick={() => copy('password', data.password, 'Password')} aria-label="Copy password"><Copy className="h-4 w-4" /></button>
            </div>
          </div>
          {data.instructions && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{data.instructions}</p>}
          <OpenButton link={link} className="btn-primary w-full" />
        </div>
      )}
    </Modal>
  )
}

export default function LinkCard({ link }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="card flex flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600"><SiteIcon value={link.icon} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{link.name}</h3>
          <p className="text-xs text-slate-500">{link.category_name || 'Uncategorised'}</p>
        </div>
        <Badge on={link.is_active} />
      </div>
      <p className="my-3 line-clamp-3 flex-1 text-sm text-slate-600">{link.description || 'No description.'}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary flex-1" disabled={!link.has_credentials} onClick={() => setOpen(true)}
                title={link.has_credentials ? undefined : 'No credentials set up yet'}>
          <KeyRound className="h-4 w-4" /> View credentials
        </button>
        <OpenButton link={link} className="btn-primary flex-1" />
      </div>
      {open && <CredentialModal link={link} onClose={() => setOpen(false)} />}
    </article>
  )
}
