/**
 * Cron — ciclo automático inteligente
 *
 * Ciclo de análise com Claude:
 *  Dia 0-3  → campanha rodando, sem interferência
 *  Dia 3    → primeira análise: Claude avalia CTR, CPM, frequência, ROAS
 *  Dia 3-7  → executa decisões de Claude
 *  Dia 7    → análise completa
 *  Dia 7+   → a cada 7 dias se performance boa
 *             a cada 2 dias se detectar queda de performance
 */

import cron from 'node-cron'
import { db } from './db.js'
import { runCycle, pauseBadCreative, scaleCampaignBudget, syncMetrics, emit } from './automation.js'
import { runFatigueAnalysis } from './analytics.js'
import { runAdvisor } from './advisor.js'
import { analyzePerformance, hasPerformanceDrop } from './analyst.js'
import { sendAnalysisMessage } from './chat.js'

const PLATFORMS = ['meta']

let cronTask = null

// ── Iniciar o cron ─────────────────────────────────────────────────────────

export async function startCron() {
  await db.read()
  const { hour } = db.data.cron

  const expression = `0 ${hour} * * *`
  if (cronTask) cronTask.stop()

  cronTask = cron.schedule(expression, async () => {
    console.log('[CRON] Ciclo iniciado —', new Date().toLocaleString('pt-BR'))
    await runDailyCycle()
  })

  db.data.cron.enabled = true
  db.data.cron.nextRun = nextRunTime(hour)
  await db.write()

  console.log(`[CRON] Agendado — todo dia às ${hour}h`)
  return { ok: true, nextRun: db.data.cron.nextRun }
}

export async function stopCron() {
  if (cronTask) { cronTask.stop(); cronTask = null }
  await db.read()
  db.data.cron.enabled = false
  db.data.cron.nextRun = null
  await db.write()
  console.log('[CRON] Parado')
  return { ok: true }
}

export async function getCronStatus() {
  await db.read()
  return db.data.cron
}

export async function runNow() {
  return runDailyCycle()
}

// ── Ciclo diário ───────────────────────────────────────────────────────────

async function runDailyCycle() {
  await db.read()

  const log       = (msg) => { console.log('[CRON]', msg); emit({ action: 'Cron', details: msg, timestamp: new Date().toISOString() }) }
  const cycleEntry = { startedAt: new Date().toISOString(), actions: [] }
  const addAction  = (a) => { cycleEntry.actions.push(a); log(a) }

  addAction('Ciclo diário iniciado')

  // 1. Sync de métricas
  addAction('Sincronizando métricas da Meta API')
  await syncMetrics()
  await db.read()

  for (const platform of PLATFORMS) {
    addAction(`Analisando ${platform.toUpperCase()}`)

    // 2. Detecta novos criativos e cria campanhas
    await checkNewCreatives(platform, addAction)

    // 3. Ciclo de análise inteligente com Claude
    await runIntelligentAnalysis(platform, addAction)
  }

  // 4. Análise de fadiga
  addAction('Rodando análise de fadiga')
  const newAlerts = await runFatigueAnalysis()
  if (newAlerts.length > 0) addAction(`${newAlerts.length} alerta(s) de fadiga gerado(s)`)

  // 5. Salva log
  cycleEntry.finishedAt = new Date().toISOString()
  await db.read()
  db.data.cron.lastRun  = cycleEntry.startedAt
  db.data.cron.nextRun  = nextRunTime(db.data.cron.hour)
  db.data.cron.cycleLog = [cycleEntry, ...(db.data.cron.cycleLog || [])].slice(0, 30)
  await db.write()

  // 6. Atualiza board
  try { await runAdvisor() } catch {}

  addAction('Ciclo concluído')
  return cycleEntry
}

// ── Análise inteligente com Claude ────────────────────────────────────────

async function runIntelligentAnalysis(platform, addAction) {
  await db.read()
  const settings   = db.data.settings || {}
  const apiKey     = settings.claude?.apiKey || ''
  const campaigns  = db.data.campaigns.filter(c => c.platform === platform && c.metaCampaignId)

  for (const campaign of campaigns) {
    const daysActive       = daysSince(campaign.created_at)
    const lastAnalysisAt   = campaign.lastAnalysisAt
    const daysSinceLast    = lastAnalysisAt ? daysSince(lastAnalysisAt) : daysActive

    // Histórico de métricas desta campanha
    const metricsHistory = (db.data.metrics || [])
      .filter(m => m.campaignId === campaign.id)
      .sort((a, b) => new Date(b.date) - new Date(a.date))

    // Verifica queda de performance
    const dropped = hasPerformanceDrop(metricsHistory)

    // Define intervalo de análise
    let intervaloDias
    if (daysActive < 3) {
      continue // muito cedo para analisar
    } else if (!lastAnalysisAt) {
      intervaloDias = 3 // primeira análise no dia 3
    } else if (daysActive >= 7 && dropped) {
      intervaloDias = 2 // queda pós dia 7 → analisa a cada 2 dias
    } else if (daysActive >= 7) {
      intervaloDias = 7 // performance boa → analisa a cada 7 dias
    } else {
      intervaloDias = 3 // entre dia 3 e 7 → a cada 3 dias
    }

    if (daysSinceLast < intervaloDias) {
      addAction(`${campaign.name}: próxima análise em ${Math.ceil(intervaloDias - daysSinceLast)} dia(s)`)
      continue
    }

    addAction(`Analisando "${campaign.name}" (dia ${Math.floor(daysActive)}, intervalo ${intervaloDias}d)${dropped ? ' ⚠ queda detectada' : ''}`)

    // Criativos desta campanha
    const sentCreatives = (db.data.sentCreatives || []).filter(c => c.campaignId === campaign.id)

    // Chama Claude para análise
    const analysis = await analyzePerformance({ campaign, sentCreatives, metricsHistory, apiKey })

    if (!analysis) {
      addAction(`Análise de "${campaign.name}" falhou — sem API key ou erro`)
      continue
    }

    addAction(`Claude: ${analysis.saude.toUpperCase()} — ${analysis.resumo}`)

    // Executa as ações decididas pelo Claude
    for (const acao of (analysis.acoes || [])) {
      await executeAction({ acao, campaign, sentCreatives, platform, addAction, settings })
    }

    // Escreve no board o que o Claude decidiu
    if (analysis.board_mensagem) {
      await db.read()
      db.data.board ??= []
      const priority = analysis.saude === 'ruim' ? 'urgent' : analysis.saude === 'regular' ? 'normal' : 'info'
      db.data.board.unshift({
        id:        Date.now(),
        title:     `📊 Análise: ${campaign.name}`,
        description: analysis.board_mensagem,
        priority,
        type:      'insight',
        status:    'pending',
        createdAt: new Date().toISOString(),
        doneAt:    null,
      })
      db.data.board = db.data.board.slice(0, 50)
    }

    // Registra que a análise foi feita
    const campIdx = db.data.campaigns.findIndex(c => c.id === campaign.id)
    if (campIdx >= 0) {
      db.data.campaigns[campIdx].lastAnalysisAt     = new Date().toISOString()
      db.data.campaigns[campIdx].nextAnalysisDays   = analysis.proxima_analise_dias || intervaloDias
      db.data.campaigns[campIdx].lastAnalysisSaude  = analysis.saude
      db.data.campaigns[campIdx].analysis           = analysis.resumo
    }
    await db.write()

    // Posta análise no chat automaticamente
    try { await sendAnalysisMessage({ campaign, analysis, apiKey }) } catch {}
  }
}

// ── Executa decisão do Claude ─────────────────────────────────────────────

async function executeAction({ acao, campaign, sentCreatives, platform, addAction, settings }) {
  const tipo = acao.tipo

  if (tipo === 'escalar_orcamento') {
    const newBudget = acao.valor || Math.round((campaign.budget || 20) * 1.2)
    addAction(`Escalando orçamento: R$${campaign.budget} → R$${newBudget} | Motivo: ${acao.motivo}`)
    await scaleCampaignBudget({ campaignName: campaign.name, newBudget, platform })

  } else if (tipo === 'pausar_criativo') {
    const criativo = sentCreatives.find(c => c.name === acao.alvo || c.metaAdId === acao.alvo)
    if (criativo) {
      addAction(`Pausando criativo: "${criativo.name}" | Motivo: ${acao.motivo}`)
      await pauseBadCreative({ campaignName: campaign.name, adName: criativo.name, platform })
    }

  } else if (tipo === 'criar_criativo') {
    addAction(`Disparando próximo criativo em ${campaign.stage} | Motivo: ${acao.motivo}`)
    await runCycle({ platform, stage: campaign.stage, budget: campaign.budget || 20 })

  } else if (tipo === 'avancar_funil') {
    const proximaEtapa = { tofu: 'mofu', mofu: 'bofu' }[campaign.stage]
    if (proximaEtapa) {
      addAction(`Avançando para ${proximaEtapa.toUpperCase()} | Motivo: ${acao.motivo}`)
      await runCycle({ platform, stage: proximaEtapa, budget: campaign.budget || 20 })
    }

  } else if (tipo === 'manter') {
    addAction(`Mantendo "${campaign.name}" sem alterações | Motivo: ${acao.motivo}`)
  }
}

// ── Detecta novos criativos e cria campanhas ──────────────────────────────

async function checkNewCreatives(platform, addAction) {
  await db.read()
  const stages = ['tofu', 'mofu', 'bofu']

  for (const stage of stages) {
    if (!stageIsReady(platform, stage)) continue

    const files = db.data.files.filter(
      f => f.platform === platform && f.stage === stage && !f.usedInCampaign
    )
    if (files.length === 0) continue

    addAction(`${files.length} criativo(s) novo(s) em ${platform}/${stage}`)
    await runCycle({ platform, stage })

    await db.read()
    files.forEach(f => {
      const file = db.data.files.find(x => x.id === f.id)
      if (file) file.usedInCampaign = true
    })
    await db.write()
  }
}

// ── Regra: etapa só abre quando a anterior está madura ───────────────────

function stageIsReady(platform, stage) {
  if (stage === 'tofu') return true

  const campaigns = db.data.campaigns.filter(c => c.platform === platform && c.status === 'active')

  if (stage === 'mofu') {
    const tofu = campaigns.find(c => c.stage === 'tofu')
    return tofu ? daysSince(tofu.created_at) >= 5 : false
  }

  if (stage === 'bofu') {
    const mofu = campaigns.find(c => c.stage === 'mofu')
    return mofu ? daysSince(mofu.created_at) >= 4 : false
  }

  return false
}

// ── Utils ─────────────────────────────────────────────────────────────────

function daysSince(dateStr) {
  return (Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24)
}

function nextRunTime(hour) {
  const now  = new Date()
  const next = new Date()
  next.setHours(hour, 0, 0, 0)
  if (next <= now) next.setDate(next.getDate() + 1)
  return next.toISOString()
}
