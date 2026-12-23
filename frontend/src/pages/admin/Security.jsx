import { api, errorText } from '../../lib/api'
import ChangePassword from '../../components/ChangePassword'
import { Loading, PageHeader, Table, useLoad, useToast, when } from '../../components/ui'

export default function Security() {
  const { data, error, reload } = useLoad('/admin/security')
  const toast = useToast()
  const end = (id) => api.delete(`/admin/security/sessions/${id}`)
    .then(() => { toast('Session ended'); reload() }).catch((e) => toast(errorText(e), 'error'))
  return (
    <>
      <PageHeader title="Security Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChangePassword />
        {data && (
          <div className="card h-fit p-5 text-sm">
            <h2 className="mb-3 font-semibold">Current policy</h2>
            <ul className="space-y-1">
              <li>Access token lifetime: {data.policy.access_token_minutes} minutes</li>
              <li>Maximum session length: {data.policy.refresh_token_days} days</li>
              <li>Lockout: {data.policy.max_failed_logins} failed logins in {data.policy.lockout_window_minutes} minutes</li>
            </ul>
            <p className="mt-3 text-slate-500">These are set with environment variables on the server.</p>
          </div>)}
      </div>
      {!data ? <Loading error={error} /> : (
        <div className="mt-6 space-y-6">
          <section>
            <h2 className="mb-2 font-semibold">Active sessions</h2>
            <Table rows={data.sessions} columns={[
              { label: 'User', render: (s) => s.user_name },
              { label: 'IP address', render: (s) => s.ip_address },
              { label: 'Browser', render: (s) => <span className="block max-w-xs truncate" title={s.user_agent}>{s.user_agent || '—'}</span> },
              { label: 'Last refreshed', render: (s) => when(s.last_refreshed) },
              { label: '', render: (s) => s.current ? <span className="text-xs text-slate-500">This session</span>
                  : <button className="btn-secondary" onClick={() => end(s.id)}>End</button> },
            ]} />
          </section>
          <section>
            <h2 className="mb-2 font-semibold">Recent failed logins</h2>
            <Table rows={data.failed_logins.map((f, i) => ({ ...f, id: i }))} empty="None recorded." columns={[
              { label: 'Account', render: (f) => f.account },
              { label: 'IP address', render: (f) => f.ip_address },
              { label: 'Time', render: (f) => when(f.timestamp) },
            ]} />
          </section>
        </div>)}
    </>
  )
}
