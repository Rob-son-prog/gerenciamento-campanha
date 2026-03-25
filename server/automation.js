/**
 * Motor de automação — cérebro do sistema
 *
 * Claude opera via Meta Marketing API oficial (zero Playwright).
 * Fluxo: lê criativos do banco → chama api/meta.js → salva resultado no banco.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { db, thumbnailsDir } from './db.js'
import { runAdvisor } from './advisor.js'
import { generateCopy } from './copy.js'
import {
  runFullFlow as metaRunFlow,
  pauseAd as metaPauseAd,
  pauseCampaign as metaPauseCampaign,
  activateCampaign as metaActivateCampaign,
  scaleBudget as metaScaleBudget,
  getCampaignMetrics,
  getAdMetrics,
  CAMPAIGN_NAME as META_CAMPAIGN_NAME,
} from './api/meta.js'
import {
  runFullFlow as googleRunFlow,
  pauseCampaign as googlePauseCampaign,
  activateCampaign as googleActivateCampaign,
  scaleBudget as googleScaleBudget,
  getCampaignMetrics as googleGetCampaignMetrics,
  CAMPAIGN_NAME as GOOGLE_CAMPAIGN_NAME,
} from './api/google.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Status global da automação
let automationStatus = {
  running:   false,
  step:      null,
  startedAt: null,
  lastLog:   null,
}

export function getStatus() {
  return { ...automationStatus }
}

// Log persistente
async function addLog(action, details, result = 'success') {
  await db.read()
  db.data.automationLog ??= []
  const entry = { id: Date.now(), timestamp: new Date().toISOString(), action, details, result }
  db.data.automationLog.unshift(entry)
  db.data.automationLog = db.data.automationLog.slice(0, 200)
  await db.write()
  automationStatus.lastLog = entry
  console.log(`[AUTO] ${action}: ${details}`)
  return entry
}

// SSE emitter
const listeners = new Set()
export function addProgressListener(fn) { listeners.add(fn) }
export function removeProgressListener(fn) { listeners.delete(fn) }
export function emit(data) { listeners.forEach(fn => fn(data)) }

// ── Ciclo principal ──────────────────────────────────────────────────────────

export async function runCycle({ platform = 'meta', stage = 'tofu', budget = 20, onProgress } = {}) {
  if (automationStatus.running) return { error: 'Automação já em execução' }

  automationStatus = { running: true, step: 'iniciando', startedAt: new Date().toISOString(), lastLog: null }

  const progress = (action, details, result = 'success') => {
    const entry = { timestamp: new Date().toISOString(), action, details, result }
    emit(entry)
    onProgress?.(entry)
    automationStatus.step = action
    automationStatus.lastLog = entry
    return addLog(action, details, result)
  }

  try {
    await progress('Iniciando', `Ciclo ${platform.toUpperCase()} — ${stage.toUpperCase()}`)

    // 1. Busca próximo criativo ainda não enviado (1 por ciclo — regra anti-spam Meta)
    await db.read()
    const allCreatives = db.data.files.filter(
      f => f.platform === platform && f.stage === stage
    )
    const pending = allCreatives.filter(f => !f.uploaded)

    if (allCreatives.length === 0) {
      await progress('Aviso', `Nenhum criativo em ${platform}/${stage}`, 'warning')
      automationStatus.running = false
      return { success: false, reason: 'no_creatives' }
    }

    if (pending.length === 0) {
      await progress('Aviso', `Todos os ${allCreatives.length} criativo(s) já foram enviados`, 'warning')
      automationStatus.running = false
      return { success: false, reason: 'all_uploaded' }
    }

    // Pega apenas o próximo da fila
    const nextCreative = pending[0]
    await progress('Criativo', `Enviando 1 de ${pending.length} pendente(s): ${nextCreative.name}`)

    // 2. Lê credenciais
    const settings = db.data.settings || {}

    if (platform === 'meta') {
      const { accessToken, adAccountId, pageId, pixelId, destinationUrl, instagramActorId } = settings.meta || {}

      if (!accessToken || !adAccountId) {
        await progress('Erro', 'Token ou Ad Account ID não configurado — acesse Configurações', 'error')
        automationStatus.running = false
        return { success: false, reason: 'missing_credentials' }
      }

      await progress('Credenciais', `Conta ${adAccountId} — verificando acesso`)

      // 3. Campanha existente no banco?
      const existing = db.data.campaigns.find(
        c => c.platform === 'meta' && c.stage === stage && c.metaCampaignId
      )
      if (existing) {
        await progress('Existente', `Campanha "${existing.name}" encontrada — adicionando criativos`)
      }

      // 4. Monta criativo único para este ciclo
      const uploadsDir = path.join(__dirname, 'uploads')
      const creatives = [{
        id:        nextCreative.id,
        name:      nextCreative.name,
        localPath: path.join(uploadsDir, nextCreative.path),
        type:      nextCreative.type,
      }]

      // 5. Copy — usa a manual se preenchida, senão Claude gera automaticamente
      let primaryText = nextCreative.primaryText || ''
      let headline    = nextCreative.headline    || ''
      let description = nextCreative.description || ''

      if (!primaryText) {
        await progress('Copy', `Gerando copy com IA para "${nextCreative.name}" (${stage.toUpperCase()})`)
        const apiKey      = settings.claude?.apiKey || ''
        const topPerformers = (db.data.sentCreatives || [])
          .filter(c => c.platform === 'meta' && c.stage === stage && c.ctr > 0)
          .sort((a, b) => (b.ctr || 0) - (a.ctr || 0))
          .slice(0, 3)
        const copy = await generateCopy({
          creativeName: nextCreative.name,
          stage,
          apiKey,
          topPerformers,
          localPath: path.join(__dirname, 'uploads', nextCreative.path),
          fileType:  nextCreative.type,
        })
        primaryText = copy.primaryText
        headline    = copy.headline
        description = copy.description
        await progress('Copy OK', `"${headline}"`)
      }

      creatives[0].message     = primaryText
      creatives[0].headline    = headline
      creatives[0].description = description

      // 6. Executa fluxo completo via API
      const result = await metaRunFlow({
        stage,
        budget,
        creatives,
        adAccountId,
        token: accessToken,
        pageId,
        pixelId,
        destinationUrl,
        existingCampaign: existing || null,
        instagramActorIdOverride: instagramActorId || null,
        activate: true,
        onProgress: (entry) => {
          emit(entry)
          onProgress?.(entry)
          automationStatus.step = entry.action
        },
      })

      if (result.success) {
        await progress('Campanha OK', result.campaignName)

        // 6. Move criativo do portal → sentCreatives (mantém histórico, deleta arquivo físico)
        db.data.sentCreatives ??= []
        const fileIdx = db.data.files.findIndex(f => f.id === nextCreative.id)
        if (fileIdx >= 0) {
          const row = db.data.files[fileIdx]
          const sent = result.creatives?.[0]
            // Salva thumbnail antes de deletar o arquivo original
          const filePath  = path.join(__dirname, 'uploads', row.path)
          let   thumbPath = null
          if (row.type === 'image') {
            try {
              if (fs.existsSync(filePath)) {
                const thumbFile = path.join(thumbnailsDir, row.path)
                fs.copyFileSync(filePath, thumbFile)
                thumbPath = row.path
              }
            } catch {}
          }

          db.data.sentCreatives.push({
            id:         row.id,
            name:       row.name,
            type:       row.type,
            platform:   'meta',
            stage,
            campaignId: existing?.id || null,
            metaAdId:   sent?.adId || null,
            sentAt:     new Date().toISOString(),
            status:     'active',
            ctr:        null,
            cpm:        null,
            spend:      null,
            impressions: null,
            description: row.description || null,
            thumbPath,
            thumbUrl: result.creatives?.[0]?.thumbUrl || null,
          })
          try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch {}
          db.data.files.splice(fileIdx, 1)
        }

        // 7. Salva campanha no banco com IDs da Meta
        let campaignId
        if (!existing) {
          campaignId = Date.now()
          db.data.campaigns.push({
            id:              campaignId,
            name:            result.campaignName,
            platform:        'meta',
            stage,
            objective:       'OUTCOME_SALES',
            budget,
            status:          'paused',
            metaCampaignId:  result.campaignId,
            metaAdSetId:     result.adSetId,
            creativesCount:  result.creatives.length,
            created_at:      new Date().toISOString(),
          })
          // Atualiza campaignId no sentCreative recem adicionado
          const sc = db.data.sentCreatives[db.data.sentCreatives.length - 1]
          if (sc) sc.campaignId = campaignId
        } else {
          campaignId = existing.id
          const idx = db.data.campaigns.findIndex(c => c.id === existing.id)
          if (idx >= 0) {
            db.data.campaigns[idx].creativesCount =
              (db.data.campaigns[idx].creativesCount || 0) + result.creatives.length
            // Atualiza adSetId caso um novo tenha sido criado (o antigo estava arquivado)
            if (result.adSetId && result.adSetId !== existing.metaAdSetId) {
              db.data.campaigns[idx].metaAdSetId = result.adSetId
            }
          }
          const sc = db.data.sentCreatives[db.data.sentCreatives.length - 1]
          if (sc) sc.campaignId = campaignId
        }
        await db.write()

        // Gestor de marketing — próximo passo relevante no board
        try {
          await runAdvisor()
        } catch {}
      } else {
        await progress('Erro', result.error || 'Falha no fluxo', 'error')
      }

      automationStatus.running = false
      automationStatus.step    = result.success ? 'concluído' : 'erro'
      return result

    } else {
      // ── Google Ads API ──────────────────────────────────────────────────────
      const { clientId, clientSecret, developerToken, customerId, refreshToken, destinationUrl } = settings.google || {}

      if (!clientId || !clientSecret || !developerToken || !customerId || !refreshToken) {
        await progress('Erro', 'Credenciais Google incompletas — acesse Configurações → Google Ads', 'error')
        automationStatus.running = false
        return { success: false, reason: 'missing_credentials' }
      }

      await progress('Credenciais', `Conta ${customerId} — Google Ads API`)

      // Campanha existente no banco?
      const existingGoogle = db.data.campaigns.find(
        c => c.platform === 'google' && c.stage === stage && c.googleCampaignId
      )
      if (existingGoogle) {
        await progress('Existente', `Campanha "${existingGoogle.name}" encontrada — adicionando criativos`)
      }

      // Monta criativo
      const uploadsDir = path.join(__dirname, 'uploads')
      const creatives = [{
        id:        nextCreative.id,
        name:      nextCreative.name,
        localPath: path.join(uploadsDir, nextCreative.path),
        type:      nextCreative.type,
      }]

      // Copy — usa a manual se preenchida, senão Claude gera
      let primaryText = nextCreative.primaryText || ''
      let headline    = nextCreative.headline    || ''
      let description = nextCreative.description || ''

      if (!primaryText) {
        await progress('Copy', `Gerando copy com IA para "${nextCreative.name}" (${stage.toUpperCase()})`)
        const apiKey = settings.claude?.apiKey || ''
        const topPerformers = (db.data.sentCreatives || [])
          .filter(c => c.platform === 'google' && c.stage === stage && c.ctr > 0)
          .sort((a, b) => (b.ctr || 0) - (a.ctr || 0))
          .slice(0, 3)
        const copy = await generateCopy({
          creativeName: nextCreative.name,
          stage,
          apiKey,
          topPerformers,
          localPath:    path.join(__dirname, 'uploads', nextCreative.path),
          fileType:     nextCreative.type,
        })
        primaryText = copy.primaryText
        headline    = copy.headline
        description = copy.description
        await progress('Copy OK', `"${headline}"`)
      }

      creatives[0].message     = primaryText
      creatives[0].headline    = headline
      creatives[0].description = description

      // Executa fluxo completo via API
      const result = await googleRunFlow({
        stage,
        budget,
        creatives,
        customerId,
        clientId,
        clientSecret,
        developerToken,
        refreshToken,
        destinationUrl,
        existingCampaign: existingGoogle || null,
        activate: true,
        onProgress: (entry) => {
          emit(entry)
          onProgress?.(entry)
          automationStatus.step = entry.action
        },
      })

      if (result.success) {
        await progress('Campanha OK', result.campaignName)

        // Move criativo do portal → sentCreatives
        db.data.sentCreatives ??= []
        const fileIdx = db.data.files.findIndex(f => f.id === nextCreative.id)
        if (fileIdx >= 0) {
          const row = db.data.files[fileIdx]
          db.data.sentCreatives.push({
            id:         row.id,
            name:       row.name,
            type:       row.type,
            platform:   'google',
            stage,
            campaignId: existingGoogle?.id || null,
            googleAssetId: result.creatives?.[0]?.assetId || null,
            sentAt:     new Date().toISOString(),
            status:     'active',
            ctr:        null,
            cpm:        null,
            spend:      null,
            impressions: null,
            description: row.description || null,
          })
          const filePath = path.join(__dirname, 'uploads', row.path)
          try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch {}
          db.data.files.splice(fileIdx, 1)
        }

        // Salva campanha no banco com IDs do Google
        let campaignId
        if (!existingGoogle) {
          campaignId = Date.now()
          db.data.campaigns.push({
            id:                 campaignId,
            name:               result.campaignName,
            platform:           'google',
            stage,
            objective:          'PERFORMANCE_MAX',
            budget,
            status:             'active',
            googleCampaignId:   result.campaignId,
            googleBudgetId:     result.budgetId,
            googleAssetGroupId: result.assetGroupId,
            creativesCount:     result.creatives.length,
            created_at:         new Date().toISOString(),
          })
          const sc = db.data.sentCreatives[db.data.sentCreatives.length - 1]
          if (sc) sc.campaignId = campaignId
        } else {
          campaignId = existingGoogle.id
          const idx = db.data.campaigns.findIndex(c => c.id === existingGoogle.id)
          if (idx >= 0) {
            db.data.campaigns[idx].creativesCount =
              (db.data.campaigns[idx].creativesCount || 0) + result.creatives.length
          }
          const sc = db.data.sentCreatives[db.data.sentCreatives.length - 1]
          if (sc) sc.campaignId = campaignId
        }
        await db.write()

        try { await runAdvisor() } catch {}
      } else {
        await progress('Erro', result.error || 'Falha no fluxo Google', 'error')
      }

      automationStatus.running = false
      automationStatus.step    = result.success ? 'concluído' : 'erro'
      return result
    }

  } catch (err) {
    await addLog('Erro crítico', err.message, 'error')
    emit({ action: 'Erro crítico', details: err.message, result: 'error' })
    automationStatus.running = false
    automationStatus.step    = 'erro'
    return { success: false, error: err.message }
  }
}

// ── Pausar criativo por nome ─────────────────────────────────────────────────

export async function pauseBadCreative({ campaignName, adName, platform = 'meta' }) {
  await addLog('Pausando criativo', `${campaignName} → ${adName || 'underperforming'}`)
  await db.read()

  if (platform === 'meta') {
    const settings = db.data.settings?.meta || {}
    const campaign = db.data.campaigns.find(c => c.name === campaignName && c.platform === 'meta')

    if (!campaign?.metaCampaignId) {
      await addLog('Erro ao pausar', `Campaign ID não encontrado para "${campaignName}"`, 'error')
      return { success: false, error: 'Campaign ID não encontrado no banco' }
    }

    const allAds = (db.data.sentCreatives || []).filter(sc => sc.campaignId === campaign.id && sc.metaAdId)

    // Se veio nome específico — pausa só ele
    let targets = adName
      ? allAds.filter(sc => sc.name === adName || sc.name?.includes(adName) || sc.metaAdId === adName)
      : allAds.filter(sc => sc.status === 'underperforming')

    if (targets.length === 0) {
      await addLog('Aviso', `Nenhum criativo encontrado para pausar em "${campaignName}"`, 'warning')
      return { success: true, paused: 0 }
    }

    let paused = 0
    for (const sc of targets) {
      try {
        await metaPauseAd({ token: settings.accessToken, adId: sc.metaAdId })
        sc.status = 'disqualified'
        paused++
        await addLog('Criativo pausado', sc.name)
      } catch (err) {
        await addLog('Erro ao pausar', `${sc.name}: ${err.message}`, 'error')
      }
    }

    await db.write()
    return { success: true, paused }
  }

  // Google — pausa a campanha inteira (PMax não tem ads individuais como Meta)
  const settings = db.data.settings?.google || {}
  const campaign = db.data.campaigns.find(c =>
    (c.name === campaignName || c.stage === campaignName) && c.platform === 'google'
  )

  if (!campaign?.googleCampaignId) {
    await addLog('Erro ao pausar', `Campaign ID não encontrado para "${campaignName}"`, 'error')
    return { success: false, error: 'Campaign ID não encontrado' }
  }

  await googlePauseCampaign({
    ...settings,
    campaignResourceName: campaign.googleCampaignId,
  })
  const idx = db.data.campaigns.findIndex(c => c.id === campaign.id)
  if (idx >= 0) db.data.campaigns[idx].status = 'paused'
  await db.write()
  await addLog('Campanha Google pausada', campaign.name)
  return { success: true, paused: 1 }
}

// ── Pausar/ativar campanha inteira ───────────────────────────────────────────

export async function pauseCampaign({ campaignName, platform = 'meta' }) {
  await addLog('Pausando campanha', campaignName)
  await db.read()

  if (platform === 'meta') {
    const settings = db.data.settings?.meta || {}
    const campaign = db.data.campaigns.find(c =>
      (c.name === campaignName || c.stage === campaignName) && c.platform === 'meta'
    )

    if (!campaign?.metaCampaignId) {
      await addLog('Erro ao pausar', `Campaign ID não encontrado para "${campaignName}"`, 'error')
      return { success: false, error: 'Campaign ID não encontrado' }
    }

    await metaPauseCampaign({ token: settings.accessToken, campaignId: campaign.metaCampaignId })
    const idx = db.data.campaigns.findIndex(c => c.id === campaign.id)
    if (idx >= 0) db.data.campaigns[idx].status = 'paused'
    await db.write()
    await addLog('Campanha pausada', campaign.name)
    return { success: true }
  }

  return { success: false, reason: 'not_implemented' }
}

export async function activateCampaignByName({ campaignName, platform = 'meta' }) {
  await addLog('Ativando campanha', campaignName)
  await db.read()

  if (platform === 'meta') {
    const settings = db.data.settings?.meta || {}
    const campaign = db.data.campaigns.find(c =>
      (c.name === campaignName || c.stage === campaignName) && c.platform === 'meta'
    )

    if (!campaign?.metaCampaignId) {
      await addLog('Erro ao ativar', `Campaign ID não encontrado para "${campaignName}"`, 'error')
      return { success: false, error: 'Campaign ID não encontrado' }
    }

    const adIds = (db.data.sentCreatives || [])
      .filter(sc => sc.campaignId === campaign.id && sc.metaAdId)
      .map(sc => sc.metaAdId)
    await metaActivateCampaign({ token: settings.accessToken, campaignId: campaign.metaCampaignId, adSetId: campaign.metaAdSetId, adIds })
    const idx = db.data.campaigns.findIndex(c => c.id === campaign.id)
    if (idx >= 0) db.data.campaigns[idx].status = 'active'
    await db.write()
    await addLog('Campanha ativada', campaign.name)
    return { success: true }
  }

  return { success: false, reason: 'not_implemented' }
}

// ── Escalar orçamento ────────────────────────────────────────────────────────

export async function scaleCampaignBudget({ campaignName, newBudget, platform = 'meta' }) {
  await addLog('Escalando orçamento', `${campaignName} → R$${newBudget}/dia`)
  await db.read()

  if (platform === 'meta') {
    const settings  = db.data.settings?.meta || {}
    const campaign  = db.data.campaigns.find(c => c.name === campaignName && c.platform === 'meta')

    if (!campaign?.metaCampaignId) {
      await addLog('Erro ao escalar', `Campaign ID não encontrado para "${campaignName}"`, 'error')
      return { success: false, error: 'Campaign ID não encontrado no banco' }
    }

    const result = await metaScaleBudget({
      token: settings.accessToken,
      campaignId: campaign.metaCampaignId,
      newBudget,
    })

    if (result.success) {
      // Atualiza budget no banco
      const idx = db.data.campaigns.findIndex(c => c.name === campaignName && c.platform === 'meta')
      if (idx >= 0) db.data.campaigns[idx].budget = newBudget
      await db.write()
      await addLog('Orçamento atualizado', `R$${newBudget}/dia`)
    } else {
      await addLog('Erro ao escalar', result.error, 'error')
    }
    return result
  }

  const settings = db.data.settings?.google || {}
  const campaign = db.data.campaigns.find(c => c.name === campaignName && c.platform === 'google')

  if (!campaign?.googleBudgetId) {
    await addLog('Erro ao escalar', `Budget ID não encontrado para "${campaignName}"`, 'error')
    return { success: false, error: 'Budget ID não encontrado no banco' }
  }

  const result = await googleScaleBudget({
    ...settings,
    budgetResourceName: campaign.googleBudgetId,
    newBudget,
  })

  if (result.success) {
    const idx = db.data.campaigns.findIndex(c => c.name === campaignName && c.platform === 'google')
    if (idx >= 0) db.data.campaigns[idx].budget = newBudget
    await db.write()
    await addLog('Orçamento Google atualizado', `R$${newBudget}/dia`)
  } else {
    await addLog('Erro ao escalar Google', result.error, 'error')
  }
  return result
}

// ── Sync de métricas da Meta API → banco local ───────────────────────────────
// Salva histórico diário em db.data.metrics para análise de tendência

export async function syncMetrics() {
  await db.read()
  const settings = db.data.settings?.meta || {}
  if (!settings.accessToken) return

  const metaCampaigns = db.data.campaigns.filter(c => c.platform === 'meta' && c.metaCampaignId)
  const today = new Date().toISOString().slice(0, 10)

  db.data.metrics ??= []

  for (const campaign of metaCampaigns) {
    try {
      const metrics = await getCampaignMetrics({
        token: settings.accessToken,
        campaignId: campaign.metaCampaignId,
      })

      // Campanha deletada ou arquivada na Meta → remove do banco local
      if (!metrics) {
        try {
          const { getCampaignStatus } = await import('./api/meta.js')
          const status = await getCampaignStatus({ token: settings.accessToken, campaignId: campaign.metaCampaignId })
          if (status === 'DELETED' || status === 'ARCHIVED') {
            db.data.campaigns = db.data.campaigns.filter(c => c.id !== campaign.id)
            console.log(`[SYNC] Campanha "${campaign.name}" removida (${status} na Meta)`)
            await db.write()
          }
        } catch {}
        continue
      }

      // Atualiza campos rápidos na campanha
      const idx = db.data.campaigns.findIndex(c => c.id === campaign.id)
      if (idx >= 0) {
        db.data.campaigns[idx].latestCTR        = metrics.ctr
        db.data.campaigns[idx].latestCPM        = metrics.cpm
        db.data.campaigns[idx].latestCPC        = metrics.cpc
        db.data.campaigns[idx].totalSpend       = metrics.spend
        db.data.campaigns[idx].impressions      = metrics.impressions
        db.data.campaigns[idx].totalClicks      = metrics.clicks
        db.data.campaigns[idx].linkClicks       = metrics.linkClicks
        db.data.campaigns[idx].frequency        = metrics.frequency
        db.data.campaigns[idx].purchases        = metrics.purchases
        db.data.campaigns[idx].addToCart        = metrics.addToCart
        db.data.campaigns[idx].leads            = metrics.leads
        db.data.campaigns[idx].costPerPurchase  = metrics.costPerPurchase
        db.data.campaigns[idx].lastSync         = new Date().toISOString()

        // needsCreatives: sem criativos pendentes no portal desta etapa
        const stage    = campaign.stage
        const platform = campaign.platform
        const pending  = db.data.files.filter(f => f.platform === platform && f.stage === stage && !f.uploaded)
        db.data.campaigns[idx].needsCreatives = pending.length === 0
      }

      // Salva ponto de dados histórico (1 por dia por campanha)
      const alreadyToday = db.data.metrics.find(
        m => m.campaignId === campaign.id && m.date === today
      )
      if (!alreadyToday) {
        db.data.metrics.push({
          id:              Date.now() + Math.random(),
          campaignId:      campaign.id,
          date:            today,
          ctr:             metrics.ctr,
          cpm:             metrics.cpm,
          cpc:             metrics.cpc,
          spend:           metrics.spend,
          impressions:     metrics.impressions,
          clicks:          metrics.clicks,
          linkClicks:      metrics.linkClicks,
          frequency:       metrics.frequency,
          purchases:       metrics.purchases,
          addToCart:       metrics.addToCart,
          leads:           metrics.leads,
          costPerPurchase: metrics.costPerPurchase,
        })
        // Mantém histórico dos últimos 90 dias por campanha
        db.data.metrics = db.data.metrics
          .sort((a, b) => new Date(b.date) - new Date(a.date))
          .slice(0, 500)
      }

      // Sync métricas por anúncio → classifica criativos + remove deletados
      try {
        const adMetrics = await getAdMetrics({ token: settings.accessToken, campaignId: campaign.metaCampaignId })
        db.data.sentCreatives ??= []
        const SCALE_CTR = { tofu: 2.0, mofu: 3.0, bofu: 4.0 }
        const PAUSE_CTR = { tofu: 1.0, mofu: 2.0, bofu: 3.0 }

        // IDs que ainda existem na Meta para esta campanha
        const liveAdIds = new Set(adMetrics.map(a => a.id))

        // Remove criativos desta campanha que sumiram da Meta
        const before = db.data.sentCreatives.length
        db.data.sentCreatives = db.data.sentCreatives.filter(sc => {
          if (sc.campaignId !== campaign.id) return true   // outra campanha, não mexe
          if (!sc.metaAdId) return true                    // sem ID Meta, mantém
          return liveAdIds.has(sc.metaAdId)                // só mantém se ainda existe
        })
        const removed = before - db.data.sentCreatives.length
        if (removed > 0) console.log(`[SYNC] ${removed} criativo(s) removido(s) da campanha "${campaign.name}" (deletados na Meta)`)

        for (const ad of adMetrics) {
          const sc = db.data.sentCreatives.find(c => c.metaAdId === ad.id)
          if (!sc) continue
          const ins = ad.insights?.data?.[0]
          if (!ins) continue
          sc.ctr         = parseFloat(ins.ctr || 0)
          sc.cpm         = parseFloat(ins.cpm || 0)
          sc.spend       = parseFloat(ins.spend || 0)
          sc.impressions = parseInt(ins.impressions || 0)
          sc.clicks      = parseInt(ins.clicks || 0)
          sc.linkClicks  = parseInt(ins.outbound_clicks?.[0]?.value || 0)
          sc.cpc         = parseFloat(ins.cpc || 0)
          sc.frequency   = parseFloat(ins.frequency || 0)
          sc.purchases   = parseInt(ins.actions?.find(a => a.action_type === 'purchase')?.value || 0)
          // Métricas de vídeo (apenas se houver dados)
          sc.videoPlays      = parseInt(ins.video_play_actions?.[0]?.value || 0)
          sc.videoAvgSec     = parseFloat(ins.video_avg_time_watched_actions?.[0]?.value || 0)
          sc.videoP25        = parseInt(ins.video_p25_watched_actions?.[0]?.value || 0)
          sc.videoP50        = parseInt(ins.video_p50_watched_actions?.[0]?.value || 0)
          sc.videoP75        = parseInt(ins.video_p75_watched_actions?.[0]?.value || 0)
          sc.lastSync        = new Date().toISOString()

          // Classifica status
          const scaleThr = SCALE_CTR[campaign.stage]
          const pauseThr = PAUSE_CTR[campaign.stage]
          if (sc.status !== 'disqualified') {
            if (sc.ctr >= scaleThr) sc.status = 'top_performer'
            else if (sc.ctr > 0 && sc.ctr < pauseThr) sc.status = 'underperforming'
            else sc.status = 'active'
          }
        }
      } catch {}

      console.log(`[SYNC] ${campaign.name}: CTR ${metrics.ctr}% | CPM R$${metrics.cpm} | Gasto R$${metrics.spend}`)
    } catch (err) {
      console.warn(`[SYNC] Erro ao buscar métricas de "${campaign.name}":`, err.message)
    }
  }
  await db.write()
}

// ── Cleanup imediato — remove campanhas/criativos deletados na Meta ──────────
// Mais leve que syncMetrics: só verifica existência, não puxa métricas

export async function cleanupDeleted() {
  await db.read()
  const settings = db.data.settings?.meta || {}
  if (!settings.accessToken) return { removed: 0 }

  const { getCampaignStatus, getAdMetrics } = await import('./api/meta.js')
  const metaCampaigns = db.data.campaigns.filter(c => c.platform === 'meta' && c.metaCampaignId)
  let removed = 0

  for (const campaign of metaCampaigns) {
    try {
      const status = await getCampaignStatus({ token: settings.accessToken, campaignId: campaign.metaCampaignId })
      if (status === 'DELETED' || status === 'ARCHIVED' || status === 'error') {
        // Remove campanha e todos os criativos vinculados
        db.data.campaigns      = db.data.campaigns.filter(c => c.id !== campaign.id)
        db.data.sentCreatives  = (db.data.sentCreatives || []).filter(sc => sc.campaignId !== campaign.id)
        removed++
        console.log(`[CLEANUP] Campanha "${campaign.name}" removida (${status} na Meta)`)
        continue
      }

      // Campanha existe → verifica quais anúncios ainda existem
      try {
        const adMetrics = await getAdMetrics({ token: settings.accessToken, campaignId: campaign.metaCampaignId })
        const liveAdIds = new Set(adMetrics.map(a => a.id))
        const before = (db.data.sentCreatives || []).length
        db.data.sentCreatives = (db.data.sentCreatives || []).filter(sc => {
          if (sc.campaignId !== campaign.id) return true
          if (!sc.metaAdId) return true
          return liveAdIds.has(sc.metaAdId)
        })
        const gone = before - db.data.sentCreatives.length
        if (gone > 0) {
          removed += gone
          console.log(`[CLEANUP] ${gone} criativo(s) removido(s) da campanha "${campaign.name}"`)
        }
      } catch {}
    } catch (err) {
      console.warn(`[CLEANUP] Erro ao verificar "${campaign.name}":`, err.message)
    }
  }

  await db.write()
  return { removed }
}
