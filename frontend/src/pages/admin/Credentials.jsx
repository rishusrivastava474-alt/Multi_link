import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { api, errorText } from '../../lib/api'
import CredentialForm from '../../components/CredentialForm'
import { Badge, Confirm, Loading, PageHeader, Pager, Table, useAll, useLoad, useToast, when } from '../../components/ui'

export default function Credentials() {
  const [filters, setFilters] = useState({ user_id: '', link_id: '', page: 1 })
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error, reload } = useLoad('/admin/credentials', params)
  const users = useAll('/admin/users')
  const links = useAll('/admin/links')
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const toast = useToast()
  const filter = (name) => (e) => setFilters({ ...filters, [name]: e.target.value, page: 1 })
  const toggle = (c) => api.put(`/admin/credentials/${c.id}`, { is_active: !c.is_active })
    .then(reload).catch((e) => toast(errorText(e), 'error'))

  return (
    <>
      <PageHeader title="Credential Management">
        <Link className="btn-primary" to="/admin/assignments"><Plus className="h-4 w-4" /> Add via assignments</Link>
      </PageHeader>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <select className="input" aria-label="Filter by user" value={filters.user_id} onChange={filter('user_id')}>
          <option value="">All users</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <select className="input" aria-label="Filter by link" value={filters.link_id} onChange={filter('link_id')}>
          <option value="">All links</option>{links.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <Table rows={data.items} empty="No credentials yet. Assign a link to a user first." columns={[
            { label: 'User', render: (c) => <span className="font-medium">{c.user_name}</span> },
            { label: 'Link', render: (c) => c.link_name },
            { label: 'Login', render: (c) => c.login_identifier },
            { label: 'Password', render: () => <span className="text-slate-400">Encrypted</span> },
            { label: 'Status', render: (c) => <Badge on={c.is_active} yes="Enabled" /> },
            { label: 'Updated', render: (c) => when(c.updated_at) },
            { label: 'Actions', render: (c) => (
              <div className="flex">
                <button className="icon-btn" title="Edit or reset" aria-label="Edit credentials" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></button>
                <button className="icon-btn" title={c.is_active ? 'Disable' : 'Enable'} aria-label={c.is_active ? 'Disable' : 'Enable'} onClick={() => toggle(c)}><Power className="h-4 w-4" /></button>
                <button className="icon-btn" title="Delete" aria-label="Delete credentials" onClick={() => setRemoving(c)}><Trash2 className="h-4 w-4" /></button>
              </div>) },
          ]} />
          <Pager data={data} onPage={(page) => setFilters({ ...filters, page })} />
        </>)}
      {editing && <CredentialForm credential={editing} title={`${editing.user_name} · ${editing.link_name}`} onClose={() => setEditing(null)} onSaved={reload} />}
      {removing && (
        <Confirm title="Delete credentials?" onClose={() => setRemoving(null)}
                 message={`${removing.user_name} will no longer have a login for ${removing.link_name}. The assignment stays.`}
                 onConfirm={async () => { await api.delete(`/admin/credentials/${removing.id}`); toast('Credentials deleted'); reload() }} />)}
    </>
  )
}
