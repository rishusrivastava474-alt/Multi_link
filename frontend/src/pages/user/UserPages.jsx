import { useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import ChangePassword from '../../components/ChangePassword'
import LinkCard from '../../components/LinkCard'
import { actionLabel, Form, Loading, PageHeader, Pager, SiteIcon, Table, useLoad, useToast, when } from '../../components/ui'

const Grid = ({ links }) => <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{links.map((l) => <LinkCard key={l.id} link={l} />)}</div>
const nothing = <p className="card p-6 text-center text-sm text-slate-500">No links are assigned to you yet.</p>

function byCategory(links) {
  const groups = new Map()
  for (const link of links) {
    const name = link.category_name || 'Uncategorised'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(link)
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b))
}

export function Dashboard() {
  const { data, error } = useLoad('/user/dashboard')
  if (!data) return <Loading error={error} />
  return (
    <>
      <PageHeader title={`Welcome, ${data.full_name}`} />
      <div className="mb-6 grid max-w-md grid-cols-2 gap-3">
        {[['Assigned links', data.total_assigned], ['Active links', data.active_links]].map(([label, value]) => (
          <div key={label} className="card p-4"><p className="text-sm text-slate-500">{label}</p><p className="text-3xl font-semibold">{value}</p></div>))}
      </div>
      {data.recent.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 font-semibold">Recently accessed</h2>
          <div className="flex flex-wrap gap-2">
            {data.recent.map((l) => <Link key={l.id} className="btn-secondary" to={`/links?q=${encodeURIComponent(l.name)}`}><SiteIcon value={l.icon} className="h-4 w-4" />{l.name}</Link>)}
          </div>
        </section>)}
      {!data.links.length && nothing}
      {byCategory(data.links).map(([name, links]) => (
        <section key={name} className="mb-6"><h2 className="mb-3 font-semibold">{name}</h2><Grid links={links} /></section>))}
    </>
  )
}

export function MyLinks() {
  const { data, error } = useLoad('/user/links')
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const category = params.get('category')
  if (!data) return <Loading error={error} />
  const links = data.items.filter((l) => l.name.toLowerCase().includes(q.toLowerCase())
    && (!category || (l.category_name || 'Uncategorised') === category))
  return (
    <>
      <PageHeader title={category || 'My Links'}>{category && <Link className="btn-secondary" to="/links">Show all</Link>}</PageHeader>
      <input className="input mb-4 max-w-md" placeholder="Search my links…" aria-label="Search my links" value={q} onChange={(e) => setQ(e.target.value)} />
      {links.length ? <Grid links={links} /> : data.items.length ? <p className="text-sm text-slate-500">No matches.</p> : nothing}
    </>
  )
}

export function MyCategories() {
  const { data, error } = useLoad('/user/links')
  if (!data) return <Loading error={error} />
  return (
    <>
      <PageHeader title="Categories" />
      {!data.items.length && nothing}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {byCategory(data.items).map(([name, links]) => (
          <Link key={name} to={`/links?category=${encodeURIComponent(name)}`} className="card flex items-center gap-3 p-4 hover:border-indigo-400">
            <SiteIcon value={links[0].category_icon || 'folder'} className="h-6 w-6 text-indigo-600" />
            <div><p className="font-semibold">{name}</p><p className="text-sm text-slate-500">{links.length} link(s)</p></div>
          </Link>))}
      </div>
    </>
  )
}

export function MyActivity() {
  const [page, setPage] = useState(1)
  const { data, error } = useLoad('/user/activity', { page })
  if (!data) return <Loading error={error} />
  return (
    <>
      <PageHeader title="My Activity" />
      <Table rows={data.items} columns={[
        { label: 'Time', render: (e) => when(e.timestamp) },
        { label: 'Action', render: (e) => actionLabel(e.action) },
        { label: 'Link', render: (e) => e.link_name || '—' },
        { label: 'IP address', render: (e) => e.ip_address || '—' },
      ]} />
      <Pager data={data} onPage={setPage} />
    </>
  )
}

export function Profile() {
  const { user, setUser } = useAuth()
  const toast = useToast()
  return (
    <>
      <PageHeader title="My Profile" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card h-fit p-5">
          <p className="mb-3 text-sm text-slate-500">{user.email} · @{user.username}{user.employee_id && ` · ID ${user.employee_id}`}</p>
          <Form initial={user} fields={[{ name: 'full_name', label: 'Full name', required: true }]}
                onSubmit={async (v) => { setUser((await api.put('/user/profile', v)).data); toast('Profile saved') }} />
        </div>
        <ChangePassword />
      </div>
    </>
  )
}
