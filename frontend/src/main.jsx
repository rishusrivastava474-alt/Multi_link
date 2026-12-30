import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import {
  Activity, CalendarCheck, FolderOpen, KeyRound, LayoutDashboard, Link2, ListChecks, ShieldCheck, Tags, User, Users,
} from 'lucide-react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { Loading, ToastProvider } from './components/ui'
import Layout from './components/Layout'
import PresenceCheck from './components/PresenceCheck'
import Attendance from './pages/Attendance'
import Login from './pages/Login'
import Viewer from './pages/user/Viewer'
import Overview from './pages/admin/Overview'
import Links from './pages/admin/Links'
import Categories from './pages/admin/Categories'
import UsersPage from './pages/admin/Users'
import Assignments from './pages/admin/Assignments'
import Credentials from './pages/admin/Credentials'
import Logs from './pages/admin/Logs'
import Security from './pages/admin/Security'
import { Dashboard, MyActivity, MyCategories, MyLinks, Profile } from './pages/user/UserPages'
import './index.css'

const adminNav = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/links', label: 'Manage Links', icon: Link2 },
  { to: '/admin/categories', label: 'Manage Categories', icon: Tags },
  { to: '/admin/users', label: 'Manage Users', icon: Users },
  { to: '/admin/assignments', label: 'Link Assignments', icon: ListChecks },
  { to: '/admin/credentials', label: 'Credential Management', icon: KeyRound },
  { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/admin/logs', label: 'Activity Logs', icon: Activity },
  { to: '/admin/security', label: 'Security Settings', icon: ShieldCheck },
]
const userNav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/links', label: 'My Links', icon: Link2 },
  { to: '/categories', label: 'Categories', icon: FolderOpen },
  { to: '/attendance', label: 'My Attendance', icon: CalendarCheck },
  { to: '/activity', label: 'My Activity', icon: Activity },
  { to: '/profile', label: 'My Profile', icon: User },
]

// Frontend guard is for navigation only; the API enforces roles on every request.
function App() {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Login />
  if (user.role === 'admin') {
    return (
      <Routes>
        <Route element={<Layout nav={adminNav} />}>
          <Route path="/admin" element={<Overview />} />
          <Route path="/admin/links" element={<Links />} />
          <Route path="/admin/categories" element={<Categories />} />
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/admin/assignments" element={<Assignments />} />
          <Route path="/admin/credentials" element={<Credentials />} />
          <Route path="/admin/attendance" element={<Attendance />} />
          <Route path="/admin/logs" element={<Logs />} />
          <Route path="/admin/security" element={<Security />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    )
  }
  return (
    <>
    <PresenceCheck />
    <Routes>
      <Route element={<Layout nav={userNav} />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/links" element={<MyLinks />} />
        <Route path="/view/:id" element={<Viewer />} />
        <Route path="/categories" element={<MyCategories />} />
        <Route path="/attendance" element={<Attendance />} />
        <Route path="/activity" element={<MyActivity />} />
        <Route path="/profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider><App /></ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
