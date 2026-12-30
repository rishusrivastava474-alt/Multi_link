import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Link2, LogOut, Menu } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function Layout({ nav }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  return (
    <div className="min-h-screen lg:flex">
      <header className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white lg:hidden">
        <span className="flex items-center gap-2 font-semibold"><Link2 className="h-5 w-5" /> PerLink</span>
        <button onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Menu /></button>
      </header>
      <aside className={`${open ? 'flex' : 'hidden'} flex-col bg-slate-900 text-slate-300 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0`}>
        <Link to="/" className="hidden items-center gap-2 px-5 py-5 text-lg font-semibold text-white lg:flex">
          <Link2 className="h-5 w-5 text-indigo-400" /> PerLink
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end onClick={() => setOpen(false)}
                     className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800'}`}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <p className="truncate px-3 pb-2 text-xs text-slate-400">{user.full_name}</p>
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-slate-800">
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8"><Outlet /></main>
    </div>
  )
}
