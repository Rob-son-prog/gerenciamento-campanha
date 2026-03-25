import { useState, useEffect } from 'react'
import { CheckCircle, AlertTriangle, Lightbulb, Clock, SkipForward, ChevronLeft, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react'

const API = 'http://localhost:3001'

const PRIORITY = {
  urgent: { color: '#ef4444', bg: '#ef444412', border: '#ef444430', label: 'URGENTE' },
  normal: { color: '#3b82f6', bg: '#3b82f612', border: '#3b82f630', label: 'PRÓXIMO' },
  info:   { color: '#a78bfa', bg: '#a78bfa12', border: '#a78bfa30', label: 'INFO'    },
}

const TYPE_ICON = {
  task:    Clock,
  alert:   AlertTriangle,
  insight: Lightbulb,
}

export default function BoardPanel() {
  const [items, setItems]       = useState([])
  const [idx, setIdx]           = useState(0)
  const [showDone, setShowDone] = useState(false)

  const load = async () => {
    try {
      const r = await fetch(`${API}/api/board`)
      if (r.ok) setItems(await r.json())
    } catch {}
  }

  useEffect(() => { load(); const id = setInterval(load, 8000); return () => clearInterval(id) }, [])

  const markDone = async (id) => {
    await fetch(`${API}/api/board/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'done' }),
    })
    await load()
    setIdx(0)
  }

  const markSkip = async (id) => {
    await fetch(`${API}/api/board/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'skipped' }),
    })
    await load()
    setIdx(0)
  }

  const pending = items.filter(i => i.status === 'pending')
  const done    = items.filter(i => i.status === 'done' || i.status === 'skipped')

  // carrossel dos pendentes
  const total    = pending.length
  const safeIdx  = total > 0 ? Math.min(idx, total - 1) : 0
  const current  = pending[safeIdx]

  const prev = () => setIdx(i => Math.max(0, i - 1))
  const next = () => setIdx(i => Math.min(total - 1, i + 1))

  return (
    <div
      className="flex flex-col w-[340px] rounded-2xl overflow-hidden"
      style={{
        background: '#0d1117',
        border: '1.5px solid rgba(139,92,246,0.35)',
        boxShadow: '0 0 32px rgba(139,92,246,0.12), 0 8px 32px rgba(0,0,0,0.3)',
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-4 py-3.5" style={{ borderBottom: '1px solid rgba(139,92,246,0.2)', background: 'rgba(139,92,246,0.06)' }}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-white/90 text-sm font-black">Gestor de Marketing</p>
            <p className="text-purple-400/70 text-[10px] mt-0.5">Claude · Iahive Digital</p>
          </div>
          <div className="text-right">
            <p className="text-purple-400 text-xs font-bold">{pending.length}</p>
            <p className="text-white/40 text-[10px]">pendentes</p>
          </div>
        </div>
      </div>

      <div className="px-3 py-3">

        {/* Carrossel */}
        {current ? (
          <>
            <Card item={current} onDone={markDone} onSkip={markSkip} />

            {/* Navegação */}
            {total > 1 && (
              <div className="flex items-center justify-between mt-3 px-1">
                <button
                  onClick={prev}
                  disabled={safeIdx === 0}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-all disabled:opacity-20"
                  style={{ background: '#ffffff08', border: '1px solid #ffffff12', color: '#ffffff60' }}
                >
                  <ChevronLeft size={13} /> Anterior
                </button>

                <span className="text-white/25 text-[11px]">
                  {safeIdx + 1} / {total}
                </span>

                <button
                  onClick={next}
                  disabled={safeIdx === total - 1}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-all disabled:opacity-20"
                  style={{ background: '#ffffff08', border: '1px solid #ffffff12', color: '#ffffff60' }}
                >
                  Próximo <ChevronRight size={13} />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl px-4 py-6 text-center" style={{ border: '1px dashed rgba(255,255,255,0.08)' }}>
            <p className="text-white/20 text-xs">Nenhuma tarefa pendente</p>
          </div>
        )}

        {/* Histórico colapsável */}
        {done.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setShowDone(v => !v)}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-white/25 hover:text-white/40 transition-colors"
            >
              {showDone ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              <span className="text-[10px] font-bold uppercase tracking-widest">{done.length} concluído(s)</span>
            </button>
            {showDone && (
              <div className="space-y-1.5 mt-1">
                {done.map(item => (
                  <Card key={item.id} item={item} onDone={markDone} onSkip={markSkip} faded />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Card({ item, onDone, onSkip, faded = false }) {
  const p    = PRIORITY[item.priority] || PRIORITY.normal
  const Icon = TYPE_ICON[item.type]    || Clock

  return (
    <div
      className="rounded-2xl p-4 transition-all"
      style={{
        background: faded ? '#0d111720' : p.bg,
        border: `1.5px solid ${faded ? 'rgba(255,255,255,0.06)' : p.border}`,
        opacity: faded ? 0.6 : 1,
      }}
    >
      {/* Badge + status */}
      <div className="flex items-center justify-between mb-2">
        <span
          className="text-[9px] font-black tracking-widest px-2 py-0.5 rounded-full"
          style={{ background: p.bg, color: p.color, border: `1px solid ${p.border}` }}
        >
          {p.label}
        </span>
        {item.status === 'done' && (
          <span className="text-[9px] text-green-400 flex items-center gap-1">
            <CheckCircle size={10} /> Concluído
          </span>
        )}
        {item.status === 'skipped' && (
          <span className="text-[9px] text-white/30 flex items-center gap-1">
            <SkipForward size={10} /> Ignorado
          </span>
        )}
      </div>

      {/* Título */}
      <div className="flex items-start gap-2 mb-2">
        <Icon size={14} style={{ color: p.color, flexShrink: 0, marginTop: 1 }} />
        <p className="text-white/90 text-sm font-bold leading-snug">{item.title}</p>
      </div>

      {/* Descrição */}
      {item.description && (
        <p className="text-white/55 text-xs leading-relaxed pl-5 mb-3 whitespace-pre-line">
          {item.description}
        </p>
      )}

      {/* Ações */}
      {!faded && item.status === 'pending' && (
        <div className="flex gap-2 pl-5 mt-3">
          <button
            onClick={() => onDone(item.id)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all"
            style={{ background: `${p.color}20`, border: `1px solid ${p.color}50`, color: p.color }}
          >
            <CheckCircle size={12} /> Concluído
          </button>
          <button
            onClick={() => onSkip(item.id)}
            className="flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs transition-all text-white/30 hover:text-white/50"
            style={{ background: '#ffffff08', border: '1px solid #ffffff12' }}
          >
            <SkipForward size={11} />
          </button>
        </div>
      )}
    </div>
  )
}
