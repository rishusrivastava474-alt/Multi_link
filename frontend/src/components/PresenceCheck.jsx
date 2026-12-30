import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { enableAlerts, notifyState, showNotification, startRinging } from '../lib/notify'
import { Modal, useToast } from './ui'

/** Asks "Are you active?" on a schedule set by the server; logs out if unanswered. */
export default function PresenceCheck() {
  const { presence, logout } = useAuth()
  const toast = useToast()
  const [dueAt, setDueAt] = useState(null) // when to ask next
  const [deadline, setDeadline] = useState(null) // set while the prompt is open
  const [left, setLeft] = useState(0)
  const [permission, setPermission] = useState(notifyState)
  const responseSeconds = useRef(10)

  const schedule = useCallback((info) => {
    if (!info) return
    responseSeconds.current = info.response_seconds
    setDeadline(null)
    setDueAt(Date.now() + info.check_in_seconds * 1000)
  }, [])

  useEffect(() => schedule(presence), [presence, schedule])

  // Wait until the check is due. Ask the server first: another tab may have answered.
  useEffect(() => {
    if (!dueAt) return
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/auth/presence')
        if (data.check_in_seconds > 5) return schedule(data)
      } catch { /* an expired session is handled by the API client */ }
      setLeft(responseSeconds.current)
      setDeadline(Date.now() + responseSeconds.current * 1000)
    }, Math.max(0, dueAt - Date.now()))
    return () => clearTimeout(timer)
  }, [dueAt, schedule])

  // Countdown while the prompt is open.
  useEffect(() => {
    if (!deadline) return
    const title = document.title
    document.title = '⚠ Are you active?'
    let flash = false
    const blink = setInterval(() => {
      flash = !flash
      document.title = flash ? '🔔 ANSWER NOW' : '⚠ Are you active?'
    }, 1000)
    const notification = showNotification(
      'PerLink: Are you active?',
      `Click here and answer within ${responseSeconds.current} seconds, or you will be logged out.`,
      { requireInteraction: true },
    )
    const stopRinging = startRinging((deadline - Date.now()) / 1000)
    let done = false
    const tick = setInterval(async () => {
      const seconds = Math.ceil((deadline - Date.now()) / 1000)
      setLeft(Math.max(0, seconds))
      if (seconds > 0 || done) return
      done = true
      clearInterval(tick)
      stopRinging()
      try {
        const { data } = await api.get('/auth/presence')
        if (data.check_in_seconds > 5) return schedule(data) // answered in another tab
      } catch { /* fall through to logout */ }
      await logout('no_response')
      toast('Logged out: you did not respond to the activity check.', 'error')
    }, 250)
    return () => {
      clearInterval(tick)
      clearInterval(blink)
      stopRinging()
      notification?.close()
      document.title = title
    }
  }, [deadline, logout, schedule, toast])

  const confirm = async () => {
    try {
      schedule((await api.post('/auth/presence')).data)
    } catch {
      toast('Could not confirm. Check your connection and try again.', 'error')
    }
  }

  return (
    <>
      {(permission === 'default' || permission === 'denied') && (
        <div className="card fixed bottom-4 right-4 z-40 max-w-xs border-amber-300 bg-amber-50 p-4 text-sm shadow-lg">
          <p className="font-semibold">Desktop notifications are off</p>
          {permission === 'default' ? (
            <>
              <p className="my-2 text-slate-600">Turn them on, or you may be logged out while working in another tab.</p>
              <button className="btn-primary w-full" onClick={() => enableAlerts().then(setPermission)}>Turn on notifications</button>
            </>
          ) : (
            <p className="mt-2 text-slate-600">They are blocked. Click the icon left of the address bar, set Notifications to Allow, then reload this page.</p>
          )}
        </div>
      )}
      {deadline && (
        <Modal title="Are you active?" onClose={confirm}>
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-center font-semibold text-red-700">⚠ Warning: answer now or you will be logged out</p>
          <p className="text-center text-sm text-slate-600">Automatic logout in</p>
          <p className="my-3 text-center text-5xl font-semibold tabular-nums text-red-600" aria-live="assertive">{left}s</p>
          <button className="btn-primary w-full" onClick={confirm} autoFocus>Yes, I&apos;m active</button>
        </Modal>
      )}
    </>
  )
}
