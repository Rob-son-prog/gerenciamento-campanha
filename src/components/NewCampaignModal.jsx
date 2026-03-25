import { X, ChevronRight } from 'lucide-react'
import { useState } from 'react'

const API = 'http://localhost:3001'

const PLATFORMS  = ['meta', 'google', 'ambos']
const STAGES     = ['tofu', 'mofu', 'bofu']
const OBJECTIVES = ['Reconhecimento de marca', 'Tráfego', 'Engajamento', 'Leads', 'Conversão', 'Vendas do catálogo']

const STAGE_LABELS = { tofu: 'Top of Funnel', mofu: 'Middle of Funnel', bofu: 'Bottom of Funnel' }
const PLAT_LABELS  = { meta: 'Meta Ads', google: 'Google Ads', ambos: 'Ambos' }

export default function NewCampaignModal({ open, onClose, onCreated }) {
  const [step, setStep]   = useState(1)
  const [saving, setSaving] = useState(false)
  const [form, setForm]   = useState({ name: '', platform: '', stage: '', objective: '', budget: '' })

  if (!open) return null

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const canNext =
    step === 1 ? form.name && form.platform :
    step === 2 ? form.stage && form.objective :
    form.budget

  const handleCreate = async () => {
    setSaving(true)
    const platforms = form.platform === 'ambos' ? ['meta', 'google'] : [form.platform]
    try {
      for (const plat of platforms) {
        await fetch(`${API}/api/campaigns`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name:      form.name,
            platform:  plat,
            stage:     form.stage,
            objective: form.objective,
            budget:    Number(form.budget),
          }),
        })
      }
      onCreated?.()
    } catch {
      // backend offline — criada só localmente
    } finally {
      setSaving(false)
      setStep(1)
      setForm({ name: '', platform: '', stage: '', objective: '', budget: '' })
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20 backdrop-blur-sm">
      <div className="bg-white border border-gray-200 rounded-2xl shadow-2xl w-full max-w-md" onMouseDown={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <h2 className="text-gray-900 font-semibold">Nova Campanha</h2>
            <p className="text-gray-400 text-xs mt-0.5">Passo {step} de 3</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Progress */}
        <div className="px-5 pt-4">
          <div className="flex gap-1">
            {[1, 2, 3].map(s => (
              <div key={s} className="h-1 flex-1 rounded-full transition-all duration-300" style={{ background: s <= step ? '#3b82f6' : '#e5e7eb' }} />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {step === 1 && (
            <>
              <div>
                <label className="text-gray-500 text-xs font-medium block mb-1.5">Nome da campanha</label>
                <input
                  autoFocus
                  value={form.name}
                  onChange={e => set('name', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-900 text-sm placeholder-gray-300 focus:outline-none focus:border-blue-400 transition-colors"
                  placeholder="Ex: Black Friday 2025 — Conversão"
                />
              </div>
              <div>
                <label className="text-gray-500 text-xs font-medium block mb-1.5">Plataforma</label>
                <div className="flex gap-2">
                  {PLATFORMS.map(p => (
                    <button key={p} onClick={() => set('platform', p)}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-medium border transition-all ${
                        form.platform === p
                          ? 'border-blue-400 bg-blue-50 text-blue-700'
                          : 'border-gray-200 text-gray-500 hover:border-gray-300 hover:text-gray-700'
                      }`}
                    >
                      {PLAT_LABELS[p]}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <label className="text-gray-500 text-xs font-medium block mb-1.5">Etapa do funil</label>
                <div className="space-y-2">
                  {STAGES.map(s => (
                    <button key={s} onClick={() => set('stage', s)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm border transition-all ${
                        form.stage === s
                          ? 'border-blue-400 bg-blue-50 text-blue-700'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      {STAGE_LABELS[s]}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-gray-500 text-xs font-medium block mb-1.5">Objetivo</label>
                <select value={form.objective} onChange={e => set('objective', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-700 text-sm focus:outline-none focus:border-blue-400 transition-colors bg-white"
                >
                  <option value="">Selecione...</option>
                  {OBJECTIVES.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <label className="text-gray-500 text-xs font-medium block mb-1.5">Orçamento diário (R$)</label>
                <input autoFocus type="number" value={form.budget} onChange={e => set('budget', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-900 text-sm placeholder-gray-300 focus:outline-none focus:border-blue-400 transition-colors"
                  placeholder="Ex: 150"
                />
              </div>
              <div className="bg-gray-50 rounded-xl border border-gray-100 p-4 space-y-2">
                <div className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-3">Resumo</div>
                {[
                  ['Nome',      form.name],
                  ['Plataforma', PLAT_LABELS[form.platform]],
                  ['Etapa',     STAGE_LABELS[form.stage]],
                  ['Objetivo',  form.objective],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs">
                    <span className="text-gray-400">{k}</span>
                    <span className="text-gray-800 font-medium">{v || '—'}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-5 border-t border-gray-100">
          <button
            onClick={() => step > 1 ? setStep(s => s - 1) : onClose()}
            className="px-4 py-2 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors cursor-pointer"
          >
            {step > 1 ? 'Voltar' : 'Cancelar'}
          </button>
          <button
            onClick={() => step < 3 ? setStep(s => s + 1) : handleCreate()}
            disabled={!canNext || saving}
            className="btn-primary rounded-xl disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {step < 3 ? 'Próximo' : saving ? 'Salvando...' : 'Criar Campanha'}
            {!saving && <ChevronRight size={14} />}
          </button>
        </div>
      </div>
    </div>
  )
}
