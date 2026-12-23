import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { Form, useToast } from './ui'

export default function ChangePassword() {
  const { changePassword } = useAuth()
  const toast = useToast()
  const [round, setRound] = useState(0) // remount to clear the fields
  return (
    <div className="card p-5">
      <h2 className="mb-3 font-semibold">Change password</h2>
      <Form key={round} submitLabel="Change password"
            fields={[
              { name: 'current', label: 'Current password', type: 'password', required: true },
              { name: 'next', label: 'New password', type: 'password', required: true, hint: 'At least 10 characters, with a letter and a number.' },
              { name: 'again', label: 'Repeat new password', type: 'password', required: true },
            ]}
            onSubmit={async (v) => {
              if (v.next !== v.again) throw { response: { data: { error: { message: 'The new passwords do not match.' } } } }
              await changePassword(v.current, v.next)
              toast('Password changed. Other sessions were signed out.')
              setRound(round + 1)
            }} />
    </div>
  )
}
