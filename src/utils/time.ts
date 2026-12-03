const US_PER_MS = 1_000
const US_PER_SEC = 1_000_000

/**
 * Format integer microseconds to `MM:SS.mmm` or `H:MM:SS.mmm`.
 */
export function formatUs(us: number | null | undefined, showMs = true): string {
  if (us === null || us === undefined || !Number.isFinite(us)) {
    return '--:--'
  }
  const negative = us < 0
  const absUs = Math.round(Math.abs(us))
  const totalMs = Math.round(absUs / US_PER_MS)
  const ms = totalMs % 1000
  const totalSec = Math.floor(totalMs / 1000)
  const sec = totalSec % 60
  const totalMin = Math.floor(totalSec / 60)
  const min = totalMin % 60
  const hour = Math.floor(totalMin / 60)

  const mm = String(min).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  const mmm = String(ms).padStart(3, '0')

  const base = hour > 0 ? `${hour}:${mm}:${ss}` : `${mm}:${ss}`
  const formatted = showMs ? `${base}.${mmm}` : base
  return negative ? `-${formatted}` : formatted
}

/**
 * Format integer microseconds as signed milliseconds (e.g. `+12.3 ms`).
 */
export function formatSignedMs(us: number | null | undefined): string {
  if (us === null || us === undefined || !Number.isFinite(us)) {
    return '—'
  }
  const ms = us / US_PER_MS
  const sign = ms > 0 ? '+' : ''
  return `${sign}${ms.toFixed(1)} ms`
}

/**
 * Parse a time string (`HH:MM:SS.mmm`, `MM:SS.mmm`, `SS.mmm`, or `SS`) into integer microseconds.
 * Returns null if invalid.
 */
export function parseTimeToUs(input: string): number | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  // Pure numeric seconds (e.g. "125.5" or "30")
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const sec = Number(trimmed)
    return Number.isFinite(sec) ? Math.round(sec * US_PER_SEC) : null
  }

  const parts = trimmed.split(':')
  if (parts.length < 2 || parts.length > 3) return null

  const nums = parts.map((p) => Number(p))
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null

  let totalSec = 0
  if (parts.length === 2) {
    const [min, sec] = nums as [number, number]
    if (sec >= 60) return null
    totalSec = min * 60 + sec
  } else {
    const [hr, min, sec] = nums as [number, number, number]
    if (min >= 60 || sec >= 60) return null
    totalSec = hr * 3600 + min * 60 + sec
  }

  return Math.round(totalSec * US_PER_SEC)
}

export function usToSeconds(us: number): number {
  return us / US_PER_SEC
}

export function secondsToUs(sec: number): number {
  return Math.round(sec * US_PER_SEC)
}

export function clampUs(us: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(us)))
}

export function isTerminalJobStatus(status: string): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

/**
 * Format linear gain (0..16) to a readable string with dB equivalent.
 */
export function formatGainLabel(gain: number): string {
  if (gain <= 0) return '静音 (0.00x)'
  const db = 20 * Math.log10(gain)
  const dbSign = db >= 0 ? '+' : ''
  return `${gain.toFixed(2)}x (${dbSign}${db.toFixed(1)} dB)`
}
