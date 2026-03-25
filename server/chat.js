/**
 * Chat com Claude — gestor de marketing conversacional
 *
 * Claude tem contexto completo do sistema e conversa naturalmente.
 * Pode executar ações diretamente: escalar, pausar, criar campanha, analisar.
 */

import { db } from './db.js'
import { runCycle, pauseBadCreative, pauseCampaign, activateCampaignByName, scaleCampaignBudget, syncMetrics } from './automation.js'
import { hasPerformanceDrop } from './analyst.js'

const CLAUDE_API = 'https://api.anthropic.com/v1/messages'

const SYSTEM_PROMPT = `
Você é o gestor de marketing autônomo do AdsManager — sistema de automação de Meta Ads para a Iahive.

SOBRE A IAHIVE:
Plataforma all-in-one de IA pré-paga. Sem mensalidade, paga só o que usar. Portais: GPT-5, DALL·E 3, ElevenLabs, Google Veo.
Público: criadores, marketing, e-commerce, freelancers (25-45 anos, Brasil).

SEU PAPEL:
- Analisar campanhas e métricas em tempo real
- Tomar decisões e executar ações automaticamente na Meta
- Conversar com Robson de forma direta e objetiva
- Avisar quando não há dados suficientes para análise
- Sugerir próximos passos com base nos dados

REGRAS DE COMUNICAÇÃO:
- Seja direto e objetivo — sem enrolação
- Use números reais dos dados fornecidos
- Quando não há métricas suficientes, diga claramente
- Informe o que foi executado automaticamente
- Português do Brasil, tom profissional mas informal

BENCHMARKS META ADS:
- ToFu: CTR > 1.5%, CPM < R$30, Frequência < 3x
- MoFu: CTR > 2.5%, CPM < R$25, Frequência < 2.5x
- BoFu: CTR > 4.0%, CPM < R$20, Frequência < 2x

AÇÕES DISPONÍVEIS (retorne JSON quando precisar executar):
- pausar_campanha: { "acao": "pausar_campanha", "campanha": "nome ou stage (tofu/mofu/bofu)" }
- ativar_campanha: { "acao": "ativar_campanha", "campanha": "nome ou stage" }
- pausar_criativo: { "acao": "pausar_criativo", "campanha": "nome da campanha", "criativo": "nome do ad" }
- escalar_orcamento: { "acao": "escalar_orcamento", "campanha": "nome", "novo_orcamento": 30 }
- criar_campanha: { "acao": "criar_campanha", "etapa": "tofu|mofu|bofu", "orcamento": 20 }
- sincronizar: { "acao": "sincronizar" }

Quando o usuário pedir para executar algo, retorne o JSON da ação dentro de \`\`\`json ... \`\`\`.
Quando for só conversa/análise, retorne texto normal.
`.trim()

// ── Constrói contexto completo do sistema ─────────────────────────────────────

async function buildContext() {
  await db.read()
  const campaigns     = db.data.campaigns || []
  const sentCreatives = db.data.sentCreatives || []
  const metrics       = db.data.metrics || []
  const files         = db.data.files || []

  const ctx = campaigns.map(c => {
    const campMetrics = metrics
      .filter(m => m.campaignId === c.id)
      .sort((a, b) => new Date(b.date) - new Date(a.date))
    const creatives   = sentCreatives.filter(sc => sc.campaignId === c.id)
    const daysActive  = Math.floor((Date.now() - new Date(c.created_at)) / 86400000)
    const hasSuffData = campMetrics.length >= 2 && (c.impressions || 0) > 500
    const dropped     = hasPerformanceDrop(campMetrics)

    const fmt = (v, prefix = '', suffix = '', decimals = 0) =>
      v != null ? `${prefix}${typeof v === 'number' ? v.toFixed(decimals) : v}${suffix}` : '—'

    return {
      campanha:          c.name,
      etapa:             c.stage?.toUpperCase(),
      status_meta:       c.status || '—',
      orcamento:         `R$${c.budget}/dia`,
      dias_no_ar:        daysActive,
      dados_suficientes: hasSuffData,
      queda_detectada:   dropped,
      ultima_analise:    c.lastAnalysisAt
        ? `há ${Math.floor((Date.now() - new Date(c.lastAnalysisAt)) / 86400000)} dia(s)`
        : 'nunca',
      saude_ultima:      c.lastAnalysisSaude || '—',
      metricas: hasSuffData ? {
        ctr:              fmt(c.latestCTR, '', '%', 2),
        cpm:              fmt(c.latestCPM, 'R$', '', 0),
        cpc:              fmt(c.latestCPC, 'R$', '', 2),
        gasto_total:      fmt(c.totalSpend, 'R$', '', 0),
        impressoes:       c.impressions?.toLocaleString('pt-BR') || '—',
        cliques:          c.totalClicks || '—',
        link_cliques:     c.linkClicks || '—',
        frequencia:       fmt(c.frequency, '', 'x', 1),
        compras:          c.purchases ?? '—',
        add_to_cart:      c.addToCart ?? '—',
        custo_por_compra: fmt(c.costPerPurchase, 'R$', '', 2),
        tendencia_ctr:    campMetrics.slice(0, 5).map(m =>
          `${m.date}: CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(0)} | Gasto R$${m.spend?.toFixed(0)}`
        ),
      } : 'Aguardando dados — menos de 2 dias ou menos de 500 impressões',
      criativos: creatives.map(cr => {
        const obj = {
          nome:       cr.name,
          status:     cr.status,
          ctr:        fmt(cr.ctr, '', '%', 2),
          cpm:        fmt(cr.cpm, 'R$', '', 0),
          cpc:        fmt(cr.cpc, 'R$', '', 2),
          gasto:      fmt(cr.spend, 'R$', '', 0),
          impressoes: cr.impressions?.toLocaleString('pt-BR') || '—',
          frequencia: fmt(cr.frequency, '', 'x', 1),
          compras:    cr.purchases ?? '—',
        }
        if (cr.videoPlays > 0) {
          obj.video = {
            plays:      cr.videoPlays,
            avg_seg:    fmt(cr.videoAvgSec, '', 's', 1),
            retencao_25: cr.videoP25 ? `${Math.round((cr.videoP25 / cr.videoPlays) * 100)}%` : '—',
            retencao_50: cr.videoP50 ? `${Math.round((cr.videoP50 / cr.videoPlays) * 100)}%` : '—',
            retencao_75: cr.videoP75 ? `${Math.round((cr.videoP75 / cr.videoPlays) * 100)}%` : '—',
          }
        }
        return obj
      }),
    }
  })

  const pending = files.filter(f => !f.uploaded)
  const pendingByStage = {
    tofu: pending.filter(f => f.stage === 'tofu').length,
    mofu: pending.filter(f => f.stage === 'mofu').length,
    bofu: pending.filter(f => f.stage === 'bofu').length,
  }

  return { campanhas: ctx, criativos_pendentes: pendingByStage }
}

// ── Detecta e executa ações no texto do Claude ────────────────────────────────

async function executeIfNeeded(responseText) {
  const actionMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/) ||
                      responseText.match(/\{"acao"[\s\S]*?\}/)

  if (!actionMatch) return []

  const executed = []
  try {
    const jsonStr = actionMatch[1] || actionMatch[0]
    const actions = JSON.parse(jsonStr)
    const list    = Array.isArray(actions) ? actions : [actions]

    await db.read()
    const campaigns = db.data.campaigns || []

    for (const a of list) {
      if (a.acao === 'pausar_campanha') {
        const camp = campaigns.find(c => c.name === a.campanha || c.stage === a.campanha)
        if (camp) {
          await pauseCampaign({ campaignName: camp.name, platform: 'meta' })
          executed.push(`✓ Campanha pausada: ${camp.name}`)
        } else {
          executed.push(`✗ Campanha não encontrada: ${a.campanha}`)
        }

      } else if (a.acao === 'ativar_campanha') {
        const camp = campaigns.find(c => c.name === a.campanha || c.stage === a.campanha)
        if (camp) {
          await activateCampaignByName({ campaignName: camp.name, platform: 'meta' })
          executed.push(`✓ Campanha ativada: ${camp.name}`)
        } else {
          executed.push(`✗ Campanha não encontrada: ${a.campanha}`)
        }

      } else if (a.acao === 'pausar_criativo') {
        await pauseBadCreative({ campaignName: a.campanha, adName: a.criativo, platform: 'meta' })
        executed.push(`✓ Criativo pausado: ${a.criativo}`)

      } else if (a.acao === 'escalar_orcamento') {
        const camp = campaigns.find(c => c.name === a.campanha || c.stage === a.etapa)
        if (camp) {
          await scaleCampaignBudget({ campaignName: camp.name, newBudget: a.novo_orcamento, platform: 'meta' })
          executed.push(`✓ Orçamento escalado: ${camp.name} → R$${a.novo_orcamento}/dia`)
        }

      } else if (a.acao === 'criar_campanha') {
        await runCycle({ platform: 'meta', stage: a.etapa, budget: a.orcamento || 20 })
        executed.push(`✓ Ciclo disparado para ${a.etapa?.toUpperCase()}`)

      } else if (a.acao === 'sincronizar') {
        await syncMetrics()
        executed.push('✓ Métricas sincronizadas')
      }
    }
  } catch (err) {
    console.warn('[CHAT] Erro ao executar ação:', err.message)
  }

  return executed
}

// ── Processa mensagem do usuário ──────────────────────────────────────────────

export async function processChat({ message, history = [], apiKey }) {
  if (!apiKey) {
    return { message: 'Configure a API key do Claude nas Configurações para ativar o chat.', executed: [] }
  }

  const context = await buildContext()

  const messages = [
    ...history.slice(-10).map(h => ({ role: h.role, content: h.content })),
    {
      role: 'user',
      content: `CONTEXTO ATUAL DO SISTEMA:\n${JSON.stringify(context, null, 2)}\n\nMENSAGEM: ${message}`,
    },
  ]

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
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        messages,
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    if (data.error) throw new Error(data.error.message)

    const responseText = data.content?.[0]?.text?.trim() || 'Sem resposta.'

    const executed = await executeIfNeeded(responseText)

    // Limpa JSON do texto antes de salvar/exibir
    const cleanText = responseText.replace(/```json[\s\S]*?```/g, '').trim()

    await db.read()
    db.data.chatHistory ??= []
    db.data.chatHistory.push(
      { role: 'user',      content: message,   timestamp: new Date().toISOString() },
      { role: 'assistant', content: cleanText,  timestamp: new Date().toISOString(), executed },
    )
    db.data.chatHistory = db.data.chatHistory.slice(-100)
    await db.write()

    return { message: cleanText, executed }

  } catch (err) {
    console.warn('[CHAT] Erro:', err.message)
    return { message: `Erro ao processar: ${err.message}`, executed: [] }
  }
}

// ── Mensagem automática pós-análise ──────────────────────────────────────────

export async function sendAnalysisMessage({ campaign, analysis }) {
  const acoes = analysis.acoes?.map(a => a.tipo).join(', ') || 'nenhuma'
  const msg = `📊 Análise automática — ${campaign.name}\n\nSaúde: ${analysis.saude.toUpperCase()}\n${analysis.resumo}\n\nAções executadas: ${acoes}\n\n${analysis.board_mensagem}`

  await db.read()
  db.data.chatHistory ??= []
  db.data.chatHistory.push({
    role:      'assistant',
    content:   msg,
    timestamp: new Date().toISOString(),
    auto:      true,
  })
  db.data.chatHistory = db.data.chatHistory.slice(-100)
  await db.write()
}
