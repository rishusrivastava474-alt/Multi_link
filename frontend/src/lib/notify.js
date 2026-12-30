// Desktop notification and ringtone for the activity check.
let audio = null

export const notifyState = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

function unlockSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
  } catch { /* no sound support */ }
}

// Browsers allow sound only after a click or key press. Any one will do, so that
// ringing still works after a page reload.
window.addEventListener('pointerdown', unlockSound)
window.addEventListener('keydown', unlockSound)

/** Call from a click: browsers only allow the permission prompt after one. */
export async function enableAlerts() {
  unlockSound()
  if (notifyState() !== 'default') return notifyState()
  try {
    const result = await Notification.requestPermission()
    if (result === 'granted') showNotification('PerLink reminders are on', 'You will be alerted here for activity checks.')
    return result
  } catch {
    return notifyState()
  }
}

export function showNotification(title, body, options = {}) {
  if (notifyState() !== 'granted') return null
  try {
    const notification = new Notification(title, { body, ...options })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
    return notification
  } catch {
    return null // some mobile browsers do not allow this
  }
}

/**
 * Rings like a phone for up to `seconds`. Returns a function that stops it.
 * All rings are queued on the audio clock, because timers slow down in background tabs.
 */
export function startRinging(seconds) {
  if (!audio) return () => {}
  audio.resume()
  const tones = []
  const start = audio.currentTime
  for (let at = 0; at < seconds; at += 2) {
    for (const burst of [0, 0.6]) { // ring-ring ... pause
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.type = 'square'
      tone.frequency.setValueAtTime(950, start + at + burst)
      for (let i = 1; i < 8; i++) tone.frequency.setValueAtTime(i % 2 ? 750 : 950, start + at + burst + i * 0.05)
      volume.gain.value = 0.15
      tone.connect(volume).connect(audio.destination)
      tone.start(start + at + burst)
      tone.stop(start + at + burst + 0.4)
      tones.push(tone)
    }
  }
  return () => tones.forEach((tone) => tone.disconnect())
}
