import { useState } from 'react'
import { ExternalLink, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { api, errorText } from '../../lib/api'
import { Badge, Confirm, Form, ICONS, Loading, Modal, PageHeader, Pager, SiteIcon, Table, useLoad, useToast } from '../../components/ui'

export const iconHint = `Built-in name (${Object.keys(ICONS).join(', ')}) or an https:// image URL.`

export default function Links() {
  const [filters, setFilters] = useState({ q: '', category_id: '', is_active: '', page: 1 })
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const toast = useToast()
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error, reload } = useLoad('/admin/links', params)
  const categories = useLoad('/admin/categories').data?.items || []
  const filter = (name) => (e) => setFilters({ ...filters, [name]: e.target.value, page: 1 })
  const options = categories.map((c) => ({ value: c.id, label: c.name }))

  const save = async (v) => {
    const body = { ...v, category_id: v.category_id ? Number(v.category_id) : null, description: v.description || null, notes: v.notes || null, icon: v.icon || null }
    await (editing.id ? api.put(`/admin/links/${editing.id}`, body) : api.post('/admin/links', body))
    toast('Link saved')
    setEditing(null)
    reload()
  }
  const toggle = (link) => api.patch(`/admin/links/${link.id}/status`, { is_active: !link.is_active })
    .then(reload).catch((e) => toast(errorText(e), 'error'))

  return (
    <>
      <PageHeader title="Manage Links">
        <button className="btn-primary" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add link</button>
      </PageHeader>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <input className="input" placeholder="Search links…" aria-label="Search links" value={filters.q} onChange={filter('q')} />
        <select className="input" aria-label="Category filter" value={filters.category_id} onChange={filter('category_id')}>
          <option value="">All categories</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="input" aria-label="Status filter" value={filters.is_active} onChange={filter('is_active')}>
          <option value="">All statuses</option><option value="true">Active</option><option value="false">Disabled</option>
        </select>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <Table rows={data.items} empty="No links found." columns={[
            { label: 'Link', render: (l) => (
              <div className="flex items-center gap-3"><SiteIcon value={l.icon} />
                <div><p className="font-medium">{l.name}</p><p className="max-w-xs truncate text-xs text-slate-500">{l.url}</p></div></div>) },
            { label: 'Category', render: (l) => l.category_name || '—' },
            { label: 'Assigned', render: (l) => l.assignment_count },
            { label: 'Status', render: (l) => <Badge on={l.is_active} /> },
            { label: 'Actions', render: (l) => (
              <div className="flex">
                <a className="icon-btn" href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Test ${l.name}`} title="Open URL"><ExternalLink className="h-4 w-4" /></a>
                <button className="icon-btn" onClick={() => setEditing(l)} aria-label={`Edit ${l.name}`} title="Edit"><Pencil className="h-4 w-4" /></button>
                <button className="icon-btn" onClick={() => toggle(l)} aria-label={`${l.is_active ? 'Disable' : 'Enable'} ${l.name}`} title={l.is_active ? 'Disable' : 'Enable'}><Power className="h-4 w-4" /></button>
                <button className="icon-btn" onClick={() => setRemoving(l)} aria-label={`Delete ${l.name}`} title="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>) },
          ]} />
          <Pager data={data} onPage={(page) => setFilters({ ...filters, page })} />
        </>
      )}
      {editing && (
        <Modal title={editing.id ? 'Edit link' : 'Add link'} onClose={() => setEditing(null)}>
          <Form initial={editing} onSubmit={save} onCancel={() => setEditing(null)} fields={[
            { name: 'name', label: 'Link name', required: true },
            { name: 'url', label: 'Website URL', type: 'url', required: true, placeholder: 'https://' },
            { name: 'description', label: 'Description', type: 'textarea' },
            { name: 'category_id', label: 'Category', type: 'select', options, empty: 'Uncategorised' },
            { name: 'icon', label: 'Custom icon', hint: iconHint },
            { name: 'notes', label: 'Notes (admin only)', type: 'textarea' },
            { name: 'is_active', label: 'Active', type: 'checkbox' },
          ]} />
        </Modal>
      )}
      {removing && (
        <Confirm title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}
                 message={removing.assignment_count
                   ? `This link is assigned ${removing.assignment_count} time(s). Deleting it permanently removes those assignments and their stored credentials. To keep them, disable the link instead.`
                   : 'This permanently deletes the link.'}
                 onConfirm={async () => {
                   // Without force the server refuses if assignments appeared since the list loaded.
                   await api.delete(`/admin/links/${removing.id}`, { params: { force: removing.assignment_count > 0 } })
                   toast('Link deleted'); reload()
                 }} />
      )}
    </>
  )
}
