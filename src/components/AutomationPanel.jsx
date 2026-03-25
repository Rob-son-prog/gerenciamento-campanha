import { useState, useEffect, useRef } from 'react'
import { Play, Square, ChevronDown, ChevronUp, Circle, CheckCircle, AlertCircle, Clock, Timer, ToggleLeft, ToggleRight } from 'lucide-react'

const API = 'http://localhost:3001'

const PLATFORMS = ['meta', 'google']
const STAGES    = ['tofu', 'mofu', 'bofu']
const STAGE_LABEL = { tofu: 'ToFu', mofu: 'MoFu', bofu: 'BoFu' }

function StatusDot({ result }) {
  if (result === 'error')   return <AlertCircle size={12} className="text-red-400 flex-shrink-0" />
  if (result === 'warning') return <AlertCircle size={12} className="text-amber-400 flex-shrink-0" />
  if (result === 'success') return <CheckCircle size={12} className="text-green-400 flex-shrink-0" />
  return <Circle size={12} className="text-white/30 flex-shrink-0" />
}

export default function AutomationPanel() {
  const [open, setOpen]         = useState(false)
  const [logOpen, setLogOpen]   = useState(false)
  const [platform, setPlatform] = useState('meta')
  const [stage, setStage]       = useState('tofu')
  const [status, setStatus]     = useState({ running: false, step: null })
  const [liveLog, setLiveLog]   = useState([])
  const [history, setHistory]   = useState([])
  const [budget, setBudget]     = useState(20)
  const [cron, setCron]         = useState({ enabled: false, hour: 9, nextRun: null, lastRun: null })
  const [cronHour, setCronHour] = useState(9)
  const eventSource             = useRef(null)
  const logEndRef               = useRef(null)

  // Busca status, histórico e cron
  useEffect(() => {
    const poll = async () => {
      try {
        const [s, h, c] = await Promise.all([
          fetch(`${API}/api/automation/status`).then(r => r.json()),
          fetch(`${API}/api/automation/log`).then(r => r.json()),
          fetch(`${API}/api/cron/status`).then(r => r.json()),
        ])
        setStatus(s)
        setHistory(h)
        setCron(c)
        setCronHour(c.hour ?? 9)
      } catch {}
    }
    poll()
    const id = setInterval(poll, 5000)
    return () => clearInterval(id)
  }, [])

  const toggleCron = async () => {
    if (cron.enabled) {
      await fetch(`${API}/api/cron/stop`, { method: 'POST' })
    } else {
      await fetch(`${API}/api/cron/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hour: cronHour }),
      })
    }
    const c = await fetch(`${API}/api/cron/status`).then(r => r.json())
    setCron(c)
  }

  const runCronNow = async () => {
    await fetch(`${API}/api/cron/run-now`, { method: 'POST' })
  }

  const run = async () => {
    setLiveLog([])

    // Abre SSE antes do fetch — evita perder as primeiras mensagens
    if (eventSource.current) eventSource.current.close()
    eventSource.current = new EventSource(`${API}/api/automation/progress`)
    eventSource.current.onmessage = (e) => {
      try {
        const entry = JSON.parse(e.data)
        setLiveLog(l => [entry, ...l].slice(0, 50))
        logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      } catch {}
    }
    eventSource.current.onerror = () => eventSource.current?.close()

    await fetch(`${API}/api/automation/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform, stage, budget }),
    })
    setStatus(s => ({ ...s, running: true, step: 'iniciando' }))
  }

  const displayLog = status.running ? liveLog : history.slice(0, 30)

  return (
    <div
      className="fixed bottom-8 right-6 z-40 flex flex-col items-end gap-2"
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Painel expandido */}
      {open && (
        <div
          className="w-80 rounded-2xl overflow-hidden shadow-2xl"
          style={{ background: '#0d1117', border: '1.5px solid rgba(255,255,255,0.1)' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${status.running ? 'bg-green-400 animate-pulse' : 'bg-white/20'}`} />
              <span className="text-white/80 text-sm font-semibold">Automação</span>
            </div>
            {status.running && (
              <span className="text-green-400 text-xs animate-pulse">{status.step}</span>
            )}
          </div>

          {/* Cron — ciclo automático */}
          <div className="px-4 py-3 space-y-2" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Timer size={13} className={cron.enabled ? 'text-green-400' : 'text-white/30'} />
                <span className="text-white/60 text-xs font-medium">Ciclo automático</span>
              </div>
              <button onClick={toggleCron}>
                {cron.enabled
                  ? <ToggleRight size={22} className="text-green-400" />
                  : <ToggleLeft  size={22} className="text-white/25" />
                }
              </button>
            </div>

            {/* Horário + próxima execução */}
            <div className="flex items-center gap-2">
              <span className="text-white/30 text-[10px]">Todo dia às</span>
              <input
                type="number" min="0" max="23"
                value={cronHour}
                onChange={e => setCronHour(Number(e.target.value))}
                disabled={cron.enabled}
                className="w-12 text-center rounded-lg px-1 py-1 text-xs text-white/70 disabled:opacity-40"
                style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)' }}
              />
              <span className="text-white/30 text-[10px]">h</span>
            </div>

            {cron.enabled && cron.nextRun && (
              <div className="flex items-center gap-1.5">
                <Clock size={10} className="text-white/25" />
                <span className="text-white/30 text-[10px]">
                  Próximo: {new Date(cron.nextRun).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}

            {cron.lastRun && (
              <div className="flex items-center gap-1.5">
                <CheckCircle size={10} className="text-green-400/50" />
                <span className="text-white/25 text-[10px]">
                  Último: {new Date(cron.lastRun).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}

            <button
              onClick={runCronNow}
              className="w-full py-1.5 rounded-lg text-[10px] font-medium transition-colors"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.4)' }}
            >
              Executar ciclo agora
            </button>
          </div>

          {/* Controles manuais */}
          <div className="p-4 space-y-3">
            {/* Plataforma */}
            <div>
              <p className="text-white/40 text-[10px] uppercase tracking-widest mb-1.5">Plataforma</p>
              <div className="flex gap-1.5">
                {PLATFORMS.map(p => (
                  <button key={p} onClick={() => setPlatform(p)} disabled={status.running}
                    className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-all disabled:opacity-40"
                    style={{
                      background: platform === p ? '#3b82f620' : 'transparent',
                      border:     platform === p ? '1px solid #3b82f640' : '1px solid rgba(255,255,255,0.1)',
                      color:      platform === p ? '#3b82f6' : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    {p === 'meta' ? 'Meta' : 'Google'}
                  </button>
                ))}
              </div>
            </div>

            {/* Etapa */}
            <div>
              <p className="text-white/40 text-[10px] uppercase tracking-widest mb-1.5">Etapa do funil</p>
              <div className="flex gap-1.5">
                {STAGES.map(s => {
                  const colors = { tofu: '#38bdf8', mofu: '#a78bfa', bofu: '#34d399' }
                  const c = colors[s]
                  return (
                    <button key={s} onClick={() => setStage(s)} disabled={status.running}
                      className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-all disabled:opacity-40"
                      style={{
                        background: stage === s ? `${c}20` : 'transparent',
                        border:     stage === s ? `1px solid ${c}40` : '1px solid rgba(255,255,255,0.1)',
                        color:      stage === s ? c : 'rgba(255,255,255,0.5)',
                      }}
                    >
                      {STAGE_LABEL[s]}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Orçamento */}
            <div>
              <p className="text-white/40 text-[10px] uppercase tracking-widest mb-1.5">Orçamento diário</p>
              <div className="flex items-center gap-2">
                <span className="text-white/30 text-xs">R$</span>
                <input
                  type="number" min="1"
                  value={budget}
                  onChange={e => setBudget(Number(e.target.value))}
                  disabled={status.running}
                  className="flex-1 text-center rounded-lg px-2 py-1.5 text-xs text-white/70 disabled:opacity-40"
                  style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)' }}
                />
                <span className="text-white/30 text-xs">/dia</span>
              </div>
            </div>

            {/* Botão executar */}
            <button
              onClick={run}
              disabled={status.running}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: status.running ? 'rgba(255,255,255,0.05)' : '#3b82f620',
                border:     status.running ? '1px solid rgba(255,255,255,0.1)' : '1px solid #3b82f640',
                color:      status.running ? 'rgba(255,255,255,0.4)' : '#3b82f6',
              }}
            >
              {status.running
                ? <><Square size={13} /> Executando...</>
                : <><Play size={13} /> Executar agora</>
              }
            </button>
          </div>

          {/* Log */}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <button
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/5 transition-colors"
              onClick={() => setLogOpen(!logOpen)}
            >
              <span className="text-white/40 text-xs">Log de ações</span>
              {logOpen ? <ChevronUp size={12} className="text-white/30" /> : <ChevronDown size={12} className="text-white/30" />}
            </button>

            {logOpen && (
              <div className="max-h-48 overflow-y-auto px-3 pb-3 space-y-1">
                {displayLog.length === 0 && (
                  <p className="text-white/25 text-xs text-center py-4">Nenhuma ação ainda</p>
                )}
                {displayLog.map((entry, i) => (
                  <div key={i} className="flex items-start gap-2 py-1">
                    <StatusDot result={entry.result} />
                    <div className="flex-1 min-w-0">
                      <p className="text-white/70 text-xs font-medium">{entry.action}</p>
                      {entry.details && <p className="text-white/35 text-[10px] truncate">{entry.details}</p>}
                    </div>
                    <span className="text-white/20 text-[10px] flex-shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
                <div ref={logEndRef} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Botão flutuante */}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-lg transition-all"
        style={{
          background: status.running ? '#3b82f6' : '#0d1117',
          border:     status.running ? '1.5px solid #3b82f6' : '1.5px solid rgba(255,255,255,0.15)',
          color:      status.running ? 'white' : 'rgba(255,255,255,0.7)',
          boxShadow:  status.running ? '0 0 20px rgba(59,130,246,0.4)' : '0 4px 20px rgba(0,0,0,0.3)',
        }}
      >
        <div className={`w-2 h-2 rounded-full ${status.running ? 'bg-white animate-pulse' : 'bg-white/25'}`} />
        <span className="text-sm font-semibold">
          {status.running ? status.step || 'Executando...' : 'Automação'}
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
    </div>
  )
}
