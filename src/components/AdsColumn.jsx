import { useState, useEffect } from 'react'
import { MoreHorizontal, Plus, ChevronDown } from 'lucide-react'
import FolderCard from './FolderCard'

const API = 'http://localhost:3001'

const MetaIcon = () => (
  <svg viewBox="0 0 36 36" fill="none" className="w-8 h-8">
    <circle cx="18" cy="18" r="18" fill="#1877F2" />
    <path d="M19.5 9c-3.6 0-6 2-6 6v3H10v3.6h3.5V30h4V21.6h3.2l.5-3.6h-3.7v-2.6c0-1 .5-1.6 1.6-1.6H21V9.1A18 18 0 0019.5 9z" fill="white"/>
  </svg>
)

const GoogleIcon = () => (
  <svg viewBox="0 0 36 36" fill="none" className="w-8 h-8">
    <circle cx="18" cy="18" r="18" fill="white" />
    <circle cx="18" cy="18" r="17" fill="none" stroke="#e5e7eb" strokeWidth="1.5"/>
    <path d="M26 18.2c0-.6-.1-1.1-.2-1.7H18v3.2h4.5c-.2 1-.8 1.9-1.7 2.5v2h2.8c1.6-1.5 2.4-3.7 2.4-6z" fill="#4285F4"/>
    <path d="M18 26c2.2 0 4.1-.7 5.5-2l-2.8-2c-.7.5-1.7.8-2.7.8-2.1 0-3.9-1.4-4.5-3.3H10.6v2.1C12 24.4 14.8 26 18 26z" fill="#34A853"/>
    <path d="M13.5 19.5a5.4 5.4 0 010-3.4v-2.2H10.6A8.5 8.5 0 0010 18c0 1.4.3 2.7.6 3.9l2.9-2.4z" fill="#FBBC05"/>
    <path d="M18 12.8c1.2 0 2.2.4 3 1.2l2.3-2.3C21.8 10.3 20 9.5 18 9.5c-3.2 0-6 1.6-7.4 4l2.9 2.2c.6-1.8 2.3-2.9 4.5-2.9z" fill="#EA4335"/>
  </svg>
)

const CONFIG = {
  meta: {
    Icon: MetaIcon,
    label: 'Meta Ads',
    neon: '#3b82f6',
    glow: 'rgba(59,130,246,0.2)',
    headerGradient: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
    stats: [
      { label: 'Impressões', value: '—' },
      { label: 'CTR', value: '—' },
      { label: 'Gasto', value: '—' },
    ],
  },
  google: {
    Icon: GoogleIcon,
    label: 'Google Ads',
    neon: '#a855f7',
    glow: 'rgba(168,85,247,0.2)',
    headerGradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)',
    stats: [
      { label: 'Impressões', value: '—' },
      { label: 'CTR', value: '—' },
      { label: 'Gasto', value: '—' },
    ],
  },
}

const FUNNEL_STAGES = [
  { id: 'tofu', label: 'ToFu', tag: 'Frio',   color: '#38bdf8' },
  { id: 'mofu', label: 'MoFu', tag: 'Morno',  color: '#a78bfa' },
  { id: 'bofu', label: 'BoFu', tag: 'Quente', color: '#34d399' },
]

function StageSection({ stage, platform, neon }) {
  const [open, setOpen] = useState(stage.id === 'tofu')

  return (
    <div className="mb-2">
      <button
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/5 transition-colors"
        style={{ border: `1px solid ${stage.color}30` }}
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold" style={{ color: stage.color }}>{stage.label}</span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full"
            style={{ background: `${stage.color}20`, color: stage.color }}
          >
            {stage.tag}
          </span>
        </div>
        <ChevronDown
          size={12}
          style={{
            color: `${stage.color}60`,
            transform: open ? 'rotate(180deg)' : 'rotate(0)',
            transition: 'transform 0.2s',
          }}
        />
      </button>

      {open && (
        <div className="mt-1.5 space-y-1.5 pl-1">
          <FolderCard platform={platform} stage={stage.id} neon={neon} />
        </div>
      )}
    </div>
  )
}

export default function AdsColumn({ platform = 'meta' }) {
  const { Icon, label, neon, glow, headerGradient, stats } = CONFIG[platform]
  const [campaigns, setCampaigns] = useState([])

  useEffect(() => {
    const load = () =>
      fetch(`${API}/api/campaigns?platform=${platform}`)
        .then(r => r.ok ? r.json() : [])
        .then(setCampaigns)
        .catch(() => {})

    load()
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [platform])

  return (
    <div
      className="flex flex-col w-[340px] rounded-2xl overflow-hidden"
      style={{
        background: '#0d1117',
        border: `1.5px solid ${neon}60`,
        boxShadow: `0 0 32px ${glow}, 0 8px 32px rgba(0,0,0,0.25)`,
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Header */}
      <div style={{ background: headerGradient }} className="px-5 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Icon />
            <div>
              <p className="text-white font-bold text-base">{label}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span className="text-amber-300 text-xs">API pendente</span>
              </div>
            </div>
          </div>
          <button className="w-8 h-8 flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors text-white/40 hover:text-white">
            <MoreHorizontal size={16} />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3" style={{ borderBottom: `1px solid ${neon}20` }}>
        {stats.map(({ label, value }, i) => (
          <div
            key={label}
            className="py-4 text-center"
            style={{ borderLeft: i > 0 ? `1px solid ${neon}20` : 'none' }}
          >
            <p className="text-lg font-bold" style={{ color: neon }}>{value}</p>
            <p className="text-xs text-white/65 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Portais — 6 total (ToFu/MoFu/BoFu × Text/Vídeo) */}
      <div className="flex flex-col px-4 pt-4">
        <p className="text-[10px] font-bold uppercase tracking-widest text-white/55 mb-3">
          Portais de criativos
        </p>
        {FUNNEL_STAGES.map(stage => (
          <StageSection key={stage.id} stage={stage} platform={platform} neon={neon} />
        ))}
      </div>

      {/* Campanhas */}
      <div className="px-4 py-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-bold uppercase tracking-widest" style={{ color: neon }}>
            Campanhas ativas
          </p>
          <span className="text-white/55 text-[10px]">{campaigns.filter(c => c.status === 'active').length}</span>
        </div>

        {campaigns.length === 0 ? (
          <p className="text-white/50 text-xs text-center py-2">Nenhuma campanha</p>
        ) : (
          campaigns.filter(c => c.status === 'active').map(c => (
            <div
              key={c.id}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1.5 cursor-pointer transition-colors hover:bg-white/5"
              style={{ border: `1px solid ${neon}20` }}
            >
              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: neon }} />
              <div className="flex-1 min-w-0">
                <p className="text-white/90 text-sm truncate">{c.name}</p>
                <p className="text-white/55 text-[10px] mt-0.5">{c.stage?.toUpperCase()} · R${c.budget}/dia</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
