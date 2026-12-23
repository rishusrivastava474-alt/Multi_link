import axios from 'axios'

// Same-origin by default: Vite (dev) and Netlify (prod) proxy /api to the backend.
const config = {
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'X-Requested-With': 'PerLink' },
}
export const api = axios.create(config)
const bare = axios.create(config)

// The access token lives in memory only; the refresh token is an HttpOnly cookie.
let accessToken = null
let onExpired = () => {}
let pending = null

export const setToken = (token) => { accessToken = token }
export const setExpiredHandler = (fn) => { onExpired = fn }

export function refreshSession() {
  // One refresh at a time, across tabs too: reusing a rotated token ends the session.
  const run = () => bare.post('/auth/refresh').then((r) => {
    accessToken = r.data.access_token
    return r.data
  })
  pending ??= (navigator.locks ? navigator.locks.request('perlink-refresh', run) : run())
    .finally(() => { pending = null })
  return pending
}

api.interceptors.request.use((request) => {
  if (accessToken) request.headers.Authorization = `Bearer ${accessToken}`
  return request
})

api.interceptors.response.use(undefined, async (error) => {
  const { config: request, response } = error
  if (response?.status === 401 && !request._retried && !request.url.startsWith('/auth/login')) {
    request._retried = true
    try {
      await refreshSession()
    } catch {
      accessToken = null
      onExpired()
      throw error
    }
    return api(request)
  }
  throw error
})

export const errorText = (e) =>
  e?.response?.data?.error?.message || 'Could not reach the server. Please try again.'
