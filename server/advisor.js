/**
 * Advisor — Gestor de Marketing Digital
 *
 * Analisa o estado atual das campanhas e escreve NO BOARD
 * apenas o próximo passo relevante.
 */

import { db } from './db.js'

const API = 'http://localhost:3001'

// ── Ponto de entrada ─────────────────────────────────────────────────────────

export async function runAdvisor() {
  await db.read()

  const campaigns   = db.data.campaigns  || []
  const metrics     = db.data.metrics    || []
  const creatives   = db.data.sentCreatives || []
  const board       = db.data.board      || []

  const meta = {
    tofu: campaigns.find(c => c.platform === 'meta' && c.stage === 'tofu' && c.status === 'active'),
    mofu: campaigns.find(c => c.platform === 'meta' && c.stage === 'mofu' && c.status === 'active'),
    bofu: campaigns.find(c => c.platform === 'meta' && c.stage === 'bofu' && c.status === 'active'),
  }

  const advice = buildNextStep({ meta, metrics, creatives, board })
  if (!advice) return null

  // Evita duplicar: se já existe card com mesmo título pendente, não cria outro
  const alreadyExists = board.find(
    b => b.title === advice.title && b.status === 'pending'
  )
  if (alreadyExists) return null

  const res = await fetch(`${API}/api/board`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(advice),
  })
  const item = await res.json()
  console.log('[ADVISOR] Board atualizado:', advice.title)
  return item
}

// ── Lógica de próximo passo ──────────────────────────────────────────────────

function buildNextStep({ meta, metrics, creatives, board }) {
  const tofuDays = meta.tofu ? daysSince(meta.tofu.created_at) : 0
  const mofuDays = meta.mofu ? daysSince(meta.mofu.created_at) : 0

  // ── Sem nenhuma campanha ativa ──────────────────────────────────────────────
  if (!meta.tofu) {
    return {
      title: 'Passo 1 — Criar criativo ToFu',
      description: `Nenhuma campanha ativa. Crie um vídeo ToFu (público frio, desperte curiosidade — não venda ainda) e faça upload no portal.

Formato: vídeo 9:16, 15-30s, hook nos primeiros 3 segundos.`,
      priority: 'urgent',
      type: 'task',
    }
  }

  // ── ToFu ativo, menos de 5 dias ────────────────────────────────────────────
  if (meta.tofu && !meta.mofu && tofuDays < 5) {
    const daysLeft = Math.ceil(5 - tofuDays)
    const m = latestMetrics(meta.tofu.id, metrics)
    const perf = m ? `CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(2)} | Gasto R$${m.spend?.toFixed(2)}` : 'Aguardando primeiros dados (até 24h).'

    return {
      title: `Passo 2 — ToFu rodando (${Math.floor(tofuDays)}d) — MoFu em ${daysLeft} dia(s)`,
      description: `ToFu ativo. Acompanhe a performance e prepare o criativo MoFu enquanto espera.

Performance: ${perf}

MoFu: vídeo 30-60s mostrando o produto em ação. Pode ser gravação de tela com os portais funcionando.`,
      priority: 'normal',
      type: 'insight',
    }
  }

  // ── ToFu ativo ≥ 5 dias, MoFu ainda não existe ─────────────────────────────
  if (meta.tofu && !meta.mofu && tofuDays >= 5) {
    const m = latestMetrics(meta.tofu.id, metrics)
    const perf = m ? `CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(2)} | Gasto R$${m.spend?.toFixed(2)}` : 'Sem dados recentes.'

    return {
      title: 'Passo 3 — Criar criativo MoFu',
      description: `ToFu com ${Math.floor(tofuDays)} dias. Audiência morna formada — hora do MoFu.

ToFu: ${perf}

Faça upload do criativo MoFu no portal (demo dos portais, comparação de preço ou depoimento) e dispare a automação.`,
      priority: 'urgent',
      type: 'task',
    }
  }

  // ── MoFu ativo, menos de 4 dias ────────────────────────────────────────────
  if (meta.mofu && !meta.bofu && mofuDays < 4) {
    const daysLeft = Math.ceil(4 - mofuDays)
    const mm = latestMetrics(meta.mofu.id, metrics)
    const tm = latestMetrics(meta.tofu?.id, metrics)
    const mofuPerf = mm ? `CTR ${mm.ctr?.toFixed(2)}% | CPM R$${mm.cpm?.toFixed(2)}` : 'Aguardando dados (24-48h).'
    const tofuPerf = tm ? `CTR ${tm.ctr?.toFixed(2)}% | CPM R$${tm.cpm?.toFixed(2)}` : 'Sem dados.'

    return {
      title: `Passo 4 — MoFu rodando (${Math.floor(mofuDays)}d) — BoFu em ${daysLeft} dia(s)`,
      description: `Funil com 2 etapas ativas. Prepare o BoFu enquanto espera.

ToFu: ${tofuPerf}
MoFu: ${mofuPerf}

BoFu: vídeo 15-30s, CTA direto — "Crie sua conta grátis em iahive.com.br".`,
      priority: 'normal',
      type: 'insight',
    }
  }

  // ── MoFu ativo ≥ 4 dias, BoFu ainda não existe ─────────────────────────────
  if (meta.mofu && !meta.bofu && mofuDays >= 4) {
    const m = latestMetrics(meta.mofu.id, metrics)
    const perf = m ? `CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(2)} | Gasto R$${m.spend?.toFixed(2)}` : 'Sem dados recentes.'

    return {
      title: 'Passo 5 — Criar criativo BoFu',
      description: `MoFu com ${Math.floor(mofuDays)} dias. Audiência de fundo de funil pronta.

MoFu: ${perf}

Faça upload do criativo BoFu no portal (preço direto, facilidade, urgência) e dispare a automação.`,
      priority: 'urgent',
      type: 'task',
    }
  }

  // ── Funil completo (ToFu + MoFu + BoFu ativos) ─────────────────────────────
  if (meta.tofu && meta.mofu && meta.bofu) {
    const stages = [
      { label: 'ToFu', id: meta.tofu.id },
      { label: 'MoFu', id: meta.mofu.id },
      { label: 'BoFu', id: meta.bofu.id },
    ]
    const lines = stages.map(({ label, id }) => {
      const m = latestMetrics(id, metrics)
      return m
        ? `${label}: CTR ${m.ctr?.toFixed(2)}% | CPM R$${m.cpm?.toFixed(2)} | Gasto R$${m.spend?.toFixed(2)}`
        : `${label}: aguardando dados`
    }).join('\n')

    const underperforming = (db.data.sentCreatives || []).filter(c => c.status === 'underperforming')
    const underLine = underperforming.length > 0
      ? `\nFracos: ${underperforming.map(c => c.name).join(', ')} — considere substituir.`
      : '\nTodos os criativos dentro do esperado.'

    return {
      title: 'Funil completo — acompanhar performance',
      description: `As 3 etapas estão ativas.\n\n${lines}${underLine}`,
      priority: 'normal',
      type: 'insight',
    }
  }

  return null
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function daysSince(dateStr) {
  return (Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24)
}

function latestMetrics(campaignId, metrics) {
  if (!campaignId) return null
  return metrics
    .filter(m => m.campaignId === campaignId)
    .sort((a, b) => new Date(b.date) - new Date(a.date))[0] || null
}
