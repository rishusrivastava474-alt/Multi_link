import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { actionLabel, Loading, PageHeader, Pager, Table, useLoad, when } from '../../components/ui'

export default function Logs() {
  const [search] = useSearchParams()
  const [filters, setFilters] = useState({ user_id: search.get('user') || '', action: '', date_from: '', date_to: '', page: 1 })
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error } = useLoad('/admin/activity-logs', { ...params, tz_offset: -new Date().getTimezoneOffset() })
  const options = useLoad('/admin/activity-logs/filters').data
  const filter = (name) => (e) => setFilters({ ...filters, [name]: e.target.value, page: 1 })
  return (
    <>
      <PageHeader title="Activity Logs" />
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className="input" aria-label="User" value={filters.user_id} onChange={filter('user_id')}>
          <option value="">All users</option>{options?.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select className="input" aria-label="Action" value={filters.action} onChange={filter('action')}>
          <option value="">All actions</option>{options?.actions.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm">From <input type="date" className="input" value={filters.date_from} onChange={filter('date_from')} /></label>
        <label className="flex items-center gap-2 text-sm">To <input type="date" className="input" value={filters.date_to} onChange={filter('date_to')} /></label>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <Table rows={data.items} empty="No matching activity." columns={[
            { label: 'Time', render: (e) => when(e.timestamp) },
            { label: 'User', render: (e) => e.user_name || (e.user_id ? `Deleted user #${e.user_id}` : 'Unknown') },
            { label: 'Action', render: (e) => actionLabel(e.action) },
            { label: 'Resource', render: (e) => e.resource_type ? `${e.resource_type} #${e.resource_id}` : '—' },
            { label: 'IP address', render: (e) => e.ip_address || '—' },
            { label: 'Details', render: (e) => <span className="text-xs text-slate-500">{e.details ? Object.entries(e.details).map(([k, v]) => `${k}: ${v}`).join(', ') : '—'}</span> },
          ]} />
          <Pager data={data} onPage={(page) => setFilters({ ...filters, page })} />
        </>)}
    </>
  )
}
