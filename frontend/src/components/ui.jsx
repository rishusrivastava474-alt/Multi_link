import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  Briefcase, Building2, Calendar, ChartColumn, ChevronLeft, ChevronRight, Cloud, Code, Database,
  Eye, EyeOff, FileText, Folder, Globe, GraduationCap, KeyRound, Link2, Mail, Megaphone, Phone,
  Settings, ShieldCheck, ShoppingCart, Stethoscope, Users, Wallet, X,
} from 'lucide-react'
import { api, errorText } from '../lib/api'

export const ICONS = {
  globe: Globe, link: Link2, briefcase: Briefcase, users: Users, 'file-text': FileText,
  mail: Mail, building: Building2, wallet: Wallet, stethoscope: Stethoscope, database: Database,
  cloud: Cloud, shield: ShieldCheck, folder: Folder, chart: ChartColumn, settings: Settings,
  code: Code, cart: ShoppingCart, education: GraduationCap, megaphone: Megaphone, phone: Phone,
  calendar: Calendar, key: KeyRound,
}

export function SiteIcon({ value, className = 'h-5 w-5' }) {
  const [broken, setBroken] = useState(false)
  if (value?.toLowerCase().startsWith('https://') && !broken) {
    return <img src={value} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)}
                className={`${className} rounded object-contain`} />
  }
  const Icon = ICONS[value] || Globe
  return <Icon className={className} />
}

const ToastContext = createContext(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const timer = useRef()
  const show = useCallback((message, type = 'success') => {
    clearTimeout(timer.current)
    setToast({ message, type })
    timer.current = setTimeout(() => setToast(null), 3500)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
        {toast && (
          <div className={`rounded-lg px-4 py-2.5 text-sm text-white shadow-lg ${toast.type === 'error' ? 'bg-red-600' : 'bg-slate-900'}`}>
            {toast.message}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function Modal({ title, onClose, children }) {
  const ref = useRef()
  // A native modal dialog gives focus trapping and Escape handling.
  useEffect(() => { if (!ref.current.open) ref.current.showModal() }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }} aria-label={title}
            className="m-auto max-h-[90vh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-xl p-0 text-slate-800 shadow-2xl backdrop:bg-slate-900/50">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

export function Confirm({ title, message, action = 'Delete', onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const run = async () => {
    setBusy(true)
    try { await onConfirm(); onClose() } catch (e) { toast(errorText(e), 'error'); setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-slate-600">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-danger" disabled={busy} onClick={run}>{action}</button>
      </div>
    </Modal>
  )
}

export function PasswordInput(props) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className="input pr-10" />
      <button type="button" className="icon-btn absolute inset-y-0 right-1 my-auto h-8" onClick={() => setShow(!show)}
              aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  )
}

/**
 * fields: {name, label, type, required, options, hint, show(values)}
 * onSubmit receives the values; errors are shown inline.
 */
export function Form({ fields, initial = {}, submitLabel = 'Save', onSubmit, onCancel }) {
  const [values, setValues] = useState(() => Object.fromEntries(
    fields.map((f) => [f.name, initial[f.name] ?? (f.type === 'checkbox' ? true : '')])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }))

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { await onSubmit(values) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-3" autoComplete="off">
      {fields.map((f) => {
        const common = {
          name: f.name, value: values[f.name], required: f.required, placeholder: f.placeholder,
          onChange: (e) => set(f.name, e.target.value), className: 'input',
        }
        if (f.type === 'checkbox') {
          return (
            <label key={f.name} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={values[f.name]} onChange={(e) => set(f.name, e.target.checked)} />
              {f.label}
            </label>
          )
        }
        return (
          <label key={f.name} className="block text-sm">
            <span className="mb-1 block font-medium">{f.label}{f.required && <span className="text-red-600"> *</span>}</span>
            {f.type === 'textarea' ? <textarea {...common} rows={3} />
              : f.type === 'select' ? (
                <select {...common}>
                  <option value="">{f.empty || 'Select…'}</option>
                  {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : f.type === 'password' ? <PasswordInput {...common} autoComplete="new-password" />
                : <input {...common} type={f.type || 'text'} />}
            {f.hint && <span className="mt-1 block text-xs text-slate-500">{f.hint}</span>}
          </label>
        )
      })}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2 pt-2">
        {onCancel && <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>}
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  )
}

export function useLoad(url, params) {
  const [state, setState] = useState({ data: null, error: '' })
  const [version, setVersion] = useState(0)
  const key = JSON.stringify(params || {})
  useEffect(() => {
    let current = true // ignore responses that arrive after the query changed
    api.get(url, { params: JSON.parse(key) })
      .then((r) => current && setState({ data: r.data, error: '' }))
      .catch((e) => current && setState({ data: null, error: errorText(e) }))
    return () => { current = false }
  }, [url, key, version])
  return { ...state, reload: () => setVersion((v) => v + 1) }
}

export function Loading({ error }) {
  return <p className={`py-10 text-center text-sm ${error ? 'text-red-600' : 'text-slate-500'}`}>{error || 'Loading…'}</p>
}

export function PageHeader({ title, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

export function Badge({ on, yes = 'Active', no = 'Disabled' }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${on ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{on ? yes : no}</span>
}

export function Table({ columns, rows, empty = 'Nothing here yet.' }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>{columns.map((c) => <th key={c.label} className="px-4 py-3 font-medium">{c.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-slate-50">
              {columns.map((c) => <td key={c.label} className="px-4 py-3 align-middle">{c.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="py-8 text-center text-sm text-slate-500">{empty}</p>}
    </div>
  )
}

export function Pager({ data, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size))
  if (pages === 1) return null
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-sm">
      <button className="icon-btn disabled:opacity-30" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
      Page {data.page} of {pages}
      <button className="icon-btn disabled:opacity-30" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
    </div>
  )
}

export const when = (value) => new Date(value).toLocaleString()
export const actionLabel = (a) => a.replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** For dropdowns: the API caps page_size at 100, so walk the pages. */
export function useAll(url) {
  const [items, setItems] = useState([])
  useEffect(() => {
    let current = true
    ;(async () => {
      const all = []
      for (let page = 1; ; page++) {
        const { data } = await api.get(url, { params: { page, page_size: 100 } })
        all.push(...data.items)
        if (all.length >= data.total || !data.items.length) break
      }
      if (current) setItems(all)
    })().catch(() => {})
    return () => { current = false }
  }, [url])
  return items
}
