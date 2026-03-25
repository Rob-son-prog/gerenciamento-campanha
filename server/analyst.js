/**
 * Analista de Performance — Claude como gestor de mídia
 *
 * Ciclo de análise:
 *  Dia 3  → primeira análise
 *  Dia 7  → análise completa
 *  Dia 7+ → a cada 7 dias se bem, a cada 2 dias se queda de performance
 *
 * Claude lê todos os dados e decide: escalar / manter / pausar / trocar criativo / avançar funil
 */

const CLAUDE_API = 'https://api.anthropic.com/v1/messages'

const BENCHMARKS = {
  tofu: { ctr: 1.5, cpm: 30, freq: 3.0 },
  mofu: { ctr: 2.5, cpm: 25, freq: 2.5 },
  bofu: { ctr: 4.0, cpm: 20, freq: 2.0 },
}

// ── Verifica se houve queda de performance ────────────────────────────────────
// Compara últimos 2 dias com os 2 anteriores

export function hasPerformanceDrop(metricsHistory) {
  if (metricsHistory.length < 4) return false
  const sorted  = [...metricsHistory].sort((a, b) => new Date(b.date) - new Date(a.date))
  const recent  = sorted.slice(0, 2)
  const before  = sorted.slice(2, 4)
  const avgRecent = recent.reduce((s, m) => s + (m.ctr || 0), 0) / recent.length
  const avgBefore = before.reduce((s, m) => s + (m.ctr || 0), 0) / before.length
  return avgBefore > 0 && avgRecent < avgBefore * 0.8 // queda > 20%
}

// ── Análise principal via Claude ──────────────────────────────────────────────

export async function analyzePerformance({ campaign, sentCreatives, metricsHistory, apiKey }) {
  if (!apiKey) return null

  const bench    = BENCHMARKS[campaign.stage] || BENCHMARKS.tofu
  const daysActive = Math.floor((Date.now() - new Date(campaign.created_at)) / 86400000)
  const lastAnalysis = campaign.lastAnalysisAt
    ? Math.floor((Date.now() - new Date(campaign.lastAnalysisAt)) / 86400000)
    : daysActive

  // Monta contexto dos criativos
  const creativesData = sentCreatives.map(c => ({
    nome:       c.name,
    status:     c.status,
    ctr:        c.ctr?.toFixed(2) + '%',
    cpm:        c.cpm ? 'R$' + c.cpm.toFixed(2) : '—',
    gasto:      c.spend ? 'R$' + c.spend.toFixed(2) : '—',
    impressoes: c.impressions?.toLocaleString('pt-BR') || '—',
    cliques:    c.clicks || '—',
    frequencia: c.frequency?.toFixed(1) || '—',
    videoRetencao: c.videoPlays > 0 ? `25%:${Math.round((c.videoP25/c.videoPlays)*100)}% | 50%:${Math.round((c.videoP50/c.videoPlays)*100)}% | 75%:${Math.round((c.videoP75/c.videoPlays)*100)}%` : null,
  }))

  // Tendência histórica
  const sorted  = [...metricsHistory].sort((a, b) => new Date(b.date) - new Date(a.date))
  const trend   = sorted.slice(0, 5).map(m => `${m.date}: CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(0)} | Gasto R$${m.spend?.toFixed(0)}`).join('\n')

  const prompt = `
Você é um gestor de tráfego pago sênior analisando uma campanha de Meta Ads para a Iahive (plataforma de IA pré-paga).

━━━ CAMPANHA ━━━
Nome: ${campaign.name}
Etapa: ${campaign.stage.toUpperCase()}
Orçamento: R$${campaign.budget}/dia
Dias no ar: ${daysActive} dias
Última análise: há ${lastAnalysis} dias

━━━ BENCHMARKS DA ETAPA (${campaign.stage.toUpperCase()}) ━━━
CTR mínimo aceitável: ${bench.ctr}%
CPM máximo aceitável: R$${bench.cpm}
Frequência máxima (fadiga): ${bench.freq}x

━━━ MÉTRICAS GERAIS ━━━
CTR: ${campaign.latestCTR?.toFixed(2) || '—'}%
CPM: R$${campaign.latestCPM?.toFixed(0) || '—'}
Gasto total: R$${campaign.totalSpend?.toFixed(0) || '—'}
Impressões: ${campaign.impressions?.toLocaleString('pt-BR') || '—'}

━━━ CRIATIVOS (${sentCreatives.length} no total) ━━━
${JSON.stringify(creativesData, null, 2)}

━━━ TENDÊNCIA HISTÓRICA (últimos 5 dias) ━━━
${trend || 'Dados insuficientes'}

━━━ SUA ANÁLISE ━━━
Analise todos os dados acima e tome decisões concretas.

Retorne SOMENTE JSON válido neste formato:
{
  "resumo": "análise em 2-3 frases diretas do que está acontecendo",
  "saude": "boa | regular | ruim",
  "acoes": [
    {
      "tipo": "escalar_orcamento | pausar_criativo | manter | avancar_funil | criar_criativo",
      "alvo": "nome do criativo ou campanha",
      "valor": 24,
      "motivo": "explicação em 1 frase"
    }
  ],
  "proxima_analise_dias": 7,
  "board_mensagem": "mensagem curta para o gestor humano (Robson) sobre o que foi feito e o que fazer"
}

Regras de decisão:
- CTR acima do benchmark + sem fadiga → escalar orçamento +20%
- CTR abaixo do benchmark por 3+ dias → pausar criativo ruim
- Frequência > limite → alertar fadiga, sugerir novo criativo
- ROAS/compras positivos → escalar mais agressivo (+30%)
- Queda de CTR > 20% → análise urgente em 2 dias
- ToFu com 7+ dias e CTR bom → sugerir criar MoFu
- Pode recomendar múltiplas ações ao mesmo tempo
`.trim()

  try {
    const res = await fetch(CLAUDE_API, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    if (data.error) throw new Error(data.error.message)

    const text  = data.content?.[0]?.text?.trim()
    const match = text?.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('JSON não encontrado')

    const analysis = JSON.parse(match[0])
    console.log(`[ANALYST] ${campaign.name} → ${analysis.saude} | ${analysis.acoes?.length} ação(ões)`)
    return analysis

  } catch (err) {
    console.warn('[ANALYST] Erro:', err.message)
    return null
  }
}
