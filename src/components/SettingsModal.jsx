import { X, Eye, EyeOff, Check, AlertCircle, Link } from 'lucide-react'
import { useState, useEffect } from 'react'

const API = 'http://localhost:3001'

// ── Ícones ──────────────────────────────────────────────────────────────────

const MetaIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
    <circle cx="12" cy="12" r="12" fill="#1877F2" />
    <path d="M13 6c-2.4 0-4 1.33-4 4v2H6.67v2.4H9V20h2.67v-5.6h2.13l.33-2.4H11.67V10.4c0-.67.33-1.07 1.07-1.07H13.33V6.07A12 12 0 0013 6z" fill="white"/>
  </svg>
)

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
    <circle cx="12" cy="12" r="12" fill="white" />
    <circle cx="12" cy="12" r="11" fill="none" stroke="#e5e7eb" strokeWidth="1"/>
    <path d="M17.33 12.13c0-.4-.07-.73-.13-1.13H12v2.13h3c-.13.67-.53 1.27-1.13 1.67v1.33h1.87c1.07-1 1.67-2.47 1.67-4z" fill="#4285F4"/>
    <path d="M12 17.33c1.47 0 2.73-.47 3.67-1.33l-1.87-1.33c-.47.33-1.13.53-1.8.53-1.4 0-2.6-.93-3-2.2H7.07v1.4A5.67 5.67 0 0012 17.33z" fill="#34A853"/>
    <path d="M9 13c-.2-.6-.2-1.4 0-2.27V9.33H7.07A5.67 5.67 0 006.67 12c0 .93.2 1.8.4 2.6L9 13z" fill="#FBBC05"/>
    <path d="M12 9.87c.8 0 1.47.27 2 .8l1.53-1.53A5.45 5.45 0 0012 7.33a5.67 5.67 0 00-4.93 2.67L9 11.4C9.4 10.2 10.6 9.87 12 9.87z" fill="#EA4335"/>
  </svg>
)

const ClaudeIcon = () => (
  <div className="w-5 h-5 rounded-full bg-gradient-to-br from-orange-400 to-purple-500 flex items-center justify-center">
    <span className="text-white text-[9px] font-bold">AI</span>
  </div>
)

// ── Campos por plataforma ───────────────────────────────────────────────────

const TABS = [
  {
    id: 'meta',
    label: 'Meta Ads',
    Icon: MetaIcon,
    color: '#1877F2',
    description: 'Conecte sua conta Meta Business para criar e gerenciar campanhas Advantage+.',
    fields: [
      { key: 'accessToken',      label: 'Access Token',       placeholder: 'EAABs....',                       secret: true  },
      { key: 'adAccountId',      label: 'Ad Account ID',      placeholder: '1249016863773716',                secret: false },
      { key: 'pageId',           label: 'Page ID',            placeholder: '978104058720590',                 secret: false },
      { key: 'pixelId',          label: 'Pixel ID',           placeholder: '1556225008802456',                secret: false },
      { key: 'destinationUrl',   label: 'Destination URL',    placeholder: 'https://iahive.com.br/',          secret: false },
      { key: 'instagramActorId', label: 'Instagram Actor ID', placeholder: 'ID da conta Instagram vinculada', secret: false },
    ],
  },
  {
    id: 'google',
    label: 'Google Ads',
    Icon: GoogleIcon,
    color: '#4285F4',
    description: 'Conecte sua conta Google Ads para criar campanhas Performance Max.',
    fields: [
      { key: 'clientId',       label: 'Client ID',        placeholder: '123456-abc.apps.googleusercontent.com', secret: false },
      { key: 'clientSecret',   label: 'Client Secret',     placeholder: 'GOCSPX-...',                            secret: true  },
      { key: 'developerToken', label: 'Developer Token',   placeholder: 'ABcDeFgHiJ...',                         secret: true  },
      { key: 'customerId',     label: 'Customer ID',       placeholder: '123-456-7890',                          secret: false },
    ],
  },
  {
    id: 'claude',
    label: 'Claude AI',
    Icon: ClaudeIcon,
    color: '#a855f7',
    description: 'Chave da API Anthropic para o motor de decisão automático de campanhas.',
    fields: [
      { key: 'apiKey', label: 'API Key', placeholder: 'sk-ant-api03-...', secret: true },
    ],
  },
]

// ── Helpers ─────────────────────────────────────────────────────────────────

function isConfigured(tab, values) {
  return tab.fields.every(f => values[f.key]?.trim())
}

// ── Componente principal ────────────────────────────────────────────────────

export default function SettingsModal({ open, onClose }) {
  const [activeTab, setActiveTab] = useState('meta')
  const [settings, setSettings]   = useState({ meta: {}, google: {}, claude: {} })
  const [revealed, setRevealed]   = useState({})   // { fieldKey: bool }
  const [dirty, setDirty]         = useState(false)
  const [saving, setSaving]         = useState(false)
  const [saved, setSaved]           = useState(false)
  const [googleConnected, setGoogleConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)

  useEffect(() => {
    if (!open) return
    fetch(`${API}/api/settings`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setSettings(data) })
      .catch(() => {})
    fetch(`${API}/api/google/oauth/status`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setGoogleConnected(data.connected) })
      .catch(() => {})
  }, [open])

  const connectGoogle = async () => {
    setConnecting(true)
    try {
      const data = await fetch(`${API}/api/google/oauth/start`, { method: 'POST' }).then(r => r.json())
      if (data.authUrl) window.open(data.authUrl, '_blank')
      // Fica verificando a conexão a cada 2s por até 2 minutos
      let attempts = 0
      const poll = setInterval(async () => {
        attempts++
        const res = await fetch(`${API}/api/google/oauth/status`).then(r => r.json()).catch(() => null)
        if (res?.connected) {
          setGoogleConnected(true)
          setConnecting(false)
          clearInterval(poll)
        }
        if (attempts > 60) { setConnecting(false); clearInterval(poll) }
      }, 2000)
    } catch {
      setConnecting(false)
    }
  }

  if (!open) return null

  const tab = TABS.find(t => t.id === activeTab)
  const vals = settings[activeTab] || {}

  const set = (key, value) => {
    setSettings(s => ({ ...s, [activeTab]: { ...s[activeTab], [key]: value } }))
    setDirty(true)
    setSaved(false)
  }

  const toggleReveal = (key) => setRevealed(r => ({ ...r, [key]: !r[key] }))

  const save = async () => {
    setSaving(true)
    try {
      await fetch(`${API}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: activeTab, values: vals }),
      })
      setDirty(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch {
      // backend offline
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div
        className="w-full max-w-2xl rounded-2xl overflow-hidden shadow-2xl"
        style={{ background: '#0d1117', border: '1.5px solid rgba(255,255,255,0.1)' }}
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div>
            <h2 className="text-white font-bold text-base">Configurações</h2>
            <p className="text-white/40 text-xs mt-0.5">Integrações de plataforma</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-white/30 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex" style={{ minHeight: 420 }}>
          {/* Sidebar */}
          <div className="w-48 flex-shrink-0 p-3 space-y-1" style={{ borderRight: '1px solid rgba(255,255,255,0.07)' }}>
            {TABS.map(t => {
              const configured = isConfigured(t, settings[t.id] || {})
              return (
                <button
                  key={t.id}
                  onClick={() => { setActiveTab(t.id); setDirty(false); setSaved(false) }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left"
                  style={{
                    background: activeTab === t.id ? `${t.color}18` : 'transparent',
                    border: activeTab === t.id ? `1px solid ${t.color}40` : '1px solid transparent',
                  }}
                >
                  <t.Icon />
                  <div className="flex-1 min-w-0">
                    <p className="text-white/80 text-xs font-medium">{t.label}</p>
                  </div>
                  {configured
                    ? <div className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" />
                    : <div className="w-1.5 h-1.5 rounded-full bg-white/20 flex-shrink-0" />
                  }
                </button>
              )
            })}
          </div>

          {/* Content */}
          <div className="flex-1 p-6 flex flex-col">
            {/* Tab header */}
            <div className="flex items-center gap-3 mb-5">
              <tab.Icon />
              <div>
                <p className="text-white font-semibold text-sm">{tab.label}</p>
                <p className="text-white/40 text-xs mt-0.5">{tab.description}</p>
              </div>
            </div>

            {/* Status badge */}
            <div className="mb-5">
              {isConfigured(tab, vals)
                ? (
                  <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/25">
                    <Check size={10} />
                    Configurado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25">
                    <AlertCircle size={10} />
                    Pendente
                  </span>
                )
              }
            </div>

            {/* Fields */}
            <div className="space-y-4 flex-1">
              {tab.fields.map(f => (
                <div key={f.key}>
                  <label className="text-white/50 text-xs font-medium block mb-1.5">{f.label}</label>
                  <div className="relative">
                    <input
                      type={f.secret && !revealed[f.key] ? 'password' : 'text'}
                      value={vals[f.key] || ''}
                      onChange={e => set(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      className="w-full rounded-xl px-3 py-2.5 text-sm text-white/80 placeholder-white/20 focus:outline-none transition-colors"
                      style={{
                        background: '#161b27',
                        border: '1px solid rgba(255,255,255,0.1)',
                      }}
                      onFocus={e => e.target.style.borderColor = `${tab.color}60`}
                      onBlur={e  => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
                    />
                    {f.secret && (
                      <button
                        type="button"
                        onClick={() => toggleReveal(f.key)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/60 transition-colors"
                      >
                        {revealed[f.key] ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between mt-6 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
              <p className="text-white/25 text-xs">Salvo localmente · nunca enviado para servidores externos</p>
              <div className="flex items-center gap-2">
                {activeTab === 'google' && (
                  <button
                    onClick={connectGoogle}
                    disabled={connecting || googleConnected}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{
                      background: googleConnected ? '#22c55e20' : '#4285F420',
                      border:     googleConnected ? '1px solid #22c55e40' : '1px solid #4285F440',
                      color:      googleConnected ? '#22c55e' : '#4285F4',
                    }}
                  >
                    {googleConnected
                      ? <><Check size={13} /> Conectado</>
                      : connecting
                        ? 'Aguardando...'
                        : <><Link size={13} /> Conectar Google</>
                    }
                  </button>
                )}
                <button
                  onClick={save}
                  disabled={!dirty || saving}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: saved ? '#22c55e20' : `${tab.color}20`,
                    border:     saved ? '1px solid #22c55e40' : `1px solid ${tab.color}40`,
                    color:      saved ? '#22c55e' : tab.color,
                  }}
                >
                  {saved ? <><Check size={13} /> Salvo</> : saving ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
