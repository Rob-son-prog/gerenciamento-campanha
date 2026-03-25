import { useState, useEffect, useRef } from 'react'
import { ChevronDown, ChevronRight, TrendingDown, TrendingUp, Loader, Brain, AlertTriangle, Pencil, Check, X, Trash2, RefreshCw } from 'lucide-react'

const API = 'http://localhost:3001'

const STAGES = [
  { id: 'tofu', label: 'Top of Funnel', tag: 'ToFu', color: '#38bdf8' },
  { id: 'mofu', label: 'Middle of Funnel', tag: 'MoFu', color: '#a78bfa' },
  { id: 'bofu', label: 'Bottom of Funnel', tag: 'BoFu', color: '#34d399' },
]

const MetaIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 flex-shrink-0">
    <circle cx="12" cy="12" r="12" fill="#1877F2" />
    <path d="M13 6c-2.4 0-4 1.33-4 4v2H6.67v2.4H9V20h2.67v-5.6h2.13l.33-2.4H11.67V10.4c0-.67.33-1.07 1.07-1.07H13.33V6.07A12 12 0 0013 6z" fill="white"/>
  </svg>
)

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 flex-shrink-0">
    <circle cx="12" cy="12" r="12" fill="white" />
    <circle cx="12" cy="12" r="11" fill="none" stroke="#e5e7eb" strokeWidth="1"/>
    <path d="M17.33 12.13c0-.4-.07-.73-.13-1.13H12v2.13h3c-.13.67-.53 1.27-1.13 1.67v1.33h1.87c1.07-1 1.67-2.47 1.67-4z" fill="#4285F4"/>
    <path d="M12 17.33c1.47 0 2.73-.47 3.67-1.33l-1.87-1.33c-.47.33-1.13.53-1.8.53-1.4 0-2.6-.93-3-2.2H7.07v1.4A5.67 5.67 0 0012 17.33z" fill="#34A853"/>
    <path d="M9 13c-.2-.6-.2-1.4 0-2.27V9.33H7.07A5.67 5.67 0 006.67 12c0 .93.2 1.8.4 2.6L9 13z" fill="#FBBC05"/>
    <path d="M12 9.87c.8 0 1.47.27 2 .8l1.53-1.53A5.45 5.45 0 0012 7.33a5.67 5.67 0 00-4.93 2.67L9 11.4C9.4 10.2 10.6 9.87 12 9.87z" fill="#EA4335"/>
  </svg>
)

function CTRBadge({ ctr, minCTR }) {
  if (!ctr) return <span className="text-white/55 text-[10px]">—</span>
  const ok = ctr >= minCTR
  return (
    <span className="flex items-center gap-0.5 text-[10px] font-bold" style={{ color: ok ? '#34d399' : '#ef4444' }}>
      {ok ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
      {ctr.toFixed(1)}%
    </span>
  )
}

function CampaignCard({ campaign, stage, alerts, platform, onReload }) {
  const [scaling,    setScaling]    = useState(false)
  const [editBudget, setEditBudget] = useState(false)
  const [budgetVal,  setBudgetVal]  = useState(String(campaign.budget || 50))
  const [saving,     setSaving]     = useState(false)
  const inputRef = useRef()

  const isFatigued     = alerts.some(a => a.stage === stage.id && !a.resolved)
  const minCTR         = { tofu: 1, mofu: 2, bofu: 3 }[stage.id]
  const scaleThreshold = { tofu: 2, mofu: 3, bofu: 4 }[stage.id]
  const canScale       = campaign.latestCTR && campaign.latestCTR >= scaleThreshold && campaign.status === 'active'
  const autoNewBudget  = Math.round((campaign.budget || 50) * 1.2)

  const handleScale = async (e) => {
    e.stopPropagation()
    if (scaling) return
    setScaling(true)
    try {
      await fetch(`${API}/api/automation/scale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignName: campaign.name, newBudget: autoNewBudget, platform }),
      })
      onReload?.()
    } catch {}
    setScaling(false)
  }

  const openEdit = (e) => {
    e.stopPropagation()
    setBudgetVal(String(campaign.budget || 50))
    setEditBudget(true)
    setTimeout(() => inputRef.current?.select(), 50)
  }

  const cancelEdit = (e) => { e?.stopPropagation(); setEditBudget(false) }

  const confirmEdit = async (e) => {
    e?.stopPropagation()
    const val = parseInt(budgetVal)
    if (!val || val < 1) return
    setSaving(true)
    try {
      await fetch(`${API}/api/automation/scale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignName: campaign.name, newBudget: val, platform }),
      })
      onReload?.()
    } catch {}
    setSaving(false)
    setEditBudget(false)
  }

  return (
    <div
      className="rounded-xl px-3 py-2.5 transition-colors hover:bg-white/5"
      style={{ border: `1px solid ${isFatigued ? '#ef444430' : canScale ? '#34d39930' : stage.color + '25'}`, background: isFatigued ? '#ef444408' : canScale ? '#34d39908' : 'transparent' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${campaign.status === 'active' ? 'bg-green-400' : 'bg-white/20'}`} />
            <p className="text-white/90 text-xs font-medium truncate">{campaign.name}</p>
          </div>

          {/* Orçamento — clicável para editar */}
          {editBudget ? (
            <div className="flex items-center gap-1 mt-0.5" onClick={e => e.stopPropagation()}>
              <span className="text-white/40 text-[10px]">R$</span>
              <input
                ref={inputRef}
                type="number"
                min="1"
                value={budgetVal}
                onChange={e => setBudgetVal(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') confirmEdit(e); if (e.key === 'Escape') cancelEdit(e) }}
                className="w-16 text-[11px] text-white bg-transparent border-b border-white/30 focus:border-white/60 outline-none px-0.5"
              />
              <span className="text-white/40 text-[10px]">/dia</span>
              <button onClick={confirmEdit} disabled={saving} className="ml-1 text-green-400 hover:text-green-300 transition-colors disabled:opacity-40">
                {saving ? <Loader size={10} className="animate-spin" /> : <Check size={10} />}
              </button>
              <button onClick={cancelEdit} className="text-white/30 hover:text-white/50 transition-colors">
                <X size={10} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 mt-0.5">
              <p className="text-white/60 text-[10px]">R${campaign.budget}/dia · {campaign.creativesCount || 0} criativos</p>
              <button onClick={openEdit} className="text-white/20 hover:text-white/50 transition-colors" title="Editar orçamento">
                <Pencil size={9} />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {isFatigued && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: '#ef444420', color: '#ef4444' }}>
              ⚠ fadiga
            </span>
          )}
          {canScale && !editBudget && (
            <button
              onClick={handleScale}
              disabled={scaling}
              title={`Escalar +20% → R$${autoNewBudget}/dia`}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[9px] font-bold transition-all disabled:opacity-50"
              style={{ background: '#34d39920', border: '1px solid #34d39940', color: '#34d399' }}
            >
              {scaling ? <Loader size={9} className="animate-spin" /> : <TrendingUp size={9} />}
              +20%
            </button>
          )}
          <button
            onClick={async (e) => { e.stopPropagation(); if (!confirm(`Remover "${campaign.name}" do painel?`)) return; await fetch(`${API}/api/campaigns/${campaign.id}`, { method: 'DELETE' }); onReload?.() }}
            className="text-white/15 hover:text-red-400 transition-colors"
            title="Remover do painel"
          >
            <Trash2 size={10} />
          </button>
        </div>
      </div>

      {/* Métricas inline */}
      <div className="flex items-center gap-3 mt-2 pt-2" style={{ borderTop: `1px solid ${stage.color}15` }}>
        <div className="flex items-center gap-1">
          <span className="text-white/60 text-[10px]">CTR</span>
          <CTRBadge ctr={campaign.latestCTR} minCTR={minCTR} />
        </div>
        <div className="flex items-center gap-1">
          <span className="text-white/60 text-[10px]">CPM</span>
          <span className="text-white/75 text-[10px]">{campaign.latestCPM ? `R$${campaign.latestCPM.toFixed(0)}` : '—'}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-white/60 text-[10px]">Gasto</span>
          <span className="text-white/75 text-[10px]">{campaign.totalSpend ? `R$${campaign.totalSpend.toFixed(0)}` : '—'}</span>
        </div>
      </div>

      {/* Análise do Claude */}
      {campaign.analysis && (
        <div className="mt-2 pt-2" style={{ borderTop: `1px solid ${stage.color}15` }}>
          <div className="flex items-center gap-1 mb-1">
            <Brain size={9} style={{ color: stage.color }} />
            <span className="text-[9px] font-medium" style={{ color: stage.color }}>Análise</span>
          </div>
          <p className="text-[10px] leading-relaxed" style={{ color: '#ffffff70' }}>
            {campaign.analysis}
          </p>
        </div>
      )}

      {/* Alerta: precisa de mais criativos */}
      {campaign.needsCreatives && (
        <div className="mt-2 flex items-center gap-1.5 px-2 py-1.5 rounded-lg" style={{ background: '#f59e0b15', border: '1px solid #f59e0b30' }}>
          <AlertTriangle size={10} style={{ color: '#f59e0b' }} />
          <span className="text-[10px] font-medium" style={{ color: '#f59e0b' }}>
            Campanha precisa de mais criativos
          </span>
        </div>
      )}
    </div>
  )
}

function StageSection({ stage, campaigns, alerts, platform, onReload }) {
  const [open, setOpen] = useState(stage.id === 'tofu')
  const list = campaigns.filter(c => c.stage === stage.id)

  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/5 transition-colors"
        style={{ border: `1px solid ${stage.color}25` }}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold" style={{ color: stage.color }}>{stage.tag}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: `${stage.color}20`, color: stage.color }}>
            {list.length}
          </span>
          {alerts.some(a => a.stage === stage.id) && (
            <span className="text-[9px] text-red-400">⚠</span>
          )}
        </div>
        {open
          ? <ChevronDown size={12} style={{ color: `${stage.color}60` }} />
          : <ChevronRight size={12} style={{ color: `${stage.color}60` }} />
        }
      </button>

      {open && (
        <div className="mt-1.5 space-y-1.5 pl-1">
          {list.length === 0 ? (
            <p className="text-white/55 text-xs text-center py-3">Nenhuma campanha</p>
          ) : (
            list.map(c => (
              <CampaignCard key={c.id} campaign={c} stage={stage} alerts={alerts} platform={platform} onReload={onReload} />
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function CampaignPanel({ platform }) {
  const [campaigns, setCampaigns] = useState([])
  const [alerts, setAlerts]       = useState([])
  const [cleaning, setCleaning]   = useState(false)

  const load = async () => {
    try {
      const [c, a] = await Promise.all([
        fetch(`${API}/api/campaigns?platform=${platform}`).then(r => r.json()),
        fetch(`${API}/api/alerts`).then(r => r.json()),
      ])
      setCampaigns(c)
      setAlerts(a)
    } catch {}
  }

  const cleanup = async () => {
    setCleaning(true)
    try {
      await fetch(`${API}/api/automation/cleanup`, { method: 'POST' })
      await load()
    } catch {}
    setCleaning(false)
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [platform])

  const Icon  = platform === 'meta' ? MetaIcon : GoogleIcon
  const neon  = platform === 'meta' ? '#3b82f6' : '#a855f7'
  const label = platform === 'meta' ? 'Meta Ads' : 'Google Ads'

  const totalActive = campaigns.filter(c => c.status === 'active').length
  const totalBudget = campaigns.filter(c => c.status === 'active').reduce((s, c) => s + (c.budget || 0), 0)

  return (
    <div
      className="flex flex-col w-[300px] rounded-2xl overflow-hidden"
      style={{
        background: '#0d1117',
        border: `1.5px solid ${neon}40`,
        boxShadow: `0 0 24px ${neon}15, 0 8px 32px rgba(0,0,0,0.25)`,
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3.5" style={{ borderBottom: `1px solid ${neon}20` }}>
        <Icon />
        <div className="flex-1">
          <p className="text-white/80 text-sm font-bold">Campanhas</p>
          <p className="text-white/65 text-[10px]">{label}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={cleanup}
            disabled={cleaning}
            title="Verificar e remover campanhas deletadas na Meta"
            className="text-white/25 hover:text-white/60 transition-colors disabled:opacity-30"
          >
            <RefreshCw size={12} className={cleaning ? 'animate-spin' : ''} />
          </button>
          <div className="text-right">
            <p className="text-xs font-bold" style={{ color: neon }}>{totalActive}</p>
            <p className="text-white/55 text-[10px]">ativas</p>
          </div>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 px-4 py-3" style={{ borderBottom: `1px solid ${neon}15` }}>
        <div>
          <p className="text-xs font-bold" style={{ color: neon }}>R${totalBudget}/dia</p>
          <p className="text-white/60 text-[10px]">orçamento total</p>
        </div>
        <div>
          <p className="text-xs font-bold text-amber-400">{alerts.filter(a => !a.resolved).length || '—'}</p>
          <p className="text-white/60 text-[10px]">alertas ativos</p>
        </div>
      </div>

      {/* Stages */}
      <div className="flex flex-col px-3 py-3">
        {STAGES.map(stage => (
          <StageSection
            key={stage.id}
            stage={stage}
            campaigns={campaigns}
            alerts={alerts.filter(a => !a.resolved)}
            platform={platform}
            onReload={load}
          />
        ))}
      </div>
    </div>
  )
}
