import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, Radio, AlertCircle, ChevronDown, ChevronUp, Settings } from 'lucide-react'

// ─── Constants ────────────────────────────────────────────────────────────────

const APP_VERSION  = '1.3.10'
const HAMQSL_PROXY = 'https://hamqsl-proxy.fritz-a2e.workers.dev' // proxies hamqsl.com/solarxml.php
const NOAA_URL     = 'https://services.swpc.noaa.gov/text/3-day-forecast.txt'
const AUTO_REFRESH = 15 * 60 * 1000 // 15 minutes
const FETCH_TIMEOUT = 10 * 1000     // 10 seconds per request

const PROP_LINKS = [
  { name: 'DR2W DX Propagation',         desc: 'Europa · 10m · Live-Karte',          url: 'https://propagation.dr2w.de/dxprop.php?area=europe&band=10M&mode=1&time=utc' },
  { name: 'VOACAP HF Prediction',        desc: 'Point-to-Point HF-Vorhersage',       url: 'https://www.voacap.com/hf/' },
  { name: 'Proppy',                      desc: 'HF-Ausbreitungsprognose (Area)',      url: 'https://soundbytes.asia/proppy/area' },
  { name: 'NOAA Space Weather Dashboard',desc: 'Echtzeit-Weltraumwetter (NOAA)',      url: 'https://www.spaceweather.gov/communities/space-weather-enthusiasts-dashboard' },
  { name: 'QSL.net Propagation',         desc: 'DX-Ausbreitung & Ressourcen',        url: 'https://dx.qsl.net/propagation/index.html' },
  { name: 'DXView HF Perspective',       desc: 'Greyline & Bänder · JN58TC',         url: 'https://hf.dxview.org/perspective/JN58TC' },
  { name: 'Propagation-Reports',         desc: 'Archiv: tägliche Ausbreitungsberichte (PDF)', url: 'https://drive.google.com/drive/folders/1JR9fS9nVcE4OgJ92yxWjlv8E_CKmtbyM' },
]
const DX_LINKS = [
  { name: 'DX World',             desc: 'DX-Nachrichten & Expeditionsberichte',      url: 'https://dx-world.net/' },
  { name: 'NG3K Announced DX',    desc: 'Geplante DX-Expeditionen (täglich aktuell)', url: 'https://www.ng3k.com/misc/adxo.html' },
  { name: 'DX-World Timeline',    desc: 'Featured DXpeditions — Monats-Timeline',     url: 'https://www.hamradiotimeline.com/timeline/dxw_timeline_1_1.php' },
  { name: '425 DX News',          desc: 'Wöchentliches DX-Bulletin (425DXN)',         url: 'https://www.425dxn.org/' },
  { name: 'DXHeat Cluster',       desc: 'Live DX-Cluster mit Band-Filter',            url: 'https://dxheat.com/dxc/' },
  { name: 'DXMAPS',               desc: 'Echtzeit-DX-Spots auf Karte',               url: 'https://www.dxmaps.com/spots/map.php' },
  { name: 'Club Log Most Wanted', desc: 'DXCC Most-Wanted-Liste (weltweit)',          url: 'https://clublog.org/mostwanted.php' },
  { name: 'Holy Cluster (IARC)', desc: 'Live DX-Cluster der IARC',                   url: 'https://holycluster.iarc.org/' },
  { name: 'DXWatch',             desc: 'Live DX-Cluster-Spots & Filter',              url: 'https://dxwatch.com/' },
  { name: 'DX Cluster HA8TKS',   desc: 'Live DX-Cluster (HA8TKS)',                   url: 'https://dxcluster.ha8tks.hu/' },
  { name: '73 QRZ',              desc: 'DX-Spots & Amateurfunk-Community',            url: 'https://www.73qrz.com/' },
  { name: 'OpenHamClock',        desc: 'Weltzeituhr & Greyline für Funkamateure',     url: 'https://openhamclock.com/' },
  { name: 'HamClock Pro',        desc: 'Web-HamClock: Greyline-Karte, Solar-Indizes & Live-DX-Spots', url: 'https://hamclock.pro/' },
  { name: 'DX Contest Monitor',  desc: 'Live DX-Spots & Contest-Monitoring',         url: 'https://dxcontest.org/monitor.html' },
  { name: 'GDXF',                desc: 'German DX Foundation — DX-News & Informationen', url: 'https://www.gdxf.de/' },
  { name: 'DXLook',              desc: 'DX-Cluster, Spots & Rufzeichen-Suche',        url: 'https://dxlook.com/' },
  { name: 'HamDash',             desc: 'Echtzeit-Dashboard: Ausbreitung, DX-Spots, POTA, Contests & Greyline', url: 'https://hamdash.com/' },
  { name: 'Amateur Radio Frequency Germany', desc: 'Deutsche Amateurfunk-Frequenzbereiche (AFuV, Klassen A/E/N)', url: 'https://dirschedlf.github.io/Amateur-Radio-Frequency-Germany/' },
  { name: 'DXCC Analyzer Pro',   desc: 'ADIF-Logbuch-Analyse & DXCC-Tracking',        url: 'https://dirschedlf.github.io/Amateur-Radio-DXCC-Analyzer-Pro/' },
]

function resolveLinks(locator) {
  if (!locator || locator.length < 4) return PROP_LINKS
  return PROP_LINKS.map(l => ({
    ...l,
    url: l.url.replace('JN58TC', locator.toUpperCase()),
  }))
}

// Bands with their HamQSL group name.
// HamQSL provides one condition per group (day + night), shared by the bands in it.
const BANDS = [
  { name: '80 / 40m', group: '80m-40m' },
  { name: '30 / 20m', group: '30m-20m' },
  { name: '17 / 15m', group: '17m-15m' },
  { name: '12 / 10m', group: '12m-10m' },
]

// ─── Rating / colour helpers ──────────────────────────────────────────────────

function condStyle(cond) {
  const c = (cond || '').toLowerCase().trim()
  if (c === 'good') return { pill: 'bg-green-900/60 text-green-300 ring-1 ring-green-700', dot: 'bg-green-400', label: 'Good' }
  if (c === 'fair') return { pill: 'bg-amber-900/60 text-amber-300 ring-1 ring-amber-700', dot: 'bg-amber-400', label: 'Fair' }
  if (c === 'poor') return { pill: 'bg-red-900/60 text-red-300 ring-1 ring-red-700',       dot: 'bg-red-400',   label: 'Poor' }
  return               { pill: 'bg-gray-800 text-gray-500 ring-1 ring-gray-700',            dot: 'bg-gray-600', label: cond || '?' }
}

function sfiStyle(v) {
  const n = parseInt(v)
  if (isNaN(n)) return { card: 'bg-gray-900',        value: 'text-gray-400',    sub: 'text-gray-500',    label: '—' }
  if (n >= 200)  return { card: 'bg-emerald-950/50', value: 'text-emerald-300', sub: 'text-emerald-500', label: 'Exzellent' }
  if (n >= 150)  return { card: 'bg-green-950/50',   value: 'text-green-300',   sub: 'text-green-500',   label: 'Sehr gut' }
  if (n >= 120)  return { card: 'bg-teal-950/50',    value: 'text-teal-300',    sub: 'text-teal-500',    label: 'Gut' }
  if (n >= 90)   return { card: 'bg-amber-950/50',   value: 'text-amber-300',   sub: 'text-amber-500',   label: 'Mittel' }
  if (n >= 70)   return { card: 'bg-orange-950/50',  value: 'text-orange-300',  sub: 'text-orange-500',  label: 'Niedrig' }
  return               { card: 'bg-red-950/50',      value: 'text-red-300',     sub: 'text-red-500',     label: 'Sehr niedrig' }
}

function kStyle(v) {
  const n = parseInt(v)
  if (isNaN(n)) return { card: 'bg-gray-900',        value: 'text-gray-400',    sub: 'text-gray-500',    bar: 'bg-gray-600',    label: '—' }
  if (n <= 1)   return { card: 'bg-green-950/50',    value: 'text-green-300',   sub: 'text-green-500',   bar: 'bg-green-500',   label: 'Excellent' }
  if (n <= 3)   return { card: 'bg-amber-950/50',    value: 'text-amber-300',   sub: 'text-amber-500',   bar: 'bg-amber-400',   label: 'Good / Fair' }
  if (n === 4)  return { card: 'bg-orange-950/50',   value: 'text-orange-300',  sub: 'text-orange-500',  bar: 'bg-orange-500',  label: 'Poor' }
  if (n === 5)  return { card: 'bg-red-950/50',      value: 'text-red-300',     sub: 'text-red-500',     bar: 'bg-red-500',     label: 'Storm G1' }
  return              { card: 'bg-red-950/70',       value: 'text-red-200',     sub: 'text-red-400',     bar: 'bg-red-700',     label: `Storm G${n - 4}+` }
}

function aStyle(v) {
  const n = parseInt(v)
  if (isNaN(n)) return { card: 'bg-gray-900',        value: 'text-gray-400',    sub: 'text-gray-500',    label: '—' }
  if (n <= 7)   return { card: 'bg-green-950/50',    value: 'text-green-300',   sub: 'text-green-500',   label: 'Ruhig' }
  if (n <= 15)  return { card: 'bg-amber-950/50',    value: 'text-amber-300',   sub: 'text-amber-500',   label: 'Leicht unruhig' }
  if (n <= 29)  return { card: 'bg-orange-950/50',   value: 'text-orange-300',  sub: 'text-orange-500',  label: 'Unruhig' }
  if (n <= 49)  return { card: 'bg-red-950/50',      value: 'text-red-300',     sub: 'text-red-500',     label: 'Aktiv' }
  return              { card: 'bg-red-950/70',       value: 'text-red-200',     sub: 'text-red-400',     label: 'Sturm' }
}

// Interplanetary Bz: negative (southward) promotes geomagnetic storms
function bzStyle(v) {
  const n   = parseFloat(v)
  const fmt = isNaN(n) ? '?' : (n > 0 ? `+${n}` : `${n}`)
  if (isNaN(n) || n >= 0) return { label: `${fmt} nT`, cls: 'text-gray-200' }
  if (n >= -10)           return { label: `${fmt} nT`, cls: 'text-amber-300' }
  return                         { label: `${fmt} nT`, cls: 'text-red-300' }
}

// Proton flux — NOAA S-scale: S1 ≥ 10 pfu, S2 ≥ 100, S3 ≥ 1000, S4 ≥ 10000
function protonStyle(v) {
  const n = parseFloat(v)
  if (isNaN(n) || n < 10)  return { label: `${v} pfu`,      cls: 'text-gray-200' }
  if (n < 100)             return { label: `${v} pfu · S1`, cls: 'text-amber-300' }
  if (n < 1000)            return { label: `${v} pfu · S2`, cls: 'text-orange-300' }
  if (n < 10000)           return { label: `${v} pfu · S3`, cls: 'text-red-300' }
  return                          { label: `${v} pfu · S4+`, cls: 'text-red-200' }
}

// Aurora activity (0–9 scale from HamQSL)
function auroraStyle(v) {
  const n = parseInt(v)
  if (isNaN(n)) return { label: '?',              cls: 'text-gray-200' }
  if (n <= 2)   return { label: `${n} / 9`,       cls: 'text-gray-200' }
  if (n <= 4)   return { label: `${n} / 9 Aktiv`, cls: 'text-amber-300' }
  return               { label: `${n} / 9 Sturm`, cls: 'text-red-300' }
}

// ─── Data fetching ────────────────────────────────────────────────────────────

// fetch() with a hard timeout, so a hanging server can't block the UI forever
async function fetchWithTimeout(url) {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT) })
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error(`Zeitüberschreitung nach ${FETCH_TIMEOUT / 1000} s`)
    throw err
  }
}

// HamQSL sends no CORS headers, so a direct browser fetch always fails —
// go straight to our Cloudflare Worker proxy.
async function fetchHamQSL() {
  const r = await fetchWithTimeout(HAMQSL_PROXY)
  if (!r.ok) throw new Error(`Proxy HTTP ${r.status}`)
  return parseHamQSL(await r.text())
}

// Trend arrows compare against the previous HamQSL *dataset*, not the previous
// fetch: HamQSL updates only every few hours, so values are shifted only when
// the dataset's `updated` timestamp changes.
function updateTrends(data) {
  const store = (key, n) => isNaN(n) ? localStorage.removeItem(key) : localStorage.setItem(key, String(n))
  const sfi = parseInt(data.solarflux)
  const k   = parseInt(data.kindex)

  if (data.updated !== localStorage.getItem('prop_curr_updated')) {
    const currSfi = localStorage.getItem('prop_curr_sfi')
    const currK   = localStorage.getItem('prop_curr_kindex')
    if (currSfi !== null) localStorage.setItem('prop_prev_sfi',    currSfi)
    if (currK   !== null) localStorage.setItem('prop_prev_kindex', currK)
    store('prop_curr_sfi',    sfi)
    store('prop_curr_kindex', k)
    localStorage.setItem('prop_curr_updated', data.updated)
  }

  const trend = (now, prev) =>
    isNaN(now) || isNaN(prev) ? null : now > prev ? 'up' : now < prev ? 'down' : 'same'
  return {
    sfi: trend(sfi, parseInt(localStorage.getItem('prop_prev_sfi'))),
    k:   trend(k,   parseInt(localStorage.getItem('prop_prev_kindex'))),
  }
}

function parseHamQSL(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const sd  = doc.querySelector('solardata')
  if (!sd) throw new Error('Ungültiges HamQSL-XML')

  const get = tag => sd.querySelector(tag)?.textContent?.trim() ?? '?'
  const data = {
    updated:       get('updated'),
    solarflux:     get('solarflux'),
    aindex:        get('aindex'),
    kindex:        get('kindex'),
    xray:          get('xray'),
    sunspots:      get('sunspots'),
    solarwind:     get('solarwind'),
    magneticfield: get('magneticfield'),
    geomagfield:   get('geomagfield'),
    signalnoise:   get('signalnoise'),
    protonflux:    get('protonflux'),
    aurora:        get('aurora'),
    bands: {},
  }

  sd.querySelectorAll('calculatedconditions band').forEach(el => {
    const name = el.getAttribute('name')
    const time = el.getAttribute('time')
    const cond = el.textContent?.trim() ?? '?'
    if (!data.bands[name]) data.bands[name] = {}
    data.bands[name][time] = cond
  })

  return data
}

async function fetchNoaa() {
  try {
    const r = await fetchWithTimeout(NOAA_URL)
    if (!r.ok) return '(NOAA-Prognose nicht verfügbar)'
    const text  = await r.text()
    const lines = text.split('\n')
    let started = false
    const out   = []
    for (const line of lines) {
      if (line.startsWith(':Product:')) started = true
      if (!started) continue
      if (line.startsWith(':') || line.startsWith('#')) continue
      out.push(line)
    }
    return out.join('\n').trim()
  } catch {
    return '(NOAA-Prognose nicht verfügbar)'
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function CondPill({ cond }) {
  const s = condStyle(cond)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${s.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

function KBar({ value }) {
  const k = Math.max(0, Math.min(9, parseInt(value) || 0))
  const s = kStyle(value)
  return (
    <div className="mt-3">
      <div className="flex justify-between text-[10px] text-gray-600 mb-1 font-mono select-none">
        <span>0</span><span>3</span><span>5</span><span>9</span>
      </div>
      <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${s.bar}`}
          style={{ width: `${Math.max(3, k / 9 * 100)}%` }}
        />
      </div>
    </div>
  )
}

// ─── Tooltips ──
// Shown above the card by default. If there isn't room between the sticky
// header and the card (card near the top of the viewport), the tooltip flips
// below the card instead. z-[5] keeps it above neighbouring cards but under
// the sticky header (z-10), so it can never cover the header.
const TIP_BASE  = 'pointer-events-none invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 z-[5] w-60 max-w-[calc(100%+1rem)] px-3 py-2.5 rounded-lg bg-gray-800 border border-gray-700 text-xs text-gray-300 leading-relaxed shadow-xl'
const TIP_ABOVE = 'bottom-full mb-2'
const TIP_BELOW = 'top-full mt-2'
const TIP_GAP   = 8 // px, matches mb-2 / mt-2

function useTooltipPlacement() {
  const tipRef = useRef(null)
  const [below, setBelow] = useState(false)
  const onMouseEnter = useCallback(e => {
    const tip = tipRef.current
    if (!tip) return
    const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
    const cardTop      = e.currentTarget.getBoundingClientRect().top
    setBelow(cardTop - tip.offsetHeight - TIP_GAP < headerBottom)
  }, [])
  return { tipRef, below, onMouseEnter }
}

function Tooltip({ tipRef, below, children }) {
  return (
    <div ref={tipRef} role="tooltip" className={`${TIP_BASE} ${below ? TIP_BELOW : TIP_ABOVE}`}>
      {children}
    </div>
  )
}

function MetricCard({ label, value, style: s, tooltip, children }) {
  const { tipRef, below, onMouseEnter } = useTooltipPlacement()
  return (
    <div className={`group relative rounded-xl p-5 border border-gray-800 ${s.card}`} onMouseEnter={onMouseEnter}>
      {tooltip && <Tooltip tipRef={tipRef} below={below}>{tooltip}</Tooltip>}
      <div className="text-[11px] font-medium text-gray-500 mb-2 uppercase tracking-wider">{label}</div>
      <div className={`text-4xl font-bold tracking-tight ${s.value}`}>{value}</div>
      <div className={`text-xs mt-1.5 font-medium ${s.sub}`}>{s.label}</div>
      {children}
    </div>
  )
}

function InfoPill({ icon, label, value, valueClass, tooltip }) {
  const { tipRef, below, onMouseEnter } = useTooltipPlacement()
  return (
    <div className="group relative bg-gray-900 rounded-lg px-4 py-3 border border-gray-800 flex items-center gap-3" onMouseEnter={onMouseEnter}>
      {tooltip && <Tooltip tipRef={tipRef} below={below}>{tooltip}</Tooltip>}
      <span className="text-xl leading-none">{icon}</span>
      <div>
        <div className="text-[11px] text-gray-500 leading-none mb-1">{label}</div>
        <div className={`text-sm font-semibold ${valueClass ?? 'text-gray-200'}`}>{value}</div>
      </div>
    </div>
  )
}

// Live UTC clock. Own component with its own timer, so the per-second tick
// re-renders only the clock, not the whole dashboard. Each tick is aligned to
// the next full second so the display never lags the real time.
function UtcClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let id
    const tick = () => {
      setNow(new Date())
      id = setTimeout(tick, 1000 - (Date.now() % 1000))
    }
    id = setTimeout(tick, 1000 - (Date.now() % 1000))
    return () => clearTimeout(id)
  }, [])

  const iso = now.toISOString()          // 2026-11-28T07:31:05.123Z
  const hhmm = iso.slice(11, 16)
  const ss   = iso.slice(16, 19)         // ":05"
  return (
    <div
      className="flex items-baseline gap-1 px-2 py-1 rounded-lg bg-gray-800/60 border border-gray-700/60 select-none"
      title={`UTC · ${iso.slice(0, 10)}`}
      aria-label={`UTC-Zeit ${hhmm}`}
    >
      <span className="font-mono tabular-nums text-sm font-semibold text-gray-100">
        {hhmm}<span className="hidden sm:inline text-gray-400">{ss}</span>
      </span>
      <span className="text-[10px] font-medium text-gray-500">UTC</span>
    </div>
  )
}

function TrendArrow({ trend }) {
  if (!trend || trend === 'same') return null
  return trend === 'up'
    ? <span className="text-green-400 text-xs font-bold ml-1">↑</span>
    : <span className="text-red-400 text-xs font-bold ml-1">↓</span>
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function PropagationDashboard() {
  const [solar,       setSolar]       = useState(null)
  const [noaa,        setNoaa]        = useState('')
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [showNoaa,    setShowNoaa]    = useState(false)
  const [showWidget,  setShowWidget]  = useState(false)
  const [showLinks,   setShowLinks]   = useState(false)
  const [showDxLinks, setShowDxLinks] = useState(false)
  const [sfiTrend,    setSfiTrend]    = useState(null)
  const [kTrend,      setKTrend]      = useState(null)
  const [stormDismissed, setStormDismissed] = useState(false)
  const [showSettings,  setShowSettings]  = useState(false)
  const [callsign,      setCallsign]      = useState(() => localStorage.getItem('prop_callsign')  ?? '')
  const [locator,       setLocator]       = useState(() => localStorage.getItem('prop_locator')   ?? '')
  const [draftCallsign, setDraftCallsign] = useState('')
  const [draftLocator,  setDraftLocator]  = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    setStormDismissed(false)
    try {
      const [solarResult, noaaResult] = await Promise.allSettled([
        fetchHamQSL(),
        fetchNoaa(),
      ])
      if (solarResult.status === 'fulfilled') {
        setSolar(solarResult.value)
        setLastUpdated(new Date())
        const trends = updateTrends(solarResult.value)
        setSfiTrend(trends.sfi)
        setKTrend(trends.k)
      } else {
        setError(`HamQSL: ${solarResult.reason?.message ?? 'Unbekannter Fehler'}`)
        setSfiTrend(null)
        setKTrend(null)
      }
      if (noaaResult.status === 'fulfilled') {
        setNoaa(noaaResult.value)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  const openSettings = useCallback(() => {
    setDraftCallsign(callsign)
    setDraftLocator(locator)
    setShowSettings(true)
  }, [callsign, locator])

  const saveSettings = useCallback(() => {
    const cs  = draftCallsign.toUpperCase().trim()
    const loc = draftLocator.toUpperCase().trim()
    setCallsign(cs)
    setLocator(loc)
    localStorage.setItem('prop_callsign', cs)
    localStorage.setItem('prop_locator',  loc)
    setShowSettings(false)
  }, [draftCallsign, draftLocator])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, AUTO_REFRESH)
    return () => clearInterval(id)
  }, [refresh])

  const sfi    = solar?.solarflux    ?? '?'
  const ki     = solar?.kindex       ?? '?'
  const ai     = solar?.aindex       ?? '?'
  const bz     = bzStyle(solar?.magneticfield)
  const proton = protonStyle(solar?.protonflux)
  const aur    = auroraStyle(solar?.aurora)
  const kiNum     = parseInt(ki)
  const stormG    = kiNum >= 5 ? kiNum - 4 : 0
  const showStorm = !stormDismissed && stormG > 0

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">

      {/* ── Header ── */}
      <header className="sticky top-0 z-10 bg-gray-900/95 backdrop-blur border-b border-gray-800">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio className="w-5 h-5 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white text-sm sm:text-base truncate">
                  <span className="sm:hidden">HF-Ausbreitung</span>
                  <span className="hidden sm:inline">HF-Ausbreitungsbedingungen</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-900/60 text-blue-300 font-mono border border-blue-800/50 hidden sm:inline">v{APP_VERSION}</span>
              </div>
              <span className="hidden sm:block text-gray-500 text-xs">HamQSL + NOAA</span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <UtcClock />
            {lastUpdated && (
              <span className="text-xs text-gray-500 hidden lg:block tabular-nums">
                Stand: {lastUpdated.toLocaleTimeString('de-DE')} Uhr
              </span>
            )}
            <button
              onClick={openSettings}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition-colors"
              aria-label="Einstellungen"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={refresh}
              disabled={loading}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-medium transition-colors"
              aria-label="Aktualisieren"
              title="Aktualisieren"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Aktualisieren</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">

        {/* ── Sturm-Banner ── */}
        {showStorm && (
          <div className="flex items-start gap-3 bg-red-950/70 border border-red-700 rounded-xl p-4">
            <span className="text-red-400 text-xl leading-none shrink-0">⚡</span>
            <div className="flex-1">
              <p className="text-sm text-red-200 font-semibold">
                Geomagnetsturm G{stormG} aktiv (K={ki}) — HF-Ausbreitung stark gestört
              </p>
              <p className="text-xs text-red-400 mt-0.5">
                Hohe Bänder (17–10 m) sind wahrscheinlich gestört. Tiefere Bänder prüfen.
              </p>
            </div>
            <button
              onClick={() => setStormDismissed(true)}
              className="text-red-400 hover:text-red-200 transition-colors shrink-0 text-lg leading-none"
              aria-label="Banner schließen"
            >
              ×
            </button>
          </div>
        )}

        {/* ── Error banner ── */}
        {error && (
          <div className="flex gap-3 bg-red-950/50 border border-red-800 rounded-xl p-4">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-red-300 font-medium">Datenabruf fehlgeschlagen</p>
              <p className="text-xs text-red-400 mt-1 font-mono">{error}</p>
            </div>
          </div>
        )}

        {/* ── Loading skeleton ── */}
        {loading && !solar && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-gray-900 rounded-xl h-32 animate-pulse border border-gray-800" />
            ))}
          </div>
        )}

        {solar && (
          <>
            {/* Data timestamp from HamQSL */}
            <p className="text-right text-[11px] text-gray-600">
              Datenstand: {solar.updated}
            </p>

            {/* ── Primary solar indices ── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <MetricCard
                label={<span>Solar Flux (SFI) <TrendArrow trend={sfiTrend} /></span>}
                value={sfi}
                style={sfiStyle(sfi)}
                tooltip="Solar Flux Index — Maß für solare UV/EUV-Strahlung. >150: sehr gute DX-Bedingungen auf 17–10m. <80: hohe Bänder kaum nutzbar."
              />
              <MetricCard
                label={<span>K-Index (Geomag) <TrendArrow trend={kTrend} /></span>}
                value={ki}
                style={kStyle(ki)}
                tooltip="Geomagnetischer Störungsindex (0–9), 3h-Mittel. ≤2: ideal. ≥5: Sturm G1+ — HF gestört, Polrouten besonders betroffen."
              >
                <KBar value={ki} />
              </MetricCard>
              <MetricCard label="A-Index" value={ai} style={aStyle(ai)}
                tooltip="Täglicher Aktivitätsindex (Tagesmittel des K). 0–7: ruhig. >29: gestört. Guter Langzeitindikator für die Ausbreitungslage."
              />
              <MetricCard
                label="Sonnenflecken"
                value={solar.sunspots}
                style={{ card: 'bg-indigo-950/40', value: 'text-indigo-300', sub: 'text-indigo-500', label: 'SSN' }}
                tooltip="Sonnenfleckenzahl. Mehr Flecken = mehr UV = bessere Ionosphäre. Im Zyklus-Maximum sind 17–10m auch nachts offen."
              />
            </div>

            {/* ── Secondary metrics ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <InfoPill icon="💨" label="Solarwind"         value={`${solar.solarwind} km/s`}
                tooltip="Sonnenwindgeschwindigkeit. >500 km/s kann K-Index anheben und geomagnetische Störungen auslösen." />
              <InfoPill icon="☢️" label="X-Ray"             value={solar.xray}
                tooltip="Röntgenfluss. B/C: normal. M-Klasse: Funkaustausch möglich. X-Klasse: Kurzwellenausfall (SWF) auf der Tagseite möglich." />
              <InfoPill icon="🧲" label="Geomagnetisch"     value={solar.geomagfield}
                tooltip="Zustand des Erdmagnetfeldes. Quiet/Unsettled: DX-freundlich. Active/Storm: Ausbreitung gestört, bes. auf Polrouten." />
              <InfoPill icon="📻" label="Signal / Rauschen" value={solar.signalnoise}
                tooltip="KW-Rauschen S1–S9+. S1 = sehr ruhig (DX-freundlich). S9 = starkes Rauschen. Wichtig für Schwachlicht-DX (CW/FT8)." />
              <InfoPill icon="↕️" label="Magnetfeld Bz"     value={bz.label}     valueClass={bz.cls}
                tooltip="Interplanetare Bz-Komponente. Negativ = südwärts = Energie in die Magnetosphäre. <−10 nT: Sturmgefahr steigt stark." />
              <InfoPill icon="⚡" label="Protonenfluss"     value={proton.label} valueClass={proton.cls}
                tooltip="Hochenergetische Protonen. ≥10 pfu = S1-Ereignis — Polrouten auf KW gedämpft. X-Klasse-Eruptionen als Auslöser." />
              <InfoPill icon="🌌" label="Aurora"            value={aur.label}    valueClass={aur.cls}
                tooltip="Polarlicht-Intensität (0–9). Stört HF-Polrouten. Auf 2m/70cm: Aurora-Scatter-DX möglich bei Werten ≥4." />
            </div>

            {/* ── Band conditions table ── */}
            <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-800">
                <h2 className="font-semibold text-gray-100">Bandbedingungen</h2>
                <p className="text-xs text-gray-500 mt-0.5">Berechnet von HamQSL</p>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-800">
                    <th className="text-left px-5 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Band</th>
                    <th className="text-center px-5 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">☀️ Tag</th>
                    <th className="text-center px-5 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">🌙 Nacht</th>
                    <th className="text-left px-5 py-2.5 text-xs font-medium text-gray-600 uppercase tracking-wider hidden sm:table-cell">Gruppe</th>
                  </tr>
                </thead>
                <tbody>
                  {BANDS.map(({ name, group }) => (
                    <tr
                      key={name}
                      className="border-b border-gray-800/40 last:border-0 hover:bg-gray-800/20 transition-colors"
                    >
                      <td className="px-5 py-3 font-mono font-bold text-white">{name}</td>
                      <td className="px-5 py-3 text-center">
                        <CondPill cond={solar.bands[group]?.day} />
                      </td>
                      <td className="px-5 py-3 text-center">
                        <CondPill cond={solar.bands[group]?.night} />
                      </td>
                      <td className="px-5 py-3 text-xs text-gray-600 font-mono hidden sm:table-cell">{group}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── HamQSL solar widget ── */}
            <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
              <button
                onClick={() => setShowWidget(v => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-gray-800/30 transition-colors text-left"
              >
                <div>
                  <h2 className="font-semibold text-gray-100">HamQSL Solar-Widget</h2>
                  <p className="text-xs text-gray-500 mt-0.5">hamqsl.com — visuelles Propagations-Banner</p>
                </div>
                {showWidget
                  ? <ChevronUp   className="w-4 h-4 text-gray-500 shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                }
              </button>
              {showWidget && (
                <div className="px-5 py-4 border-t border-gray-800 bg-gray-950/40 flex justify-center">
                  <a href="https://www.hamqsl.com/solar.html" target="_blank" rel="noreferrer"
                     title="Click to add Solar-Terrestrial Data to your website!">
                    <img
                      src="https://www.hamqsl.com/solar101vhf.php"
                      alt="HamQSL Solar-Terrestrial Data"
                      className="max-w-full rounded"
                    />
                  </a>
                </div>
              )}
            </div>

            {/* ── Propagation links ── */}
            <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
              <button
                onClick={() => setShowLinks(v => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-gray-800/30 transition-colors text-left"
              >
                <div>
                  <h2 className="font-semibold text-gray-100">Propagations-Links</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Externe Werkzeuge & Vorhersagen</p>
                </div>
                {showLinks
                  ? <ChevronUp   className="w-4 h-4 text-gray-500 shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                }
              </button>
              {showLinks && (
                <div className="px-5 py-4 border-t border-gray-800 bg-gray-950/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {resolveLinks(locator).map(({ name, desc, url }) => (
                      <a
                        key={name}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-3 p-3 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-gray-700 transition-colors group"
                      >
                        <span className="text-base leading-none mt-0.5">🔗</span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-gray-200 group-hover:text-white truncate">{name}</div>
                          <div className="text-xs text-gray-500 mt-0.5">{desc}</div>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── DX Information Links ── */}
            <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
              <button
                onClick={() => setShowDxLinks(v => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-gray-800/30 transition-colors text-left"
              >
                <div>
                  <h2 className="font-semibold text-gray-100">DX-Informations-Links</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Cluster, Expeditionen & DX-News</p>
                </div>
                {showDxLinks
                  ? <ChevronUp   className="w-4 h-4 text-gray-500 shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                }
              </button>
              {showDxLinks && (
                <div className="px-5 py-4 border-t border-gray-800 bg-gray-950/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {DX_LINKS.map(({ name, desc, url }) => (
                      <a
                        key={name}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-3 p-3 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-gray-700 transition-colors group"
                      >
                        <span className="text-base leading-none mt-0.5">📡</span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-gray-200 group-hover:text-white truncate">{name}</div>
                          <div className="text-xs text-gray-500 mt-0.5">{desc}</div>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── NOAA 3-day forecast ── */}
            <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
              <button
                onClick={() => setShowNoaa(v => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-gray-800/30 transition-colors text-left"
              >
                <div>
                  <h2 className="font-semibold text-gray-100">NOAA 3-Tage-Prognose</h2>
                  <p className="text-xs text-gray-500 mt-0.5">services.swpc.noaa.gov</p>
                </div>
                {showNoaa
                  ? <ChevronUp   className="w-4 h-4 text-gray-500 shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                }
              </button>
              {showNoaa && (
                <pre className="px-5 py-4 border-t border-gray-800 text-[11px] text-gray-400 font-mono whitespace-pre-wrap leading-relaxed bg-gray-950/40 overflow-x-auto">
                  {noaa || '(Lade…)'}
                </pre>
              )}
            </div>
          </>
        )}
      </main>

      {/* ── Footer ── */}
      <footer className="max-w-4xl mx-auto px-4 py-8 text-center text-xs text-gray-600 border-t border-gray-900 mt-4">
        Daten:{' '}
        <a href="https://www.hamqsl.com/" target="_blank" rel="noreferrer" className="hover:text-gray-400 underline underline-offset-2">HamQSL.com</a>
        {' · '}
        <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noreferrer" className="hover:text-gray-400 underline underline-offset-2">NOAA SWPC</a>
        {' · '}
        Automatische Aktualisierung alle 15 Min.
      </footer>


      {/* ── Einstellungen-Modal ── */}
      {showSettings && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowSettings(false)}
        >
          <div
            className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-gray-100 mb-5">Einstellungen</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                  Rufzeichen
                </label>
                <input
                  type="text"
                  value={draftCallsign}
                  onChange={e => setDraftCallsign(e.target.value.toUpperCase())}
                  placeholder="z.B. DL1ABC"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-blue-500 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                  Maidenhead-Locator
                </label>
                <input
                  type="text"
                  value={draftLocator}
                  onChange={e => setDraftLocator(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="z.B. JN58TC"
                  maxLength={6}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-blue-500 font-mono uppercase"
                />
                <p className="text-[11px] text-gray-600 mt-1">
                  Wird für DXView-Link verwendet
                </p>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={saveSettings}
                className="flex-1 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium transition-colors"
              >
                Speichern
              </button>
              <button
                onClick={() => setShowSettings(false)}
                className="flex-1 px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-sm font-medium text-gray-300 transition-colors"
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
