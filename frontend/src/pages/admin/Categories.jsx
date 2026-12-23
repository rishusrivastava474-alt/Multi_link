import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '../../lib/api'
import { Confirm, Form, Loading, Modal, PageHeader, SiteIcon, Table, useLoad, useToast } from '../../components/ui'
import { iconHint } from './Links'

export default function Categories() {
  const { data, error, reload } = useLoad('/admin/categories')
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const toast = useToast()

  const save = async (v) => {
    const body = { name: v.name, description: v.description || null, icon: v.icon || null }
    await (editing.id ? api.put(`/admin/categories/${editing.id}`, body) : api.post('/admin/categories', body))
    toast('Category saved'); setEditing(null); reload()
  }

  return (
    <>
      <PageHeader title="Manage Categories">
        <button className="btn-primary" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add category</button>
      </PageHeader>
      {!data ? <Loading error={error} /> : (
        <Table rows={data.items} empty="No categories yet." columns={[
          { label: 'Category', render: (c) => <span className="flex items-center gap-3 font-medium"><SiteIcon value={c.icon || 'folder'} />{c.name}</span> },
          { label: 'Description', render: (c) => c.description || '—' },
          { label: 'Links', render: (c) => c.link_count },
          { label: 'Actions', render: (c) => (
            <div className="flex">
              <button className="icon-btn" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}><Pencil className="h-4 w-4" /></button>
              <button className="icon-btn" onClick={() => setRemoving(c)} aria-label={`Delete ${c.name}`}><Trash2 className="h-4 w-4" /></button>
            </div>) },
        ]} />
      )}
      {editing && (
        <Modal title={editing.id ? 'Edit category' : 'Add category'} onClose={() => setEditing(null)}>
          <Form initial={editing} onSubmit={save} onCancel={() => setEditing(null)} fields={[
            { name: 'name', label: 'Name', required: true },
            { name: 'description', label: 'Description', type: 'textarea' },
            { name: 'icon', label: 'Icon', hint: iconHint },
          ]} />
        </Modal>
      )}
      {removing && (
        <Confirm title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}
                 message={`${removing.link_count} link(s) in this category will become uncategorised. The links themselves are kept.`}
                 onConfirm={async () => { await api.delete(`/admin/categories/${removing.id}`); toast('Category deleted'); reload() }} />
      )}
    </>
  )
}
