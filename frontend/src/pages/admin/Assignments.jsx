import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { KeyRound, Power, Trash2 } from 'lucide-react'
import { api, errorText } from '../../lib/api'
import CredentialForm from '../../components/CredentialForm'
import { actionLabel, Badge, Confirm, Loading, PageHeader, Pager, Table, useAll, useLoad, useToast, when } from '../../components/ui'

function UserAssignments({ userId }) {
  const toast = useToast()
  const links = useAll('/admin/links')
  const user = useLoad(`/admin/users/${userId}`)
  const [historyPage, setHistoryPage] = useState(1)
  const history = useLoad('/admin/assignments/history', { user_id: userId, page: historyPage, page_size: 10 })
  const [selected, setSelected] = useState([])
  const [search, setSearch] = useState('')
  const [credentialFor, setCredentialFor] = useState(null)
  const [removing, setRemoving] = useState(null)

  if (!user.data) return <Loading error={user.error} />
  const assigned = new Set(user.data.assignments.map((a) => a.link_id))
  const available = links.filter((l) => !assigned.has(l.id) && l.name.toLowerCase().includes(search.toLowerCase()))
  const refresh = () => { user.reload(); history.reload() }
  const fail = (e) => toast(errorText(e), 'error')

  const assign = () => api.post('/admin/assignments', { user_id: Number(userId), link_ids: selected })
    .then(() => { toast('Links assigned. Now add credentials for each one.'); setSelected([]); refresh() }).catch(fail)
  const toggle = (a) => api.put(`/admin/assignments/${a.id}`, { is_active: !a.is_active }).then(refresh).catch(fail)
  // Load the saved username and instructions so editing starts from current values.
  const openCredential = async (a) => {
    try {
      const { data } = a.credential_id
        ? await api.get('/admin/credentials', { params: { user_id: userId, link_id: a.link_id } })
        : { data: { items: [] } }
      setCredentialFor({ assignment: a, credential: data.items[0] || null })
    } catch (e) { fail(e) }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[18rem_1fr]">
      <section className="card h-fit p-4">
        <h2 className="mb-2 font-semibold">Available links</h2>
        <input className="input mb-2" placeholder="Search…" aria-label="Search available links" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul className="max-h-80 overflow-y-auto">
          {available.map((l) => (
            <li key={l.id}>
              <label className="flex items-center gap-2 rounded px-1 py-1.5 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={selected.includes(l.id)}
                       onChange={(e) => setSelected(e.target.checked ? [...selected, l.id] : selected.filter((i) => i !== l.id))} />
                {l.name}{!l.is_active && <Badge on={false} />}
              </label>
            </li>))}
          {!available.length && <li className="py-2 text-sm text-slate-500">No more links to assign.</li>}
        </ul>
        <button className="btn-primary mt-3 w-full" disabled={!selected.length} onClick={assign}>Save assignments ({selected.length})</button>
      </section>
      <div className="min-w-0 space-y-4">
        <Table rows={user.data.assignments} empty="No links assigned yet." columns={[
          { label: 'Assigned link', render: (a) => <><p className="font-medium">{a.link_name}</p>{!a.link_active && <p className="text-xs text-amber-700">Link is disabled</p>}</> },
          { label: 'Access', render: (a) => <Badge on={a.is_active} /> },
          { label: 'Credentials', render: (a) => <Badge on={!!a.credential_id} yes="Configured" no="Missing" /> },
          { label: 'Assigned', render: (a) => when(a.assigned_at) },
          { label: 'Actions', render: (a) => (
            <div className="flex">
              <button className="icon-btn" title="Credentials" aria-label={`Credentials for ${a.link_name}`} onClick={() => openCredential(a)}><KeyRound className="h-4 w-4" /></button>
              <button className="icon-btn" title={a.is_active ? 'Disable' : 'Enable'} aria-label={`${a.is_active ? 'Disable' : 'Enable'} ${a.link_name}`} onClick={() => toggle(a)}><Power className="h-4 w-4" /></button>
              <button className="icon-btn" title="Remove" aria-label={`Remove ${a.link_name}`} onClick={() => setRemoving(a)}><Trash2 className="h-4 w-4" /></button>
            </div>) },
        ]} />
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Assignment history</h2>
          {history.data && (
            <>
              <ul className="divide-y divide-slate-100 text-sm">
                {history.data.items.map((e) => (
                  <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{actionLabel(e.action)}: {e.details?.link_name} <span className="text-slate-500">by {e.user_name || 'Unknown'}</span></span>
                    <span className="text-xs text-slate-500">{when(e.timestamp)}</span>
                  </li>))}
                {!history.data.items.length && <li className="py-2 text-slate-500">No history yet.</li>}
              </ul>
              <Pager data={history.data} onPage={setHistoryPage} />
            </>)}
        </section>
      </div>
      {credentialFor && (
        <CredentialForm assignmentId={credentialFor.assignment.id} credential={credentialFor.credential}
                        title={`Credentials: ${credentialFor.assignment.link_name}`}
                        onClose={() => setCredentialFor(null)} onSaved={refresh} />)}
      {removing && (
        <Confirm title={`Remove ${removing.link_name}?`} action="Remove" onClose={() => setRemoving(null)}
                 message="The user loses access and the credentials stored for this assignment are deleted. To keep them, disable the assignment instead."
                 onConfirm={async () => { await api.delete(`/admin/assignments/${removing.id}`); toast('Assignment removed'); refresh() }} />)}
    </div>
  )
}

export default function Assignments() {
  const [params, setParams] = useSearchParams()
  const users = useAll('/admin/users')
  const userId = params.get('user') || ''
  return (
    <>
      <PageHeader title="Link Assignments" />
      <select className="input mb-4 max-w-md" aria-label="Select a user" value={userId}
              onChange={(e) => setParams(e.target.value ? { user: e.target.value } : {})}>
        <option value="">Select a user…</option>
        {users.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.username}){u.is_active ? '' : ' — disabled'}</option>)}
      </select>
      {userId ? <UserAssignments key={userId} userId={userId} /> : <p className="text-sm text-slate-500">Choose a user to assign links.</p>}
    </>
  )
}
