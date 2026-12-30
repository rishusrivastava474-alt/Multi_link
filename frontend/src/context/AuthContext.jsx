import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, refreshSession, setExpiredHandler, setToken } from '../lib/api'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [presence, setPresence] = useState(null)

  const accept = useCallback((data) => {
    setToken(data.access_token)
    setUser(data.user)
    setPresence(data.presence)
  }, [])

  useEffect(() => {
    setExpiredHandler(() => setUser(null))
    refreshSession().then(accept).catch(() => {}).finally(() => setLoading(false))
  }, [accept])

  const login = async (identifier, password) =>
    accept((await api.post('/auth/login', { identifier, password })).data)

  const logout = async (reason = 'manual') => {
    // reason may be a click event when used directly as a button handler
    const params = { reason: reason === 'no_response' ? reason : 'manual' }
    await api.post('/auth/logout', null, { params }).catch(() => {})
    setToken(null)
    setUser(null)
  }

  const changePassword = async (current_password, new_password) =>
    accept((await api.post('/auth/change-password', { current_password, new_password })).data)

  return (
    <AuthContext.Provider value={{ user, setUser, presence, loading, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  )
}
