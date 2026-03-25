/**
 * Motor de análise de fadiga de criativos
 *
 * Thresholds por etapa do funil:
 *
 *  ToFu  — público frio, expectativa menor
 *    CTR mínimo:    1.0%
 *    Frequência:    > 2.5 → cansado
 *    CPM spike:     > 30% de aumento → alcance esgotando
 *
 *  MoFu  — público morno, já engajou
 *    CTR mínimo:    2.0%
 *    Frequência:    > 3.0
 *    CPM spike:     > 25%
 *
 *  BoFu  — público quente, pronto para comprar
 *    CTR mínimo:    3.0%
 *    Frequência:    > 4.0
 *    CPM spike:     > 20%
 *
 * Um criativo é considerado FATIGADO quando:
 *  - CTR caiu abaixo do mínimo por 2+ dias consecutivos, OU
 *  - Frequência acima do limite, OU
 *  - CPM subiu mais de X% em relação à média dos primeiros 3 dias
 */

import { db } from './db.js'

const THRESHOLDS = {
  tofu: { minCTR: 1.0, maxFrequency: 2.5, maxCPMSpike: 30 },
  mofu: { minCTR: 2.0, maxFrequency: 3.0, maxCPMSpike: 25 },
  bofu: { minCTR: 3.0, maxFrequency: 4.0, maxCPMSpike: 20 },
}

// ── Analisar todos os criativos ────────────────────────────────────────────

export async function runFatigueAnalysis() {
  await db.read()

  const newAlerts  = []
  const campaigns  = db.data.campaigns || []
  const metrics    = db.data.metrics || []

  for (const campaign of campaigns) {
    const campMetrics = metrics
      .filter(m => m.campaignId === campaign.id)
      .sort((a, b) => new Date(a.date) - new Date(b.date))

    if (campMetrics.length === 0) continue

    const threshold = THRESHOLDS[campaign.stage]
    if (!threshold) continue

    const reasons = detectFatigue(campMetrics, threshold)

    if (reasons.length > 0) {
      const alreadyAlerted = db.data.alerts.find(
        a => a.campaignId === campaign.id && !a.resolved
      )
      if (!alreadyAlerted) {
        const alert = {
          id:            Date.now() + Math.random(),
          campaignId:    campaign.id,
          campaignName:  campaign.name,
          platform:      campaign.platform,
          stage:         campaign.stage,
          type:          'fatigue',
          reasons,
          resolved:      false,
          createdAt:     new Date().toISOString(),
          latestMetrics: campMetrics[campMetrics.length - 1],
        }
        newAlerts.push(alert)
        db.data.alerts.push(alert)
      }
    }
  }

  await db.write()
  return newAlerts
}

// ── Lógica de detecção ─────────────────────────────────────────────────────

function detectFatigue(metrics, threshold) {
  const reasons = []
  const latest  = metrics[metrics.length - 1]

  // 1. CTR baixo por 2+ dias consecutivos
  if (metrics.length >= 2) {
    const lastTwo = metrics.slice(-2)
    const bothLow = lastTwo.every(m => m.ctr < threshold.minCTR)
    if (bothLow) {
      reasons.push(`CTR ${latest.ctr.toFixed(2)}% abaixo do mínimo (${threshold.minCTR}%) por 2+ dias`)
    }
  } else if (latest.ctr < threshold.minCTR * 0.5) {
    // CTR muito abaixo (menos da metade do mínimo) no primeiro dia já alerta
    reasons.push(`CTR ${latest.ctr.toFixed(2)}% — muito abaixo do esperado`)
  }

  // 2. Frequência alta — mesmas pessoas vendo muito
  if (latest.frequency && latest.frequency > threshold.maxFrequency) {
    reasons.push(`Frequência ${latest.frequency.toFixed(1)} — público saturado (limite ${threshold.maxFrequency})`)
  }

  // 3. CPM subindo — Meta forçando impressões, alcance esgotando
  if (metrics.length >= 4) {
    const baseCPM    = avg(metrics.slice(0, 3).map(m => m.cpm))
    const currentCPM = latest.cpm
    const spike      = ((currentCPM - baseCPM) / baseCPM) * 100
    if (spike > threshold.maxCPMSpike) {
      reasons.push(`CPM subiu ${spike.toFixed(0)}% em relação ao início (base R$${baseCPM.toFixed(2)} → R$${currentCPM.toFixed(2)})`)
    }
  }

  return reasons
}

function avg(arr) {
  return arr.reduce((s, v) => s + v, 0) / arr.length
}

// ── Saúde geral do criativo ────────────────────────────────────────────────

export function getCreativeHealth(fileId) {
  const metrics   = (db.data.metrics || []).filter(m => m.fileId === fileId)
  const file      = (db.data.files   || []).find(f => f.id === fileId)
  if (!file || metrics.length === 0) return 'sem dados'

  const threshold = THRESHOLDS[file.stage]
  const reasons   = detectFatigue(
    metrics.sort((a, b) => new Date(a.date) - new Date(b.date)),
    threshold
  )

  if (reasons.length === 0) return 'saudável'
  return 'fatigado'
}
