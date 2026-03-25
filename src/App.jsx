import { useState, useRef, useCallback, useEffect } from 'react'
import Header from './components/Header'
import AdsColumn from './components/AdsColumn'
import FunnelColumn from './components/FunnelColumn'
import NewCampaignModal from './components/NewCampaignModal'
import SettingsModal from './components/SettingsModal'
import AutomationPanel from './components/AutomationPanel'
import AlertsPanel from './components/AlertsPanel'
import MetricsModal from './components/MetricsModal'
import CampaignPanel from './components/CampaignPanel'
import CreativesPanel from './components/CreativesPanel'
import ChatPanel from './components/ChatPanel'
import BrowserSetupModal from './components/BrowserSetupModal'

const MIN_SCALE = 0.2
const MAX_SCALE = 2.5
const ZOOM_STEP = 0.12

const API = 'http://localhost:3001'

// Linha âmbar fina conectando os painéis
function Connector() {
  return (
    <div className="flex items-center self-center mt-8 mx-1" style={{ width: 48 }}>
      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#f59e0b60' }} />
      <div className="flex-1 h-px" style={{ background: 'linear-gradient(90deg, #f59e0b60, #f59e0b30)' }} />
      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#f59e0b30' }} />
    </div>
  )
}

export default function App() {
  const [modalOpen, setModalOpen]       = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [metricsOpen, setMetricsOpen]     = useState(false)
  const [browserSetup, setBrowserSetup]   = useState(false)
  const [tool, setTool]               = useState('hand') // 'hand' | 'pointer'
  const [backendOnline, setBackend]   = useState(null)   // null=checking, true, false

  // Verifica backend a cada 5s
  useEffect(() => {
    const check = async () => {
      try {
        const r = await fetch(`${API}/api/campaigns`, { signal: AbortSignal.timeout(2000) })
        setBackend(r.ok)
      } catch {
        setBackend(false)
      }
    }
    check()
    const id = setInterval(check, 5000)
    return () => clearInterval(id)
  }, [])

  // Canvas state
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [scale, setScale] = useState(1)
  const dragging = useRef(false)
  const dragStart = useRef({ x: 0, y: 0 })
  const canvasRef = useRef(null)

  // Center canvas on load
  useEffect(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    // Centraliza o pipeline completo (5 painéis ~1820px wide)
    setPos({ x: (vw - 2500) / 2, y: (vh - 700) / 2 })
  }, [])

  // Mouse pan
  const onMouseDown = useCallback((e) => {
    if (tool !== 'hand') return
    if (e.button !== 0) return
    dragging.current = true
    dragStart.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }
  }, [tool, pos])

  const onMouseMove = useCallback((e) => {
    if (!dragging.current) return
    setPos({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y })
  }, [])

  const onMouseUp = useCallback(() => { dragging.current = false }, [])

  // Wheel zoom (centered on cursor)
  const onWheel = useCallback((e) => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP
    setScale(prev => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev + delta))
      // Zoom toward cursor
      const rect = canvasRef.current.getBoundingClientRect()
      const cx = e.clientX - rect.left
      const cy = e.clientY - rect.top
      const ratio = next / prev
      setPos(p => ({
        x: cx - (cx - p.x) * ratio,
        y: cy - (cy - p.y) * ratio,
      }))
      return next
    })
  }, [])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [onWheel])

  // Cursor style
  const cursor = tool === 'hand'
    ? (dragging.current ? 'grabbing' : 'grab')
    : 'default'

  return (
    <div
      ref={canvasRef}
      className="canvas-root"
      style={{ cursor }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
    >
      {/* Dot grid background */}
      <div className="canvas-bg" />

      {/* Canvas surface — all content moves here */}
      <div
        className="canvas-surface"
        style={{
          transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
          transformOrigin: '0 0',
        }}
      >
        {/* Label */}
        <div className="absolute -top-10 left-0 right-0 text-center pointer-events-none">
          <span className="text-gray-400 text-xs font-semibold uppercase tracking-widest">Pipeline de Campanhas</span>
        </div>

        {/* Pipeline completo */}
        <div className="flex items-start">

          {/* Campanhas Meta */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Campanhas Meta</div>
            <CampaignPanel platform="meta" />
          </div>

          <Connector />

          {/* Criativos Meta */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Criativos Meta</div>
            <CreativesPanel platform="meta" />
          </div>

          <Connector />

          {/* Meta Ads portais */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Portais Meta</div>
            <AdsColumn platform="meta" />
          </div>

          <Connector />

          {/* Funil + Board abaixo */}
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-col items-center">
              <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Funil</div>
              <FunnelColumn />
            </div>
            <div className="flex flex-col items-center w-full">
              <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Gestor · Claude</div>
              <ChatPanel />
            </div>
          </div>

          <Connector />

          {/* Google Ads portais */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Portais Google</div>
            <AdsColumn platform="google" />
          </div>

          <Connector />

          {/* Criativos Google */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Criativos Google</div>
            <CreativesPanel platform="google" />
          </div>

          <Connector />

          {/* Campanhas Google */}
          <div className="flex flex-col items-center">
            <div className="text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-3">Campanhas Google</div>
            <CampaignPanel platform="google" />
          </div>

        </div>

      </div>

      {/* Header — fixo acima do canvas */}
      <Header
        scale={scale}
        tool={tool}
        onToolChange={setTool}
        onZoomIn={() => setScale(s => Math.min(MAX_SCALE, s + ZOOM_STEP))}
        onZoomOut={() => setScale(s => Math.max(MIN_SCALE, s - ZOOM_STEP))}
        onZoomReset={() => {
          setScale(1)
          const vw = window.innerWidth
          const vh = window.innerHeight
          setPos({ x: (vw - 2500) / 2, y: (vh - 700) / 2 })
        }}
        onNewCampaign={() => setModalOpen(true)}
        onSettings={() => setSettingsOpen(true)}
        onMetrics={() => setMetricsOpen(true)}
        onAddAsset={() => {}}
      />

      {/* Status bar */}
      <div className="fixed bottom-0 left-0 right-0 px-4 py-1.5 bg-white border-t border-gray-100 flex items-center justify-between text-xs text-gray-400 z-50" style={{ pointerEvents: 'none' }}>
        <span>AdsManager v0.1.0 — Local</span>
        <div className="flex items-center gap-4">
          {backendOnline === null && <span className="text-gray-400">● Backend...</span>}
          {backendOnline === true  && <span className="text-green-500">● Backend online</span>}
          {backendOnline === false && <span className="text-red-400">● Backend offline</span>}
          {backendOnline === true && (
            <button
              onClick={() => setBrowserSetup(true)}
              className="text-blue-500 hover:text-blue-400 transition-colors"
              style={{ pointerEvents: 'all' }}
            >
              ⚙ Configurar Chrome
            </button>
          )}
          <span>Meta API: <span className="text-amber-400">configurar</span></span>
          <span>Google API: <span className="text-amber-400">configurar</span></span>
          <span>Claude: <span className="text-purple-400">em breve</span></span>
          <span className="text-gray-300">|</span>
          <span>{Math.round(scale * 100)}% · {Math.round(pos.x)}, {Math.round(pos.y)}</span>
        </div>
      </div>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <MetricsModal      open={metricsOpen}   onClose={() => setMetricsOpen(false)} />
      <BrowserSetupModal open={browserSetup} onClose={() => setBrowserSetup(false)} />
      <AlertsPanel />
      <AutomationPanel />

      {/* Modal */}
      <NewCampaignModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => setModalOpen(false)}
      />
    </div>
  )
}
