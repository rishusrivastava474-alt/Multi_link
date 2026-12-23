import { api } from '../lib/api'
import { Form, Modal, useToast } from './ui'

/** Create (no credentialId) or edit. Stored passwords are never sent back to the admin. */
export default function CredentialForm({ assignmentId, credential, title, onClose, onSaved }) {
  const toast = useToast()
  const editing = !!credential
  const save = async (v) => {
    const body = { login_identifier: v.login_identifier, instructions: v.instructions || null, is_active: v.is_active }
    if (v.password) body.password = v.password
    await (editing
      ? api.put(`/admin/credentials/${credential.id}`, body)
      : api.post('/admin/credentials', { ...body, assignment_id: assignmentId }))
    toast('Credentials saved')
    onSaved()
    onClose()
  }
  return (
    <Modal title={title} onClose={onClose}>
      <Form initial={credential || {}} onSubmit={save} onCancel={onClose} fields={[
        { name: 'login_identifier', label: 'Login email / username', required: true },
        { name: 'password', label: editing ? 'New password' : 'Login password', type: 'password', required: !editing,
          hint: editing ? 'Leave blank to keep the current password.' : 'Encrypted before it is stored.' },
        { name: 'instructions', label: 'Login instructions (shown to the user)', type: 'textarea' },
        { name: 'is_active', label: 'Credentials enabled', type: 'checkbox' },
      ]} />
    </Modal>
  )
}
