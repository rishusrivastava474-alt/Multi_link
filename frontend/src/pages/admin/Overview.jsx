import { Link2, ToggleRight, UserCheck, UserPlus, Users, UserX } from 'lucide-react'
import { actionLabel, Loading, PageHeader, useLoad, when } from '../../components/ui'

function Bars({ items }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.name} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-2 text-sm">
          <span className="truncate text-slate-600">{i.name}</span>
          <span className="h-2 rounded bg-slate-100"><span className="block h-2 rounded bg-indigo-500" style={{ width: `${(i.count / max) * 100}%` }} /></span>
          <span className="text-right tabular-nums">{i.count}</span>
        </li>
      ))}
    </ul>
  )
}

export default function Overview() {
  const { data, error } = useLoad('/admin/dashboard/stats')
  if (!data) return <Loading error={error} />
  const cards = [
    ['Total users', data.total_users, Users], ['Active users', data.active_users, UserCheck],
    ['Disabled users', data.disabled_users, UserX], ['Total links', data.total_links, Link2],
    ['Active links', data.active_links, ToggleRight], ['Link assignments', data.total_assignments, UserPlus],
  ]
  return (
    <>
      <PageHeader title="Overview" />
      {data.assignments_without_credentials > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">
          {data.assignments_without_credentials} assignment(s) still need credentials.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {cards.map(([label, value, Icon]) => (
          <div key={label} className="card p-4">
            <div className="flex items-center justify-between text-sm text-slate-500">{label}<Icon className="h-4 w-4" /></div>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Activity, last 7 days (UTC)</h2>
          <Bars items={data.activity_by_day.map((d) => ({ name: d.date.slice(5), count: d.count }))} />
          <h2 className="mb-3 mt-6 font-semibold">Links by category</h2>
          <Bars items={data.links_by_category} />
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Recent activity</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {data.recent_activity.map((e) => (
              <li key={e.id} className="py-2">
                <span className="font-medium">{e.user_name || 'Unknown'}</span> · {actionLabel(e.action)}
                <span className="block text-xs text-slate-500">{when(e.timestamp)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
