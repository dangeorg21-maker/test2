import React, { useEffect, useMemo, useRef, useState } from 'react'

// QnouveauPromoGraphic — STABLE v5 (JS)
// - Robust config loading (global -> dynamic JS -> JSON)
// - No endless loading
// - Remember me with TTL + optional auto-resume
// - Optional global single-use via /api/qnouveau/claim (fallback if missing)

const CLAIM_ENDPOINT = '/api/qnouveau/claim' // optional backend
const LS_ACCEPTED_KEY = 'qn_session_ok_v5'
const REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 7  // 7 days
const AUTOSTART_DELAY_MS = 800  // ms; set -1 to disable auto-start

function hasWebCrypto() {
  return typeof window !== 'undefined' && !!window.crypto?.subtle
}

async function sha256Hex(input) {
  if (!hasWebCrypto()) throw new Error('Secure hashing unavailable (crypto.subtle missing)')
  const enc = new TextEncoder()
  const data = enc.encode(input)
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  const bytes = Array.from(new Uint8Array(digest))
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('')
}

function normalizeCode(raw) {
  return raw.trim().toUpperCase()
}

async function loadCodeConfig() {
  // 1) Global
  if (typeof window !== 'undefined') {
    const g = window
    if (g.QNOUVEAU_CODE_CONFIG?.salt && Array.isArray(g.QNOUVEAU_CODE_CONFIG?.hashes)) {
      return { cfg: { salt: g.QNOUVEAU_CODE_CONFIG.salt, hashes: g.QNOUVEAU_CODE_CONFIG.hashes } }
    }
  }
  // 2) Dynamic JS next to this component
  try {
    const path = './qnouveau_code_hashes.js'
    const mod = await import(/* @vite-ignore */ path)
    const salt = mod?.QNOUVEAU_SALT ?? mod?.default?.salt
    const hashes = mod?.QNOUVEAU_HASHES ?? mod?.default?.hashes
    if (salt && Array.isArray(hashes)) return { cfg: { salt, hashes } }
  } catch {}
  // 3) JSON at root
  try {
    const res = await fetch('/qnouveau_code_hashes.json', { cache: 'no-store' })
    if (res.ok) {
      const json = await res.json()
      if (json?.salt && Array.isArray(json?.hashes)) return { cfg: { salt: json.salt, hashes: json.hashes } }
    }
  } catch {}
  return { cfg: { salt: '', hashes: [] }, error: 'Access system isn’t configured. Add qnouveau_code_hashes.js next to this component, or serve /qnouveau_code_hashes.json, or inject window.QNOUVEAU_CODE_CONFIG.' }
}

async function isValidCode(config, code, hashSet) {
  const hex = await sha256Hex(config.salt + code)
  return { ok: hashSet.has(hex), hash: hex }
}

async function claimGlobally(hash) {
  try {
    const res = await fetch(CLAIM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash }),
    })
    if (!res.ok) {
      if (res.status === 404) return { ok: true } // backend not present -> allow
      return { ok: false, reason: `server_${res.status}` }
    }
    const data = await res.json()
    if (data?.ok) return { ok: true }
    return { ok: false, reason: data?.reason ?? 'unknown' }
  } catch {
    return { ok: true } // network error -> allow so UX isn't blocked
  }
}

function remember(hash) {
  try { localStorage.setItem(LS_ACCEPTED_KEY, JSON.stringify({ hash, ts: Date.now() })) } catch {}
}
function remembered() {
  try {
    const raw = localStorage.getItem(LS_ACCEPTED_KEY)
    if (!raw) return null
    const obj = JSON.parse(raw)
    if (!obj?.hash || typeof obj?.ts !== 'number') return null
    return obj
  } catch { return null }
}
function isExpired(ts) { return Date.now() - ts > REMEMBER_TTL_MS }

export default function QnouveauPromoGraphic({ onStart }) {
  const [code, setCode] = useState('')
  const [status, setStatus] = useState('idle') // idle | checking | ok | error | resuming
  const [errorMsg, setErrorMsg] = useState('')
  const [config, setConfig] = useState({ salt: '', hashes: [] })
  const [configError, setConfigError] = useState('')
  const resumeTimer = useRef(null)

  const hashSet = useMemo(() => new Set(config?.hashes ?? []), [config])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      const { cfg, error } = await loadCodeConfig()
      if (!mounted) return
      if (error) setConfigError(error)
      if (cfg) setConfig(cfg)

      const prev = remembered()
      if (prev && cfg && cfg.hashes.includes(prev.hash) && !isExpired(prev.ts)) {
        setStatus('resuming')
        if (AUTOSTART_DELAY_MS >= 0) {
          resumeTimer.current = window.setTimeout(() => {
            setStatus('ok')
            if (onStart) onStart()
          }, AUTOSTART_DELAY_MS)
        }
      }
    })()
    return () => {
      mounted = false
      if (resumeTimer.current) window.clearTimeout(resumeTimer.current)
    }
  }, [onStart])

  async function handleStart() {
    try {
      setStatus('checking')
      setErrorMsg('')

      const normalized = normalizeCode(code)
      if (!normalized) {
        setStatus('error'); setErrorMsg('Please enter your access code.'); return
      }
      if (!config?.salt || !config?.hashes?.length) {
        setStatus('error'); setErrorMsg('Access system not configured yet. Please add qnouveau_code_hashes.js (or /qnouveau_code_hashes.json) and try again.'); return
      }
      if (!hasWebCrypto()) {
        setStatus('error'); setErrorMsg('Secure hashing isn’t available. Use https or a modern browser.'); return
      }

      const { ok, hash } = await isValidCode(config, normalized, hashSet)
      if (!ok || !hash) { setStatus('error'); setErrorMsg('That code isn’t valid. Double‑check and try again.'); return }

      const claim = await claimGlobally(hash)
      if (!claim.ok) {
        if (claim.reason === 'already_claimed') { setStatus('error'); setErrorMsg('This code has already been used.'); return }
        setStatus('error'); setErrorMsg('We’re having trouble verifying your code. Please try again.'); return
      }

      remember(hash)
      setStatus('ok')
      if (onStart) onStart()
    } catch (err) {
      console.error(err)
      setStatus('error'); setErrorMsg('Something went wrong. Please try again.')
    }
  }

  return (
    <div className="bg-zinc-50 min-h-screen flex items-center justify-center font-serif">
      <div className="max-w-3xl w-full p-12 text-center rounded-3xl border border-amber-300 bg-white shadow-xl relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-amber-50 via-white to-amber-100 opacity-60" />
        <div className="relative z-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight bg-gradient-to-r from-amber-600 to-yellow-400 bg-clip-text text-transparent">
            Q Nouveau Level Meter
          </h1>
          <p className="mt-4 text-lg text-zinc-700 italic">A new kind of intelligence for a new kind of world.</p>

          <div className="mt-8 mx-auto max-w-md text-left">
            {status === 'resuming' && (<p className="mb-3 text-sm text-amber-700 animate-pulse">Resuming your session…</p>)}
            <label htmlFor="qn-code" className="block text-sm font-medium text-zinc-700">Enter your access code</label>
            <div className="mt-2 flex gap-2">
              <input id="qn-code" type="text" inputMode="text" autoComplete="one-time-code" placeholder="e.g., QN-ABCD-EFGH-IJKL"
                className="flex-1 rounded-xl border border-amber-300 bg-white/80 px-4 py-3 text-base tracking-widest shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                value={code} onChange={(e) => setCode(e.target.value)} />
              <button onClick={handleStart} disabled={status === 'checking'}
                className="rounded-xl border-2 border-amber-500 bg-amber-600 px-6 py-3 text-base font-semibold text-white shadow hover:bg-amber-700 disabled:opacity-60">
                {status === 'checking' ? 'Checking…' : 'Start the Test'}
              </button>
            </div>
            {status === 'error' && (<p className="mt-2 text-sm text-red-600">{errorMsg}</p>)}
            {status === 'ok' && (<p className="mt-2 text-sm text-emerald-700">Code accepted. Launching test…</p>)}
          </div>

          <div className="mt-8 inline-block rounded-full border-2 border-amber-500 bg-amber-600 px-6 py-3 text-lg font-semibold text-white shadow">FREE</div>
          <p className="mt-6 text-sm text-zinc-500">Curiosity • Imagination • Questioning • Self‑Growth • Tech Literacy</p>
          <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm text-amber-800">
            If you want a new code, send an email to <a className="underline" href="mailto:info@qnouveau.com">info@qnouveau.com</a> and we will send you the code.
          </div>
        </div>
      </div>
    </div>
  )
}
