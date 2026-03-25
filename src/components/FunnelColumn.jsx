import { Layers, Target, ShoppingCart, ChevronRight, Plus } from 'lucide-react'
import { useState, useEffect } from 'react'

const API = 'http://localhost:3001'

const STAGES = [
  { id: 'tofu', icon: Layers,       label: 'Top of Funnel',    sub: 'Awareness & Discovery',   neon: '#38bdf8', tag: 'Frio'   },
  { id: 'mofu', icon: Target,       label: 'Middle of Funnel', sub: 'Consideration & Intent',  neon: '#a78bfa', tag: 'Morno'  },
  { id: 'bofu', icon: ShoppingCart, label: 'Bottom of Funnel', sub: 'Conversion & Loyalty',    neon: '#34d399', tag: 'Quente' },
]

const PLAT_LABEL = { meta: 'Meta', google: 'Google' }

function Stage({ stage, campaigns, isLast }) {
  const [open, setOpen] = useState(false)
  const Icon   = stage.icon
  const active = campaigns.filter(c => c.status === 'active')

  return (
    <div>
      <div className="rounded-2xl overflow-hidden" style={{ background: '#0d1117', border: `1.5px solid ${stage.neon}50` }}>
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3.5 cursor-pointer hover:bg-white/[0.03] transition-colors"
          onClick={() => setOpen(!open)}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${stage.neon}18`, border: `1.5px solid ${stage.neon}40` }}
            >
              <Icon size={18} style={{ color: stage.neon }} />
            </div>
            <div>
              <p className="text-white font-bold text-sm">{stage.label}</p>
              <p className="text-white/65 text-xs mt-0.5">{stage.sub}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2.5 py-1 rounded-full" style={{ background: `${stage.neon}20`, color: stage.neon }}>
              {stage.tag}
            </span>
            <ChevronRight
              size={14}
              style={{ color: `${stage.neon}70`, transform: open ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.2s' }}
            />
          </div>
        </div>

        {/* Métricas */}
        <div className="grid grid-cols-3" style={{ borderTop: `1px solid ${stage.neon}25` }}>
          {[
            { label: 'Meta',   val: campaigns.filter(c => c.platform === 'meta').length   || '—' },
            { label: 'Google', val: campaigns.filter(c => c.platform === 'google').length || '—' },
            { label: 'Camps.', val: active.length || '—' },
          ].map((m, i) => (
            <div key={m.label} className="py-3 text-center" style={{ borderLeft: i > 0 ? `1px solid ${stage.neon}25` : 'none' }}>
              <p className="text-sm font-bold" style={{ color: stage.neon }}>{m.val}</p>
              <p className="text-xs text-white/65 mt-0.5">{m.label}</p>
            </div>
          ))}
        </div>

        {/* Campanhas expandidas */}
        {open && (
          <div className="p-3 space-y-1.5" style={{ borderTop: `1px solid ${stage.neon}25` }}>
            {active.length === 0 && (
              <p className="text-white/55 text-xs text-center py-2">Nenhuma campanha nesta etapa</p>
            )}
            {active.map(c => (
              <div
                key={c.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer hover:bg-white/5 transition-colors"
                style={{ border: `1px solid ${stage.neon}30` }}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-white/90 text-sm truncate">{c.name}</p>
                  <p className="text-white/60 text-[10px] mt-0.5">{PLAT_LABEL[c.platform]} · R${c.budget}/dia</p>
                </div>
                <ChevronRight size={13} style={{ color: `${stage.neon}60` }} />
              </div>
            ))}
            <button
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed text-sm transition-colors"
              style={{ borderColor: `${stage.neon}35`, color: `${stage.neon}80` }}
            >
              <Plus size={13} />
              Adicionar campanha
            </button>
          </div>
        )}
      </div>

      {!isLast && (
        <div className="flex justify-center my-1.5">
          <div className="w-px h-3 bg-white/10" />
        </div>
      )}
    </div>
  )
}

export default function FunnelColumn() {
  const [campaigns, setCampaigns] = useState([])

  useEffect(() => {
    const load = () =>
      fetch(`${API}/api/campaigns`)
        .then(r => r.ok ? r.json() : [])
        .then(setCampaigns)
        .catch(() => {})

    load()
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [])

  const totalActive = campaigns.filter(c => c.status === 'active').length
  const totalBudget = campaigns.filter(c => c.status === 'active').reduce((s, c) => s + (c.budget || 0), 0)

  return (
    <div
      className="flex flex-col p-4 w-[340px] rounded-2xl"
      style={{
        background: '#0d1117',
        border: '1.5px solid rgba(255,255,255,0.1)',
        boxShadow: '0 0 40px rgba(139,92,246,0.12), 0 8px 32px rgba(0,0,0,0.25)',
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      <p className="text-xs font-bold text-white/60 uppercase tracking-widest text-center mb-4">
        Funil de Vendas
      </p>

      <div className="flex flex-col gap-0">
        {STAGES.map((s, i) => (
          <Stage
            key={s.id}
            stage={s}
            campaigns={campaigns.filter(c => c.stage === s.id)}
            isLast={i === STAGES.length - 1}
          />
        ))}
      </div>

      {/* Resumo total */}
      <div className="grid grid-cols-3 mt-4 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
        {[
          { label: 'Campanhas', val: totalActive || '—',                              color: '#38bdf8' },
          { label: 'Orçamento', val: totalBudget ? `R$${totalBudget}/d` : '—',        color: '#a78bfa' },
          { label: 'ROAS',      val: '—',                                             color: '#34d399' },
        ].map((m, i) => (
          <div key={m.label} className="text-center" style={{ borderLeft: i > 0 ? '1px solid rgba(255,255,255,0.07)' : 'none' }}>
            <p className="text-base font-bold" style={{ color: m.color }}>{m.val}</p>
            <p className="text-xs text-white/60 mt-0.5">{m.label}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
