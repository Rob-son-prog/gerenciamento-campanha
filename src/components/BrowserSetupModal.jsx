import { useState, useEffect, useRef } from 'react'
import { X, Chrome, CheckCircle, AlertCircle, Loader, ArrowRight } from 'lucide-react'

const API = 'http://localhost:3001'

const STEPS = [
  { id: 'open',    label: 'Abrir Chrome dedicado'  },
  { id: 'login',   label: 'Fazer login'             },
  { id: 'confirm', label: 'Confirmar sessão ativa'  },
  { id: 'close',   label: 'Fechar e salvar sessão'  },
]

const PLATFORMS = [
  {
    id:       'meta',
    label:    'Meta',
    icon:     '📘',
    color:    '#1877F2',
    loginUrl: 'facebook.com',
    openRoute:  '/api/browser/open-login',
    desc:     'Login na conta Meta (Facebook)',
  },
  {
    id:       'google',
    label:    'Google',
    icon:     '🎯',
    color:    '#4285F4',
    loginUrl: 'ads.google.com',
    openRoute:  '/api/browser/open-google-login',
    desc:     'Login na conta Google Ads',
  },
]

function PlatformSetup({ platform, onDone }) {
  const [step, setStep]         = useState(0)
  const [error, setError]       = useState(null)
  const pollRef                 = useRef(null)

  // Poll detecta login
  useEffect(() => {
    if (step !== 2) { clearInterval(pollRef.current); return }
    pollRef.current = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/browser/check-login?platform=${platform.id}`)
        const d = await r.json()
        if (d.loggedIn) {
          setStep(3)
          clearInterval(pollRef.current)
        }
      } catch {}
    }, 3000)
    return () => clearInterval(pollRef.current)
  }, [step, platform.id])

  const handleOpen = async () => {
    setStep(1)
    setError(null)
    try {
      const r = await fetch(`${API}${platform.openRoute}`, { method: 'POST' })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error || 'Não foi possível abrir o Chrome')
      }
      setStep(2)
    } catch (err) {
      setError(err.message)
      setStep(0)
    }
  }

  const handleConfirm = async () => {
    setStep(4)
    await fetch(`${API}/api/browser/close`, { method: 'POST' })
    setTimeout(onDone, 1200)
  }

  return (
    <div className="space-y-4">
      {/* Steps */}
      <div className="space-y-2.5">
        {STEPS.map((s, i) => {
          const isDone   = (step === 4 && i <= 3) || (step === 3 && i <= 2) || (step === 2 && i <= 1) || (step === 1 && i === 0)
          const isActive = (step === 1 && i === 0) || (step === 2 && i === 1) || (step === 3 && i === 2) || (step === 4 && i === 3)
          return (
            <div key={s.id} className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0">
                {isDone && !isActive
                  ? <CheckCircle size={18} className="text-green-400" />
                  : isActive
                    ? <Loader size={16} className="text-blue-400 animate-spin" />
                    : <div className="w-2 h-2 rounded-full bg-white/15" />
                }
              </div>
              <span className={`text-sm ${isDone ? 'text-green-400' : isActive ? 'text-white/80' : 'text-white/25'}`}>
                {s.label}
              </span>
            </div>
          )
        })}
      </div>

      {/* Instrução */}
      {step === 0 && (
        <div className="rounded-xl p-4 space-y-2" style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.07)' }}>
          <p className="text-white/60 text-sm">
            Um Chrome <strong className="text-white/80">separado do seu Chrome pessoal</strong> vai abrir em <strong className="text-white/80">{platform.loginUrl}</strong>.
            Faça login normalmente — a sessão fica salva e a automação nunca pede senha de novo.
          </p>
          <p className="text-white/35 text-xs">Isso só precisa ser feito <strong className="text-white/50">uma vez</strong>.</p>
        </div>
      )}

      {step === 2 && (
        <div className="rounded-xl p-4" style={{ background: `${platform.color}10`, border: `1px solid ${platform.color}30` }}>
          <p className="text-sm font-medium mb-1" style={{ color: platform.color }}>Aguardando login...</p>
          <p className="text-xs opacity-60" style={{ color: platform.color }}>
            No Chrome que abriu, faça login em <strong>{platform.loginUrl}</strong>.<br />
            2FA é aceito normalmente. O app detecta automaticamente quando terminar.
          </p>
          <div className="flex items-center gap-2 mt-3">
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: platform.color }} />
            <span className="text-xs opacity-50" style={{ color: platform.color }}>Verificando a cada 3 segundos...</span>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-xl p-4" style={{ background: '#22c55e10', border: '1px solid #22c55e30' }}>
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle size={15} className="text-green-400" />
            <p className="text-green-400 text-sm font-medium">Login detectado!</p>
          </div>
          <p className="text-green-400/60 text-xs">Sessão {platform.label} ativa. Confirme para salvar.</p>
        </div>
      )}

      {step === 4 && (
        <div className="rounded-xl p-4" style={{ background: '#22c55e10', border: '1px solid #22c55e30' }}>
          <div className="flex items-center gap-2">
            <CheckCircle size={15} className="text-green-400" />
            <p className="text-green-400 text-sm font-medium">Configuração {platform.label} concluída!</p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl p-3 flex items-start gap-2" style={{ background: '#ef444410', border: '1px solid #ef444430' }}>
          <AlertCircle size={14} className="text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400/80 text-xs">{error}</p>
        </div>
      )}

      {/* Botão de ação */}
      <div className="flex justify-end">
        {step === 0 && (
          <button
            onClick={handleOpen}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all"
            style={{ background: `${platform.color}20`, border: `1px solid ${platform.color}40`, color: platform.color }}
          >
            <Chrome size={14} />
            Abrir Chrome
            <ArrowRight size={14} />
          </button>
        )}
        {step === 3 && (
          <button
            onClick={handleConfirm}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all"
            style={{ background: '#22c55e20', border: '1px solid #22c55e40', color: '#22c55e' }}
          >
            <CheckCircle size={14} />
            Confirmar e salvar
          </button>
        )}
      </div>
    </div>
  )
}

export default function BrowserSetupModal({ open, onClose }) {
  const [tab, setTab] = useState('meta')
  const [done, setDone] = useState({ meta: false, google: false })

  useEffect(() => {
    if (!open) {
      setTab('meta')
      setDone({ meta: false, google: false })
    }
  }, [open])

  if (!open) return null

  const activePlatform = PLATFORMS.find(p => p.id === tab)
  const allDone = done.meta && done.google

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div
        className="w-full max-w-md rounded-2xl overflow-hidden shadow-2xl"
        style={{ background: '#0d1117', border: '1.5px solid rgba(255,255,255,0.1)' }}
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: '#ffffff10', border: '1px solid rgba(255,255,255,0.1)' }}>
              <Chrome size={15} className="text-white/60" />
            </div>
            <div>
              <h2 className="text-white font-bold text-sm">Configurar Chrome</h2>
              <p className="text-white/40 text-xs mt-0.5">Login único por plataforma — sessão salva para sempre</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white/60 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex px-6 pt-4 gap-2">
          {PLATFORMS.map(p => (
            <button
              key={p.id}
              onClick={() => setTab(p.id)}
              className="flex items-center gap-2 flex-1 py-2 rounded-xl text-sm font-semibold transition-all"
              style={{
                background: tab === p.id ? `${p.color}20` : 'transparent',
                border:     tab === p.id ? `1px solid ${p.color}40` : '1px solid rgba(255,255,255,0.07)',
                color:      tab === p.id ? p.color : 'rgba(255,255,255,0.35)',
              }}
            >
              <span>{p.icon}</span>
              {p.label}
              {done[p.id] && <CheckCircle size={12} className="text-green-400 ml-auto" />}
            </button>
          ))}
        </div>

        {/* Conteúdo da plataforma ativa */}
        <div className="px-6 py-5">
          <p className="text-white/40 text-xs mb-4">{activePlatform.desc}</p>
          <PlatformSetup
            key={tab}
            platform={activePlatform}
            onDone={() => setDone(d => ({ ...d, [tab]: true }))}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <button onClick={onClose} className="text-white/30 hover:text-white/50 text-sm transition-colors">
            {allDone ? 'Fechar' : 'Cancelar'}
          </button>
          {allDone && (
            <span className="text-green-400 text-xs flex items-center gap-1.5">
              <CheckCircle size={13} />
              Meta e Google configurados
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
