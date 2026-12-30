import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { Loading, PageHeader, Pager, Table, useAll, useLoad } from '../components/ui'

const time = (value) => (value ? new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—')
const day = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

function UserFilter({ value, onChange }) {
  const users = useAll('/admin/users')
  return (
    <select className="input" aria-label="User" value={value} onChange={onChange}>
      <option value="">All users</option>
      {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
    </select>
  )
}

export default function Attendance() {
  const isAdmin = useAuth().user.role === 'admin'
  const [filters, setFilters] = useState({ user_id: '', date_from: '', date_to: '', page: 1 })
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error } = useLoad('/attendance', params)
  const filter = (name) => (e) => setFilters({ ...filters, [name]: e.target.value, page: 1 })

  const columns = [
    { label: 'Date', render: (a) => day(a.date) },
    ...(isAdmin ? [{ label: 'User', render: (a) => <span className="font-medium">{a.user_name}</span> }] : []),
    { label: 'Login time', render: (a) => time(a.login_at) },
    { label: 'Last active', render: (a) => time(a.last_active_at) },
    { label: 'Last logout', render: (a) => time(a.logout_at) },
    { label: 'Logout type', render: (a) => ({ manual: 'Manual', no_response: 'Auto (no response)' }[a.logout_reason] || '—') },
  ]

  return (
    <>
      <PageHeader title={isAdmin ? 'Attendance' : 'My Attendance'} />
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        {isAdmin && <UserFilter value={filters.user_id} onChange={filter('user_id')} />}
        <label className="flex items-center gap-2 text-sm">From <input type="date" className="input" value={filters.date_from} onChange={filter('date_from')} /></label>
        <label className="flex items-center gap-2 text-sm">To <input type="date" className="input" value={filters.date_to} onChange={filter('date_to')} /></label>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <Table rows={data.items} empty="No attendance recorded yet." columns={columns} />
          <Pager data={data} onPage={(page) => setFilters({ ...filters, page })} />
        </>
      )}
    </>
  )
}
