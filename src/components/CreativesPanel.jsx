import { useState, useEffect } from 'react'
import { Film, FileText, TrendingUp, TrendingDown, XCircle, Star, ChevronDown, ChevronRight, Activity, BarChart2, MousePointerClick, Globe, Play, Eye, Trash2, RefreshCw } from 'lucide-react'

const API = 'http://localhost:3001'

const STATUS_CONFIG = {
  top_performer: { label: 'Top Performer', color: '#f59e0b', bg: '#f59e0b15', icon: Star },
  active:        { label: 'Ativo',          color: '#34d399', bg: '#34d39915', icon: Activity },
  underperforming: { label: 'Fraco',        color: '#f97316', bg: '#f9731615', icon: TrendingDown },
  disqualified:  { label: 'Desqualificado', color: '#ef4444', bg: '#ef444415', icon: XCircle },
}

const STAGE_COLOR = { tofu: '#38bdf8', mofu: '#a78bfa', bofu: '#34d399' }
const STAGE_LABEL = { tofu: 'ToFu', mofu: 'MoFu', bofu: 'BoFu' }

const API_BASE = 'http://localhost:3001'

function Thumb({ creative, cfg }) {
  const src = creative.thumbPath
    ? `${API_BASE}/thumbnails/${creative.thumbPath}`
    : creative.thumbUrl || null

  if (src) {
    return (
      <img
        src={src}
        alt={creative.name}
        className="w-14 h-14 rounded-lg object-cover flex-shrink-0"
        style={{ border: `1px solid ${cfg.color}30` }}
        onError={e => { e.target.style.display = 'none' }}
      />
    )
  }
  const TypeIcon = creative.type === 'video' ? Film : FileText
  return (
    <div
      className="w-14 h-14 rounded-lg flex items-center justify-center flex-shrink-0"
      style={{ background: cfg.bg, border: `1px solid ${cfg.color}20` }}
    >
      <TypeIcon size={20} style={{ color: `${cfg.color}60` }} />
    </div>
  )
}

function MetricBar({ label, value, max, color, icon: Icon }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div>
      <div className="flex items-center justify-between mb-0.5">
        <div className="flex items-center gap-1">
          <Icon size={9} style={{ color }} />
          <span className="text-[10px] text-white/50">{label}</span>
        </div>
        <span className="text-[10px] font-bold text-white/80">{value?.toLocaleString('pt-BR') ?? '—'}</span>
      </div>
      <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}

function CreativeRow({ creative, onDelete }) {
  const [expanded, setExpanded] = useState(false)
  const cfg  = STATUS_CONFIG[creative.status] || STATUS_CONFIG.active
  const Icon = cfg.icon

  const hasExtra = true

  return (
    <div
      className="rounded-xl p-2.5 mb-1.5"
      style={{ background: cfg.bg, border: `1px solid ${cfg.color}30` }}
    >
      <div className="flex gap-2.5">
        {/* Thumbnail */}
        <Thumb creative={creative} cfg={cfg} />

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-1 mb-1">
            <span className="text-white/80 text-xs font-medium leading-tight line-clamp-2">{creative.name}</span>
            <div className="flex items-center gap-1 flex-shrink-0 ml-1">
              <button
                onClick={() => setExpanded(v => !v)}
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full transition-all"
                style={{
                  background: expanded ? `${cfg.color}25` : 'rgba(255,255,255,0.06)',
                  border: `1px solid ${expanded ? cfg.color + '50' : 'rgba(255,255,255,0.1)'}`,
                  color: expanded ? cfg.color : 'rgba(255,255,255,0.35)',
                }}
                title="Ver métricas"
              >
                <BarChart2 size={9} />
              </button>
              <span
                className="text-[9px] px-1.5 py-0.5 rounded-full font-medium flex items-center gap-1"
                style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.color}40` }}
              >
                <Icon size={8} />
                {cfg.label}
              </span>
              <button
                onClick={() => onDelete(creative.id)}
                className="text-white/15 hover:text-red-400 transition-colors"
                title="Remover criativo"
              >
                <Trash2 size={9} />
              </button>
            </div>
          </div>

          {/* Métricas rápidas */}
          {(creative.ctr != null || creative.cpm != null) && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <span className="text-white/40 text-[10px]">CTR</span>
                <span className="text-[10px] font-bold" style={{ color: creative.ctr >= 2 ? '#34d399' : creative.ctr < 1 ? '#ef4444' : '#f59e0b' }}>
                  {creative.ctr != null ? `${creative.ctr.toFixed(2)}%` : '—'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-white/40 text-[10px]">CPM</span>
                <span className="text-white/60 text-[10px]">{creative.cpm != null ? `R$${creative.cpm.toFixed(0)}` : '—'}</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-white/40 text-[10px]">Gasto</span>
                <span className="text-white/60 text-[10px]">{creative.spend != null ? `R$${creative.spend.toFixed(0)}` : '—'}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Card expandido de métricas */}
      {expanded && (
        <div className="mt-2.5 pt-2.5" style={{ borderTop: `1px solid ${cfg.color}20` }}>

          {/* Grade principal — sempre visível */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 mb-2">
            {[
              { label: 'Impressões',    val: creative.impressions != null ? creative.impressions.toLocaleString('pt-BR') : '—' },
              { label: 'Frequência',    val: creative.frequency   > 0 ? creative.frequency.toFixed(1) + 'x' : '—' },
              { label: 'Cliques',       val: creative.clicks      > 0 ? creative.clicks.toLocaleString('pt-BR') : '—' },
              { label: 'Acesso ao site',val: creative.linkClicks  > 0 ? creative.linkClicks.toLocaleString('pt-BR') : '—' },
              { label: 'CPC',           val: creative.cpc         > 0 ? `R$${creative.cpc.toFixed(2)}` : '—' },
              { label: 'Compras',       val: creative.purchases   > 0 ? creative.purchases : '—' },
            ].map(({ label, val }) => (
              <div key={label}>
                <p className="text-[9px] text-white/35 mb-0.5">{label}</p>
                <p className="text-[11px] font-bold text-white/80">{val}</p>
              </div>
            ))}
          </div>

          {/* Métricas de vídeo — sempre visível */}
          <div className="pt-2" style={{ borderTop: `1px solid ${cfg.color}15` }}>
            <p className="text-[9px] text-white/35 mb-1.5 uppercase tracking-widest">Vídeo</p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 mb-2">
              {[
                { label: 'Plays',           val: creative.videoPlays  > 0 ? creative.videoPlays.toLocaleString('pt-BR') : '—' },
                { label: 'Média assistida', val: creative.videoAvgSec > 0 ? creative.videoAvgSec.toFixed(1) + 's'        : '—' },
              ].map(({ label, val }) => (
                <div key={label}>
                  <p className="text-[9px] text-white/35 mb-0.5">{label}</p>
                  <p className="text-[11px] font-bold text-white/80">{val}</p>
                </div>
              ))}
            </div>

            {/* Barra de retenção */}
            <p className="text-[9px] text-white/35 mb-1">Retenção</p>
            <div className="flex gap-1.5 items-end h-6">
              {[
                { label: '25%', val: creative.videoP25 },
                { label: '50%', val: creative.videoP50 },
                { label: '75%', val: creative.videoP75 },
              ].map(({ label, val }) => {
                const pct = (creative.videoPlays > 0 && val > 0) ? Math.round((val / creative.videoPlays) * 100) : 0
                return (
                  <div key={label} className="flex-1 flex flex-col items-center gap-0.5">
                    <span className="text-[8px] text-white/40">{pct > 0 ? pct + '%' : '—'}</span>
                    <div
                      className="w-full rounded-sm"
                      style={{ height: '3px', background: pct > 0 ? `rgba(56,189,248,${0.3 + pct * 0.005})` : 'rgba(255,255,255,0.08)' }}
                    />
                    <span className="text-[8px] text-white/25">{label}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StatusGroup({ label, color, bg, icon: Icon, creatives, onDelete }) {
  const [open, setOpen] = useState(creatives.length > 0 && label !== 'Desqualificado')

  if (creatives.length === 0) return null

  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Icon size={11} style={{ color }} />
          <span className="text-xs font-semibold" style={{ color }}>{label}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: bg, color }}>
            {creatives.length}
          </span>
        </div>
        {open
          ? <ChevronDown size={11} style={{ color: `${color}60` }} />
          : <ChevronRight size={11} style={{ color: `${color}60` }} />
        }
      </button>

      {open && (
        <div className="mt-1 pl-1">
          {creatives.map(c => <CreativeRow key={c.id} creative={c} onDelete={onDelete} />)}
        </div>
      )}
    </div>
  )
}

export default function CreativesPanel({ platform }) {
  const [creatives, setCreatives] = useState([])
  const [stage, setStage]         = useState('tofu')
  const [syncing, setSyncing]     = useState(false)

  const neon  = platform === 'meta' ? '#3b82f6' : '#a855f7'

  const load = async () => {
    try {
      const res = await fetch(`${API}/api/creatives?platform=${platform}`)
      if (res.ok) setCreatives(await res.json())
    } catch {}
  }

  const deleteCreative = async (id) => {
    await fetch(`${API}/api/creatives/${id}`, { method: 'DELETE' })
    load()
  }

  const syncNow = async () => {
    setSyncing(true)
    try {
      await fetch(`${API}/api/automation/sync-metrics`, { method: 'POST' })
      await load()
    } catch {}
    setSyncing(false)
  }

  useEffect(() => { load(); const id = setInterval(load, 15000); return () => clearInterval(id) }, [platform])

  const filtered = creatives.filter(c => c.stage === stage)

  const groups = [
    { key: 'top_performer',  ...STATUS_CONFIG.top_performer },
    { key: 'active',         ...STATUS_CONFIG.active },
    { key: 'underperforming',...STATUS_CONFIG.underperforming },
    { key: 'disqualified',   ...STATUS_CONFIG.disqualified },
  ]

  const total = creatives.length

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
        <Film size={16} style={{ color: neon }} />
        <div className="flex-1">
          <p className="text-white/80 text-sm font-bold">Criativos</p>
          <p className="text-white/50 text-[10px]">{platform === 'meta' ? 'Meta Ads' : 'Google Ads'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={syncNow}
            disabled={syncing}
            title="Sincronizar com Meta"
            className="text-white/25 hover:text-white/60 transition-colors disabled:opacity-30"
          >
            <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
          </button>
          <div className="text-right">
            <p className="text-xs font-bold" style={{ color: neon }}>{total}</p>
            <p className="text-white/40 text-[10px]">enviados</p>
          </div>
        </div>
      </div>

      {/* Tabs de stage */}
      <div className="flex px-3 pt-2 gap-1" style={{ borderBottom: `1px solid ${neon}15` }}>
        {['tofu', 'mofu', 'bofu'].map(s => (
          <button
            key={s}
            onClick={() => setStage(s)}
            className="flex-1 py-1.5 text-[10px] font-bold rounded-lg mb-2 transition-all"
            style={{
              background: stage === s ? `${STAGE_COLOR[s]}20` : 'transparent',
              color: stage === s ? STAGE_COLOR[s] : '#ffffff30',
              border: stage === s ? `1px solid ${STAGE_COLOR[s]}40` : '1px solid transparent',
            }}
          >
            {STAGE_LABEL[s]}
          </button>
        ))}
      </div>

      {/* Grupos por status */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {filtered.length === 0 ? (
          <p className="text-white/30 text-xs text-center py-6">Nenhum criativo enviado ainda</p>
        ) : (
          groups.map(g => (
            <StatusGroup
              key={g.key}
              label={g.label}
              color={g.color}
              bg={g.bg}
              icon={g.icon}
              creatives={filtered.filter(c => c.status === g.key)}
              onDelete={deleteCreative}
            />
          ))
        )}
      </div>
    </div>
  )
}
