import { Link2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { enableAlerts } from '../lib/notify'
import { Form } from '../components/ui'

export default function Login() {
  const { login } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-7 shadow-2xl">
        <div className="mb-6 text-center">
          <Link2 className="mx-auto mb-2 h-8 w-8 text-indigo-600" />
          <h1 className="text-xl font-semibold">Sign in to PerLink</h1>
        </div>
        <Form submitLabel="Sign in"
              fields={[
                { name: 'identifier', label: 'Email or username', required: true },
                { name: 'password', label: 'Password', type: 'password', required: true },
              ]}
              onSubmit={(v) => {
                enableAlerts() // must run directly from the click, before any await
                return login(v.identifier, v.password)
              }} />
      </div>
    </div>
  )
}
