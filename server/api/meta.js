/**
 * Meta Marketing API — Operador oficial
 *
 * Claude usa este módulo para operar a conta Iahive via API oficial.
 * Zero Playwright, zero risco de bloqueio.
 *
 * REGRAS ANDROMEDA aplicadas aqui:
 *  1. Advantage+ Campaign (objetivo OUTCOME_SALES)
 *  2. 1 campanha por etapa — se existe, adiciona criativos
 *  3. CBO — orçamento no nível da campanha
 *  4. Advantage+ Audience — sem segmentação manual
 *  5. Todos os criativos no mesmo ad set
 *  6. UTM automático em todos os anúncios
 */

import fs from 'fs'
import path from 'path'
import os from 'os'

const API_VERSION = 'v19.0'
const BASE_URL    = `https://graph.facebook.com/${API_VERSION}`

// UTM padrão — {{ad.id}} é substituído automaticamente pela Meta
const UTM_PARAMS = 'utm_source=facebook&utm_medium=paid&utm_content={{ad.id}}&utm_campaign={{campaign.name}}'

export const CAMPAIGN_NAME = {
  tofu: '[TOFU] Advantage+ Sales',
  mofu: '[MOFU] Advantage+ Sales — Engajados',
  bofu: '[BOFU] Advantage+ Sales — Intenção',
}

// ── Helper HTTP ──────────────────────────────────────────────────────────────

async function api(endpoint, { method = 'GET', body, token } = {}) {
  const url = `${BASE_URL}${endpoint}`

  if (method === 'GET') {
    const qs = new URLSearchParams({ access_token: token, ...(body || {}) })
    const res = await fetch(`${url}?${qs}`)
    const data = await res.json()
    if (data.error) throw new Error(`[Meta API] ${data.error.message}${data.error.error_user_msg ? ' | ' + data.error.error_user_msg : ''} (code:${data.error.code} sub:${data.error.error_subcode} trace:${data.error.fbtrace_id})`)
    return data
  }

  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, access_token: token }),
  })
  const data = await res.json()
  if (data.error) throw new Error(`[Meta API] ${data.error.message}${data.error.error_user_msg ? ' | ' + data.error.error_user_msg : ''} (code:${data.error.code} sub:${data.error.error_subcode} trace:${data.error.fbtrace_id})`)
  return data
}

// ── Verifica credenciais ─────────────────────────────────────────────────────

export async function checkCredentials({ token, adAccountId }) {
  const res = await api(`/act_${adAccountId}`, {
    token,
    body: { fields: 'name,account_status' },
  })
  return { ok: true, name: res.name, status: res.account_status }
}

// ── Listar campanhas ─────────────────────────────────────────────────────────

export async function listCampaigns({ adAccountId, token }) {
  return api(`/act_${adAccountId}/campaigns`, {
    token,
    body: { fields: 'id,name,status,objective,daily_budget,created_time', limit: 50 },
  })
}

// ── Verificar se campanha já existe ─────────────────────────────────────────

export async function findCampaign({ adAccountId, token, name }) {
  const res = await listCampaigns({ adAccountId, token })
  return res.data?.find(c => c.name === name) || null
}

// ── Criar campanha Advantage+ ────────────────────────────────────────────────

export async function createCampaign({ adAccountId, token, stage, budget, activate = false }) {
  const name = CAMPAIGN_NAME[stage]
  return api(`/act_${adAccountId}/campaigns`, {
    method: 'POST',
    token,
    body: {
      name,
      objective: 'OUTCOME_SALES',
      status: 'PAUSED',
      special_ad_categories: [],
      daily_budget: Math.round(budget * 100),
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    },
  })
}

// ── Busca Instagram Actor ID ─────────────────────────────────────────────────
// Tenta 3 fontes em ordem até encontrar um ID válido

export async function getInstagramActorId({ token, pageId, adAccountId }) {
  // 1. Instagram Business Account vinculado à Page
  try {
    const res = await api(`/${pageId}`, {
      token,
      body: { fields: 'instagram_business_account' },
    })
    const id = res.instagram_business_account?.id
    if (id) { console.log('[Meta API] Instagram via Page:', id); return id }
  } catch {}

  // 2. Contas Instagram conectadas ao Ad Account
  try {
    const res = await api(`/act_${adAccountId}/instagram_accounts`, {
      token,
      body: { fields: 'id,username' },
    })
    const id = res.data?.[0]?.id
    if (id) { console.log('[Meta API] Instagram via Ad Account:', id); return id }
  } catch {}

  // 3. Páginas do usuário com instagram vinculado
  try {
    const res = await api(`/${pageId}`, {
      token,
      body: { fields: 'instagram_accounts' },
    })
    const id = res.instagram_accounts?.data?.[0]?.id
    if (id) { console.log('[Meta API] Instagram via Page accounts:', id); return id }
  } catch {}

  return null
}

// ── Criar Ad Set com Advantage+ Audience ────────────────────────────────────

export async function createAdSet({ adAccountId, token, campaignId, stage, pixelId, activate = false }) {
  const name = `${CAMPAIGN_NAME[stage] || stage} — Ad Set`

  // Com Advantage+ Audience, não especificar posições manualmente —
  // a Meta otimiza placements automaticamente (Facebook + Instagram).
  // Se há pixel: converte via OFFSITE_CONVERSIONS.
  // Se não há pixel: usa LANDING_PAGE_VIEWS (sem promoted_object).
  const hasPixel = Boolean(pixelId)

  const body = {
    name,
    campaign_id: campaignId,
    status: 'PAUSED',
    billing_event: 'IMPRESSIONS',
    optimization_goal: hasPixel ? 'OFFSITE_CONVERSIONS' : 'LANDING_PAGE_VIEWS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    targeting: {
      geo_locations: { countries: ['BR'] },
      age_min: 25,
      publisher_platforms: ['facebook', 'instagram'],
      targeting_automation: { advantage_audience: 1 },
    },
  }

  if (hasPixel) {
    body.promoted_object = { pixel_id: pixelId, custom_event_type: 'PURCHASE' }
  }

  return api(`/act_${adAccountId}/adsets`, { method: 'POST', token, body })
}

// ── Upload de vídeo ──────────────────────────────────────────────────────────

export async function uploadVideo({ adAccountId, token, filePath }) {
  const fileName = path.basename(filePath)
  const fileStream = fs.createReadStream(filePath)
  const fileSize = fs.statSync(filePath).size

  // Usa fetch com FormData nativo do Node 18+
  const { FormData: NodeFormData, File } = await import('node:buffer').catch(() => ({}))

  // Fallback: usa multipart manual via boundary
  const boundary = `----FormBoundary${Date.now()}`
  const fileBuffer = fs.readFileSync(filePath)

  const pre = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="access_token"\r\n\r\n${token}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="name"\r\n\r\n${fileName}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="source"; filename="${fileName}"\r\nContent-Type: video/mp4\r\n\r\n`
  )
  const post = Buffer.from(`\r\n--${boundary}--\r\n`)
  const body = Buffer.concat([pre, fileBuffer, post])

  const res = await fetch(`${BASE_URL}/act_${adAccountId}/advideos`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body,
  })
  const data = await res.json()
  if (data.error) throw new Error(`[Meta API] Upload vídeo: ${data.error.message}`)
  return data.id
}

// ── Busca thumbnail do vídeo e faz upload como imagem ────────────────────────

async function uploadVideoThumbnail({ adAccountId, token, videoId }) {
  // 1. Busca thumbnails — retry até 8x (Meta leva alguns segundos para gerar)
  let thumbs = []
  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await api(`/${videoId}`, { token, body: { fields: 'thumbnails' } })
    thumbs = res.thumbnails?.data || []
    if (thumbs.length > 0) break
    console.log(`[Meta API] Thumbnail ainda não pronta (tentativa ${attempt}/8) — aguardando 5s...`)
    await new Promise(r => setTimeout(r, 5000))
  }
  const preferred = thumbs.find(t => t.is_preferred) || thumbs[2] || thumbs[0]
  if (!preferred) throw new Error('Nenhuma thumbnail disponível para o vídeo após 40s — tente novamente')

  // 2. Baixa a thumbnail
  const tmpFile = path.join(os.tmpdir(), `thumb_${videoId}.jpg`)
  const imgRes = await fetch(preferred.uri)
  const imgBuf = Buffer.from(await imgRes.arrayBuffer())
  if (imgBuf.length < 1000) throw new Error('Thumbnail inválida — tamanho muito pequeno')
  fs.writeFileSync(tmpFile, imgBuf)

  // 3. Faz upload da thumbnail como adimage
  const boundary = `----FormBoundary${Date.now()}`
  const pre = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="access_token"\r\n\r\n${token}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="filename"; filename="thumb.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
  )
  const post = Buffer.from(`\r\n--${boundary}--\r\n`)
  const body = Buffer.concat([pre, imgBuf, post])

  const uploadRes = await fetch(`${BASE_URL}/act_${adAccountId}/adimages`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body,
  })
  const uploadData = await uploadRes.json()
  if (uploadData.error) throw new Error(`[Meta API] Upload thumbnail: ${uploadData.error.message}`)

  // Limpa arquivo temporário
  try { fs.unlinkSync(tmpFile) } catch {}

  const hash = Object.values(uploadData.images || {})[0]?.hash
  if (!hash) throw new Error('Hash da thumbnail não retornado')
  return { hash, thumbUrl: preferred.uri }
}

// ── Upload de imagem ─────────────────────────────────────────────────────────

export async function uploadImage({ adAccountId, token, filePath }) {
  const fileName = path.basename(filePath)
  const fileBuffer = fs.readFileSync(filePath)
  const ext = path.extname(fileName).toLowerCase()
  const mime = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/jpeg'

  const boundary = `----FormBoundary${Date.now()}`
  const pre = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="access_token"\r\n\r\n${token}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="filename"; filename="${fileName}"\r\nContent-Type: ${mime}\r\n\r\n`
  )
  const post = Buffer.from(`\r\n--${boundary}--\r\n`)
  const body = Buffer.concat([pre, fileBuffer, post])

  const res = await fetch(`${BASE_URL}/act_${adAccountId}/adimages`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body,
  })
  const data = await res.json()
  if (data.error) throw new Error(`[Meta API] Upload imagem: ${data.error.message}`)

  const hash = Object.values(data.images || {})[0]?.hash
  if (!hash) throw new Error('Hash da imagem não retornado pela Meta')
  return hash
}

// ── Criar ad creative + anúncio (vídeo) ──────────────────────────────────────

async function createAdWithCreative({ adAccountId, token, adSetId, pageId, instagramActorId, creative, destinationUrl, activate = false }) {
  const separator = destinationUrl?.includes('?') ? '&' : '?'
  const urlWithUtm = destinationUrl
    ? `${destinationUrl}${separator}${UTM_PARAMS}`
    : 'https://iahive.com.br/'

  const creativeBody = {
    name: creative.name.slice(0, 100),
    object_story_spec: {
      page_id: pageId,
      ...(instagramActorId && { instagram_actor_id: instagramActorId }),
      video_data: {
        video_id:   creative.videoId,
        image_hash: creative.thumbnailHash,
        ...(creative.message  && { message: creative.message }),
        ...(creative.headline && { title:   creative.headline }),
        call_to_action: {
          type: 'LEARN_MORE',
          value: { link: urlWithUtm },
        },
      },
    },
  }
  console.log('[Meta API] Creative body:', JSON.stringify(creativeBody, null, 2))

  // Ad Creative
  const adCreative = await api(`/act_${adAccountId}/adcreatives`, {
    method: 'POST',
    token,
    body: creativeBody,
  })

  // Anúncio
  const ad = await api(`/act_${adAccountId}/ads`, {
    method: 'POST',
    token,
    body: {
      name: creative.name,
      adset_id: adSetId,
      creative: { creative_id: adCreative.id },
      status: 'PAUSED',
    },
  })

  return { adId: ad.id, creativeId: adCreative.id }
}

// ── Criar ad creative + anúncio (imagem) ─────────────────────────────────────

async function createAdWithImageCreative({ adAccountId, token, adSetId, pageId, instagramActorId, creative, destinationUrl, activate = false }) {
  const separator = destinationUrl?.includes('?') ? '&' : '?'
  const urlWithUtm = destinationUrl
    ? `${destinationUrl}${separator}${UTM_PARAMS}`
    : 'https://facebook.com'

  const imageCreativeBody = {
    name: creative.name.slice(0, 100),
    object_story_spec: {
      page_id: pageId,
      ...(instagramActorId && { instagram_actor_id: instagramActorId }),
      link_data: {
        image_hash: creative.imageHash,
        link: urlWithUtm,
        ...(creative.message     && { message:     creative.message }),
        ...(creative.headline    && { name:         creative.headline }),
        ...(creative.description && { description:  creative.description }),
        call_to_action: {
          type: 'LEARN_MORE',
          value: { link: urlWithUtm },
        },
      },
    },
  }
  console.log('[Meta API] Image creative body:', JSON.stringify(imageCreativeBody, null, 2))

  const adCreative = await api(`/act_${adAccountId}/adcreatives`, {
    method: 'POST',
    token,
    body: imageCreativeBody,
  })

  const ad = await api(`/act_${adAccountId}/ads`, {
    method: 'POST',
    token,
    body: {
      name: creative.name,
      adset_id: adSetId,
      creative: { creative_id: adCreative.id },
      status: activate ? 'ACTIVE' : 'PAUSED',
    },
  })

  return { adId: ad.id, creativeId: adCreative.id }
}

// ── FLUXO COMPLETO — chamado pelo automation.js ──────────────────────────────
//
// Orquestra tudo: campanha → ad set → upload vídeo → thumbnail → ad
// Se campanha já existe no DB (existingCampaign), só adiciona criativos novos

export async function runFullFlow({
  stage,
  budget,
  creatives,
  adAccountId,
  token,
  pageId,
  pixelId,
  destinationUrl,
  existingCampaign,
  instagramActorIdOverride = null,
  activate = false,
  onProgress,
}) {
  const log = (action, details, result = 'success') => {
    console.log(`[Meta API] ${action}: ${details}`)
    onProgress?.({ action, details, result, timestamp: new Date().toISOString() })
  }

  const campaignName = CAMPAIGN_NAME[stage]
  let campaignId, adSetId

  // ── 1. Instagram Actor ID — usa o salvo nas settings primeiro, só busca via API se não houver
  let instagramActorId = instagramActorIdOverride || null
  if (instagramActorId) {
    log('Instagram', `Actor ID: ${instagramActorId} (configurado nas settings)`)
  } else if (pageId) {
    instagramActorId = await getInstagramActorId({ token, pageId, adAccountId })
    if (instagramActorId) log('Instagram', `Actor ID: ${instagramActorId} (via API)`)
    else log('Instagram', 'Conta não vinculada — apenas Facebook')
  }

  // ── 2. Campanha ────────────────────────────────────────────────────────────
  if (existingCampaign?.metaCampaignId) {
    campaignId = existingCampaign.metaCampaignId
    adSetId    = existingCampaign.metaAdSetId || null
    log('Existente', `Campanha "${campaignName}" — adicionando criativos (ID: ${campaignId})`)
  } else {
    log('Criando campanha', `"${campaignName}" — R$${budget}/dia`)
    const camp = await createCampaign({ adAccountId, token, stage, budget })
    campaignId = camp.id
    log('Campanha criada', `ID: ${campaignId}`)
  }

  // ── 3. Ad Set — cria se não existe ou se o existente está arquivado/deletado
  if (adSetId) {
    const adSetStatus = await getAdSetStatus({ token, adSetId })
    const adSetOk = adSetStatus && !['ARCHIVED', 'DELETED'].includes(adSetStatus)
    if (!adSetOk) {
      log('Ad Set inativo', `Status "${adSetStatus}" — criando novo Ad Set para a campanha`)
      adSetId = null
    }
  }
  if (!adSetId) {
    log('Criando Ad Set', 'Advantage+ Audience — Facebook + Instagram — 25-45 anos — BR')
    const adSet = await createAdSet({ adAccountId, token, campaignId, stage, pixelId })
    adSetId = adSet.id
    log('Ad Set criado', `ID: ${adSetId}`)
  }

  // ── 4. Criativos — 1 por 1 ────────────────────────────────────────────────
  const results = []
  for (let i = 0; i < creatives.length; i++) {
    const creative = creatives[i]
    log('Subindo criativo', `${i + 1}/${creatives.length}: ${creative.name}`)

    let adId, creativeId, videoId = null, thumbUrl = null

    if (creative.type === 'video') {
      log('Upload vídeo', creative.name)
      videoId = await uploadVideo({ adAccountId, token, filePath: creative.localPath })
      log('Vídeo enviado', `ID: ${videoId}`)

      log('Thumbnail', 'Gerando miniatura do vídeo')
      const { hash: thumbnailHash, thumbUrl: vThumbUrl } = await uploadVideoThumbnail({ adAccountId, token, videoId })
      thumbUrl = vThumbUrl
      log('Thumbnail OK', `hash: ${thumbnailHash}`)

      log('Criando anúncio', creative.name)
      try {
        ;({ adId, creativeId } = await createAdWithCreative({
          adAccountId, token, adSetId, pageId, instagramActorId,
          creative: { ...creative, videoId, thumbnailHash },
          destinationUrl, activate,
        }))
      } catch (err) {
        if (err.message.includes('instagram_actor_id')) {
          log('Aviso', 'instagram_actor_id rejeitado — criando sem Instagram identity', 'warning')
          ;({ adId, creativeId } = await createAdWithCreative({
            adAccountId, token, adSetId, pageId, instagramActorId: null,
            creative: { ...creative, videoId, thumbnailHash },
            destinationUrl, activate,
          }))
        } else throw err
      }
    } else {
      log('Upload imagem', creative.name)
      const imageHash = await uploadImage({ adAccountId, token, filePath: creative.localPath })
      log('Imagem enviada', `hash: ${imageHash}`)

      log('Criando anúncio', creative.name)
      try {
        ;({ adId, creativeId } = await createAdWithImageCreative({
          adAccountId, token, adSetId, pageId, instagramActorId,
          creative: { ...creative, imageHash },
          destinationUrl, activate,
        }))
      } catch (err) {
        if (err.message.includes('instagram_actor_id')) {
          log('Aviso', 'instagram_actor_id rejeitado — criando sem Instagram identity', 'warning')
          ;({ adId, creativeId } = await createAdWithImageCreative({
            adAccountId, token, adSetId, pageId, instagramActorId: null,
            creative: { ...creative, imageHash },
            destinationUrl, activate,
          }))
        } else throw err
      }
    }

    log('Anúncio criado', `ID: ${adId} | UTM ativo`)

    results.push({ name: creative.name, videoId, adId, creativeId, thumbUrl: thumbUrl || null })

    // Delay entre criativos (anti-spam na API)
    if (i < creatives.length - 1) {
      const wait = 3000 + Math.random() * 2000
      log('Aguardando', `${Math.round(wait / 1000)}s antes do próximo criativo`)
      await new Promise(r => setTimeout(r, wait))
    }
  }

  // ── 5. Ativa campanha se solicitado ───────────────────────────────────────
  if (activate) {
    log('Ativando', 'Campanha → Ad Set → Anúncios')
    const adIds = results.map(r => r.adId).filter(Boolean)
    await activateCampaign({ token, campaignId, adSetId, adIds })
    log('Ativa', `Campanha "${campaignName}" no ar`)
  }

  log('Concluído', `${results.length} criativo(s) publicado(s) em "${campaignName}"`)
  return {
    success: true,
    campaignId,
    adSetId,
    campaignName,
    creatives: results,
  }
}

// ── Ativar campanha completa (campanha + ad set + anúncios) ──────────────────

export async function activateCampaign({ token, campaignId, adSetId, adIds = [] }) {
  await api(`/${campaignId}`, { method: 'POST', token, body: { status: 'ACTIVE' } })
  await api(`/${adSetId}`,    { method: 'POST', token, body: { status: 'ACTIVE' } })
  for (const adId of adIds) {
    await api(`/${adId}`, { method: 'POST', token, body: { status: 'ACTIVE' } })
  }
  return { success: true }
}

// ── Verifica status de uma campanha na Meta ──────────────────────────────────

export async function getCampaignStatus({ token, campaignId }) {
  try {
    const res = await api(`/${campaignId}`, {
      token,
      body: { fields: 'status,effective_status' },
    })
    return res.effective_status || res.status || null
  } catch {
    return 'DELETED'
  }
}

// ── Verifica status de um Ad Set ────────────────────────────────────────────

export async function getAdSetStatus({ token, adSetId }) {
  try {
    const res = await api(`/${adSetId}`, {
      token,
      body: { fields: 'status,effective_status' },
    })
    return res.effective_status || res.status || null
  } catch {
    return 'DELETED'
  }
}

// ── Pausar anúncio ───────────────────────────────────────────────────────────

export async function pauseAd({ token, adId }) {
  await api(`/${adId}`, { method: 'POST', token, body: { status: 'PAUSED' } })
  return { success: true }
}

// ── Pausar campanha inteira ──────────────────────────────────────────────────

export async function pauseCampaign({ token, campaignId }) {
  await api(`/${campaignId}`, { method: 'POST', token, body: { status: 'PAUSED' } })
  return { success: true }
}

// ── Escalar budget da campanha ───────────────────────────────────────────────

export async function scaleBudget({ token, campaignId, newBudget }) {
  await api(`/${campaignId}`, {
    method: 'POST',
    token,
    body: { daily_budget: Math.round(newBudget * 100) },
  })
  return { success: true }
}

// ── Métricas da campanha ─────────────────────────────────────────────────────

export async function getCampaignMetrics({ token, campaignId, dateRange = 'last_7d' }) {
  const insights = await api(`/${campaignId}/insights`, {
    token,
    body: {
      fields: 'impressions,clicks,spend,ctr,cpm,cpc,frequency,actions,outbound_clicks,cost_per_action_type',
      date_preset: dateRange,
    },
  })
  const d = insights.data?.[0]
  if (!d) return null

  const purchases   = parseInt(d.actions?.find(a => a.action_type === 'purchase')?.value || 0)
  const addToCart   = parseInt(d.actions?.find(a => a.action_type === 'add_to_cart')?.value || 0)
  const leads       = parseInt(d.actions?.find(a => a.action_type === 'lead')?.value || 0)
  const linkClicks  = parseInt(d.outbound_clicks?.[0]?.value || 0)
  const spend       = parseFloat(d.spend || 0)
  const costPerPurchase = purchases > 0 ? +(spend / purchases).toFixed(2) : null

  return {
    impressions:      parseInt(d.impressions || 0),
    clicks:           parseInt(d.clicks || 0),
    linkClicks,
    spend,
    ctr:              parseFloat(d.ctr || 0),
    cpm:              parseFloat(d.cpm || 0),
    cpc:              parseFloat(d.cpc || 0),
    frequency:        parseFloat(d.frequency || 0),
    purchases,
    addToCart,
    leads,
    costPerPurchase,
  }
}

// ── Métricas por anúncio ─────────────────────────────────────────────────────

export async function getAdMetrics({ token, campaignId, dateRange = 'last_7d' }) {
  const res = await api(`/${campaignId}/ads`, {
    token,
    body: {
      fields: 'id,name,status,insights{impressions,clicks,spend,ctr,cpm,cpc,frequency,actions,outbound_clicks,video_avg_time_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_play_actions}',
      date_preset: dateRange,
      limit: 50,
    },
  })
  return res.data || []
}
