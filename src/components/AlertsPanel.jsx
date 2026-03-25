import { useState, useEffect } from 'react'
import { AlertTriangle, X, CheckCircle, TrendingDown, Activity, ChevronDown, ChevronUp } from 'lucide-react'

const API = 'http://localhost:3001'

const STAGE_COLOR = { tofu: '#38bdf8', mofu: '#a78bfa', bofu: '#34d399' }
const STAGE_LABEL = { tofu: 'ToFu', mofu: 'MoFu', bofu: 'BoFu' }

export default function AlertsPanel({ onPauseCreative }) {
  const [alerts, setAlerts]   = useState([])
  const [open, setOpen]       = useState(false)
  const [expanded, setExpanded] = useState(null)

  const load = async () => {
    try {
      const r = await fetch(`${API}/api/alerts`)
      if (r.ok) setAlerts(await r.json())
    } catch {}
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [])

  const resolve = async (id) => {
    await fetch(`${API}/api/alerts/${id}/resolve`, { method: 'POST' })
    setAlerts(a => a.filter(x => x.id !== id))
  }

  const handlePause = async (alert) => {
    onPauseCreative?.(alert)
    await resolve(alert.id)
  }

  if (alerts.length === 0) return null

  return (
    <div
      className="fixed top-16 right-6 z-40 flex flex-col items-end gap-2"
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Badge flutuante */}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-2 rounded-xl shadow-lg transition-all"
        style={{
          background: '#0d1117',
          border: '1.5px solid #ef444440',
          boxShadow: '0 0 16px rgba(239,68,68,0.2)',
        }}
      >
        <AlertTriangle size={14} className="text-red-400" />
        <span className="text-red-400 text-xs font-bold">{alerts.length} criativo{alerts.length > 1 ? 's' : ''} fatigado{alerts.length > 1 ? 's' : ''}</span>
        {open ? <ChevronUp size={12} className="text-red-400/60" /> : <ChevronDown size={12} className="text-red-400/60" />}
      </button>

      {/* Painel de alertas */}
      {open && (
        <div
          className="w-80 rounded-2xl overflow-hidden shadow-2xl"
          style={{ background: '#0d1117', border: '1.5px solid rgba(255,255,255,0.1)' }}
        >
          <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="flex items-center gap-2">
              <TrendingDown size={14} className="text-red-400" />
              <span className="text-white/80 text-sm font-semibold">Fadiga de Criativos</span>
            </div>
            <button onClick={() => setOpen(false)} className="text-white/30 hover:text-white/60 transition-colors">
              <X size={14} />
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {alerts.map(alert => {
              const color  = STAGE_COLOR[alert.stage] || '#fff'
              const isOpen = expanded === alert.id

              return (
                <div key={alert.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  {/* Header do alerta */}
                  <div
                    className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
                    onClick={() => setExpanded(isOpen ? null : alert.id)}
                  >
                    <div className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0 bg-red-400 animate-pulse" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: `${color}20`, color }}>
                          {STAGE_LABEL[alert.stage]}
                        </span>
                        <span className="text-white/30 text-[10px]">{alert.platform?.toUpperCase()}</span>
                      </div>
                      <p className="text-white/75 text-xs font-medium truncate">{alert.campaignName || alert.fileName}</p>
                      <p className="text-red-400/70 text-[10px] mt-0.5">{alert.reasons[0]}</p>
                    </div>
                    {isOpen ? <ChevronUp size={12} className="text-white/30 flex-shrink-0 mt-1" /> : <ChevronDown size={12} className="text-white/30 flex-shrink-0 mt-1" />}
                  </div>

                  {/* Detalhes expandidos */}
                  {isOpen && (
                    <div className="px-4 pb-3 space-y-3" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                      {/* Métricas */}
                      {alert.latestMetrics && (
                        <div className="grid grid-cols-3 gap-2 pt-2">
                          {[
                            { label: 'CTR', value: `${alert.latestMetrics.ctr?.toFixed(2)}%` },
                            { label: 'CPM', value: `R$${alert.latestMetrics.cpm?.toFixed(2)}` },
                            { label: 'Freq.', value: alert.latestMetrics.frequency?.toFixed(1) },
                          ].map(m => (
                            <div key={m.label} className="text-center p-2 rounded-lg" style={{ background: 'rgba(255,255,255,0.04)' }}>
                              <p className="text-white/70 text-xs font-bold">{m.value}</p>
                              <p className="text-white/30 text-[10px]">{m.label}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Motivos */}
                      <div className="space-y-1">
                        {alert.reasons.map((r, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <Activity size={10} className="text-red-400/60 mt-0.5 flex-shrink-0" />
                            <p className="text-white/50 text-[10px]">{r}</p>
                          </div>
                        ))}
                      </div>

                      {/* Ações */}
                      <div className="flex gap-2">
                        <button
                          onClick={() => handlePause(alert)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors"
                          style={{ background: '#ef444415', border: '1px solid #ef444430', color: '#ef4444' }}
                        >
                          Pausar criativo
                        </button>
                        <button
                          onClick={() => resolve(alert.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors"
                          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}
                        >
                          <CheckCircle size={11} />
                          Ignorar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="px-4 py-2.5" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <p className="text-white/25 text-[10px] text-center">Atualiza a cada 15s · Quando a Meta API estiver conectada, métricas serão automáticas</p>
          </div>
        </div>
      )}
    </div>
  )
}
