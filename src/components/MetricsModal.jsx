import { useState, useEffect } from 'react'
import { X, BarChart2, Plus } from 'lucide-react'

const API = 'http://localhost:3001'

export default function MetricsModal({ open, onClose }) {
  const [files, setFiles]     = useState([])
  const [fileId, setFileId]   = useState('')
  const [form, setForm]       = useState({ date: today(), ctr: '', cpm: '', frequency: '', impressions: '', clicks: '', spend: '' })
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const [newAlerts, setNewAlerts] = useState([])

  useEffect(() => {
    if (!open) return
    // Busca todos os criativos cadastrados
    fetch(`${API}/api/files/meta/tofu/text`)
      .then(r => r.json()).then(d => setFiles(prev => [...prev, ...d])).catch(() => {})
    ;['meta','google'].forEach(plat =>
      ['tofu','mofu','bofu'].forEach(stage =>
        ['text','video'].forEach(type =>
          fetch(`${API}/api/files/${plat}/${stage}/${type}`)
            .then(r => r.json())
            .then(d => setFiles(prev => {
              const ids = new Set(prev.map(f => f.id))
              return [...prev, ...d.filter(f => !ids.has(f.id))]
            }))
            .catch(() => {})
        )
      )
    )
  }, [open])

  if (!open) return null

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = async () => {
    if (!fileId || !form.ctr) return
    setSaving(true)
    try {
      const res = await fetch(`${API}/api/metrics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId:      Number(fileId),
          date:        form.date,
          ctr:         Number(form.ctr),
          cpm:         Number(form.cpm),
          frequency:   Number(form.frequency),
          impressions: Number(form.impressions),
          clicks:      Number(form.clicks),
          spend:       Number(form.spend),
        }),
      })
      const data = await res.json()
      setNewAlerts(data.newAlerts || [])
      setSaved(true)
      setForm(f => ({ ...f, date: today(), ctr: '', cpm: '', frequency: '', impressions: '', clicks: '', spend: '' }))
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  const selectedFile = files.find(f => f.id === Number(fileId))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div
        className="w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl"
        style={{ background: '#0d1117', border: '1.5px solid rgba(255,255,255,0.1)' }}
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-3">
            <BarChart2 size={16} className="text-purple-400" />
            <div>
              <h2 className="text-white font-bold text-sm">Inserir Métricas</h2>
              <p className="text-white/40 text-xs mt-0.5">Manual — até a Meta API estar conectada</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white/60 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Criativo */}
          <div>
            <label className="text-white/50 text-xs font-medium block mb-1.5">Criativo</label>
            <select
              value={fileId}
              onChange={e => setFileId(e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-sm text-white/80 focus:outline-none"
              style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <option value="">Selecione o criativo...</option>
              {files.map(f => (
                <option key={f.id} value={f.id}>
                  [{f.platform?.toUpperCase()} / {f.stage?.toUpperCase()} / {f.type}] {f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Data */}
          <div>
            <label className="text-white/50 text-xs font-medium block mb-1.5">Data</label>
            <input
              type="date"
              value={form.date}
              onChange={e => set('date', e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-sm text-white/80 focus:outline-none"
              style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)', colorScheme: 'dark' }}
            />
          </div>

          {/* Métricas principais */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { key: 'ctr',       label: 'CTR (%)',        placeholder: '1.8'   },
              { key: 'cpm',       label: 'CPM (R$)',       placeholder: '12.50' },
              { key: 'frequency', label: 'Frequência',     placeholder: '1.4'   },
            ].map(f => (
              <div key={f.key}>
                <label className="text-white/50 text-xs font-medium block mb-1.5">{f.label}</label>
                <input
                  type="number"
                  step="0.01"
                  value={form[f.key]}
                  onChange={e => set(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  className="w-full rounded-xl px-3 py-2.5 text-sm text-white/80 placeholder-white/20 focus:outline-none"
                  style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)' }}
                />
              </div>
            ))}
          </div>

          {/* Métricas secundárias */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { key: 'impressions', label: 'Impressões',  placeholder: '5000'  },
              { key: 'clicks',      label: 'Cliques',     placeholder: '90'    },
              { key: 'spend',       label: 'Gasto (R$)',  placeholder: '62.00' },
            ].map(f => (
              <div key={f.key}>
                <label className="text-white/50 text-xs font-medium block mb-1.5">{f.label}</label>
                <input
                  type="number"
                  step="0.01"
                  value={form[f.key]}
                  onChange={e => set(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  className="w-full rounded-xl px-3 py-2.5 text-sm text-white/80 placeholder-white/20 focus:outline-none"
                  style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.1)' }}
                />
              </div>
            ))}
          </div>

          {/* Alertas gerados */}
          {newAlerts.length > 0 && (
            <div className="rounded-xl p-3 space-y-1" style={{ background: '#ef444410', border: '1px solid #ef444430' }}>
              <p className="text-red-400 text-xs font-bold">⚠ {newAlerts.length} alerta(s) de fadiga gerado(s)</p>
              {newAlerts.map((a, i) => (
                <p key={i} className="text-red-400/70 text-[10px]">{a.fileName}: {a.reasons[0]}</p>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <p className="text-white/25 text-[10px]">Quando Meta API conectar, isso vira automático</p>
          <button
            onClick={save}
            disabled={!fileId || !form.ctr || saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: '#a855f720', border: '1px solid #a855f740', color: '#a855f7' }}
          >
            {saved ? '✓ Salvo' : saving ? 'Salvando...' : <><Plus size={13} /> Salvar métricas</>}
          </button>
        </div>
      </div>
    </div>
  )
}

function today() {
  return new Date().toISOString().split('T')[0]
}
