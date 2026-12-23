import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, KeyRound, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { api, errorText } from '../../lib/api'
import { Badge, Confirm, Form, Loading, Modal, PageHeader, Pager, Table, useLoad, useToast } from '../../components/ui'

function Details({ id }) {
  const { data, error } = useLoad(`/admin/users/${id}`)
  if (!data) return <Loading error={error} />
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[8rem_1fr] gap-y-1">
        {[['Username', data.username], ['Email', data.email], ['Employee ID', data.employee_id || '—'], ['Status', data.is_active ? 'Active' : 'Disabled']]
          .map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="break-all">{v}</dd></div>)}
      </dl>
      <h3 className="font-semibold">Assigned links ({data.assignments.length})</h3>
      <ul className="divide-y divide-slate-100">
        {data.assignments.map((a) => (
          <li key={a.id} className="flex justify-between gap-2 py-2">{a.link_name}
            <span className="flex gap-2"><Badge on={a.is_active} /><Badge on={!!a.credential_id} yes="Has credentials" no="No credentials" /></span></li>))}
      </ul>
      <div className="flex gap-2">
        <Link className="btn-secondary" to={`/admin/assignments?user=${data.id}`}>Manage assignments</Link>
        <Link className="btn-secondary" to={`/admin/logs?user=${data.id}`}>View activity</Link>
      </div>
    </div>
  )
}

export default function Users() {
  const [filters, setFilters] = useState({ q: '', is_active: '', page: 1 })
  const [modal, setModal] = useState(null) // {type, user}
  const toast = useToast()
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error, reload } = useLoad('/admin/users', params)
  const close = () => setModal(null)
  const done = (message) => { toast(message); close(); reload() }
  const user = modal?.user

  const save = async (v) => {
    const body = { ...v, employee_id: v.employee_id || null }
    await (user.id ? api.put(`/admin/users/${user.id}`, body) : api.post('/admin/users', body))
    done('User saved')
  }
  const toggle = (u) => api.patch(`/admin/users/${u.id}/status`, { is_active: !u.is_active })
    .then(reload).catch((e) => toast(errorText(e), 'error'))

  const fields = [
    { name: 'full_name', label: 'Full name', required: true },
    { name: 'email', label: 'Email address', type: 'email', required: true },
    { name: 'username', label: 'Username', required: true, hint: '3–50 letters, numbers, dot, dash or underscore.' },
    ...(user?.id ? [] : [{ name: 'password', label: 'Initial password', type: 'password', required: true, hint: 'At least 10 characters, with a letter and a number.' }]),
    { name: 'employee_id', label: 'Employee ID' },
    { name: 'is_active', label: 'Active', type: 'checkbox' },
  ]
  const action = (label, Icon, onClick) => (
    <button className="icon-btn" onClick={onClick} aria-label={label} title={label}><Icon className="h-4 w-4" /></button>)

  return (
    <>
      <PageHeader title="Manage Users">
        <button className="btn-primary" onClick={() => setModal({ type: 'edit', user: {} })}><Plus className="h-4 w-4" /> Create user</button>
      </PageHeader>
      <div className="mb-3 grid gap-2 sm:grid-cols-[2fr_1fr]">
        <input className="input" placeholder="Search by name, email, username or employee ID" aria-label="Search users" value={filters.q}
               onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
        <select className="input" aria-label="Status filter" value={filters.is_active} onChange={(e) => setFilters({ ...filters, is_active: e.target.value, page: 1 })}>
          <option value="">All statuses</option><option value="true">Active</option><option value="false">Disabled</option>
        </select>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <Table rows={data.items} empty="No users found." columns={[
            { label: 'Name', render: (u) => <><p className="font-medium">{u.full_name}</p><p className="text-xs text-slate-500">{u.email}</p></> },
            { label: 'Username', render: (u) => u.username },
            { label: 'Employee ID', render: (u) => u.employee_id || '—' },
            { label: 'Status', render: (u) => <Badge on={u.is_active} /> },
            { label: 'Actions', render: (u) => (
              <div className="flex">
                {action(`View ${u.full_name}`, Eye, () => setModal({ type: 'view', user: u }))}
                {action(`Edit ${u.full_name}`, Pencil, () => setModal({ type: 'edit', user: u }))}
                {action(`Reset password for ${u.full_name}`, KeyRound, () => setModal({ type: 'reset', user: u }))}
                {action(`${u.is_active ? 'Disable' : 'Enable'} ${u.full_name}`, Power, () => toggle(u))}
                {action(`Delete ${u.full_name}`, Trash2, () => setModal({ type: 'delete', user: u }))}
              </div>) },
          ]} />
          <Pager data={data} onPage={(page) => setFilters({ ...filters, page })} />
        </>
      )}
      {modal?.type === 'view' && <Modal title={user.full_name} onClose={close}><Details id={user.id} /></Modal>}
      {modal?.type === 'edit' && (
        <Modal title={user.id ? 'Edit user' : 'Create user'} onClose={close}>
          <Form initial={user} fields={fields} onSubmit={save} onCancel={close} />
        </Modal>)}
      {modal?.type === 'reset' && (
        <Modal title={`Reset password: ${user.full_name}`} onClose={close}>
          <Form onCancel={close} submitLabel="Reset password"
                fields={[{ name: 'new_password', label: 'New password', type: 'password', required: true, hint: 'The user is signed out everywhere.' }]}
                onSubmit={async (v) => { await api.post(`/admin/users/${user.id}/reset-password`, v); done('Password reset') }} />
        </Modal>)}
      {modal?.type === 'delete' && (
        <Confirm title={`Delete ${user.full_name}?`} onClose={close}
                 message="This permanently deletes the account, its assignments and their credentials. Activity logs are kept. To keep the account, disable it instead."
                 onConfirm={async () => { await api.delete(`/admin/users/${user.id}`); toast('User deleted'); reload() }} />)}
    </>
  )
}
