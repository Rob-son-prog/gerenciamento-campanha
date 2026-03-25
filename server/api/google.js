/**
 * Google Ads API — Performance Max
 *
 * Substitui o Playwright pela API oficial.
 * Segue o mesmo padrão de server/api/meta.js
 *
 * REGRAS PMax aplicadas aqui:
 *  1. Performance Max — único tipo de campanha multicanal Google
 *  2. 1 campanha por etapa do funil — se existe, adiciona criativos ao asset group
 *  3. Smart Bidding — Maximizar conversões (sem CPC manual)
 *  4. Orçamento diário no nível da campanha
 *  5. Asset Groups — criativos organizados por tema
 */

import { GoogleAdsApi, enums } from 'google-ads-api'
import fs from 'fs'

export const CAMPAIGN_NAME = {
  tofu: '[TOFU] PMax — Awareness',
  mofu: '[MOFU] PMax — Consideration',
  bofu: '[BOFU] PMax — Conversão',
}

// ── Helpers internos ─────────────────────────────────────────────────────────

function buildClient({ clientId, clientSecret, developerToken }) {
  return new GoogleAdsApi({
    client_id:       clientId,
    client_secret:   clientSecret,
    developer_token: developerToken,
  })
}

function getCustomer(client, customerId, refreshToken) {
  return client.Customer({
    customer_id:   customerId.replace(/-/g, ''),
    refresh_token: refreshToken,
  })
}

async function createTextAsset(customer, text) {
  const [res] = await customer.assets.create([{
    type:        enums.AssetType.TEXT,
    text_asset:  { text },
  }])
  return res.resource_name
}

async function uploadImageAsset(customer, localPath, name) {
  const data = fs.readFileSync(localPath).toString('base64')
  const [res] = await customer.assets.create([{
    type:        enums.AssetType.IMAGE,
    name,
    image_asset: { data },
  }])
  return res.resource_name
}

// ── Verificar credenciais ────────────────────────────────────────────────────

export async function checkCredentials({ customerId, clientId, clientSecret, developerToken, refreshToken }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  const [row] = await customer.query(`
    SELECT customer.id, customer.descriptive_name, customer.status
    FROM customer
    LIMIT 1
  `)
  return { ok: true, name: row?.customer?.descriptive_name, status: row?.customer?.status }
}

// ── Listar campanhas ─────────────────────────────────────────────────────────

export async function listCampaigns({ customerId, clientId, clientSecret, developerToken, refreshToken }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  return customer.query(`
    SELECT campaign.id, campaign.name, campaign.status, campaign.resource_name, campaign.campaign_budget
    FROM campaign
    WHERE campaign.status != 'REMOVED'
    ORDER BY campaign.id DESC
    LIMIT 50
  `)
}

// ── Verificar se campanha já existe ─────────────────────────────────────────

export async function findCampaign({ customerId, clientId, clientSecret, developerToken, refreshToken, name }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  const rows = await customer.query(`
    SELECT campaign.resource_name, campaign.name, campaign.status, campaign.campaign_budget
    FROM campaign
    WHERE campaign.name = '${name}'
      AND campaign.status != 'REMOVED'
    LIMIT 1
  `)
  return rows[0] || null
}

// ── Fluxo completo — cria campanha PMax + asset group + criativos ────────────

export async function runFullFlow({
  stage,
  budget,
  creatives,
  customerId,
  clientId,
  clientSecret,
  developerToken,
  refreshToken,
  destinationUrl,
  existingCampaign = null,
  activate = true,
  onProgress,
}) {
  const log = (action, details, result = 'success') => {
    console.log(`[Google API] ${action}: ${details}`)
    onProgress?.({ timestamp: new Date().toISOString(), action, details, result })
  }

  const creative     = creatives[0]
  const campaignName = CAMPAIGN_NAME[stage]
  const finalUrl     = destinationUrl || 'https://iahive.com.br/'
  const cid          = customerId.replace(/-/g, '')
  const client       = buildClient({ clientId, clientSecret, developerToken })
  const customer     = getCustomer(client, cid, refreshToken)

  try {
    log('Iniciando', `Google PMax — ${stage.toUpperCase()}`)

    let campaignResourceName
    let budgetResourceName
    let assetGroupResourceName

    // ── Campanha já existe? → reutiliza IDs do banco ─────────────────────────
    if (existingCampaign?.googleCampaignId) {
      log('Existente', `Campanha "${campaignName}" encontrada — adicionando criativos`)
      campaignResourceName   = existingCampaign.googleCampaignId
      budgetResourceName     = existingCampaign.googleBudgetId
      assetGroupResourceName = existingCampaign.googleAssetGroupId
    } else {
      // ── 1. Campaign Budget ──────────────────────────────────────────────────
      log('Orçamento', `R$${budget}/dia`)
      const [budgetRes] = await customer.campaignBudgets.create([{
        name:            `${campaignName} Budget`,
        amount_micros:   budget * 1_000_000,
        delivery_method: enums.BudgetDeliveryMethod.STANDARD,
      }])
      budgetResourceName = budgetRes.resource_name
      log('Orçamento OK', budgetResourceName)

      // ── 2. Campanha PMax (sempre cria PAUSED → ativa depois) ───────────────
      log('Campanha', `Criando "${campaignName}"`)
      const [campaignRes] = await customer.campaigns.create([{
        name:                         campaignName,
        status:                       enums.CampaignStatus.PAUSED,
        advertising_channel_type:     enums.AdvertisingChannelType.PERFORMANCE_MAX,
        campaign_budget:              budgetResourceName,
        bidding_strategy_type:        enums.BiddingStrategyType.MAXIMIZE_CONVERSIONS,
        maximize_conversions:         {},
      }])
      campaignResourceName = campaignRes.resource_name
      log('Campanha OK', campaignResourceName)
    }

    // ── 3. Assets de texto ─────────────────────────────────────────────────
    // Trunca conforme limites do Google (headline: 30, description: 90)
    const headline1 = (creative.headline || 'Potencialize seus resultados').slice(0, 30)
    const headline2 = 'IA para marketing digital'.slice(0, 30)
    const headline3 = 'Conheça a Iahive'.slice(0, 30)
    const desc1     = (creative.description || creative.message || 'Automatize suas campanhas com inteligência artificial').slice(0, 90)
    const desc2     = 'Resultados reais com tecnologia de ponta'.slice(0, 90)

    log('Assets texto', 'Criando headlines e descriptions')
    const [h1, h2, h3, d1, d2] = await Promise.all([
      createTextAsset(customer, headline1),
      createTextAsset(customer, headline2),
      createTextAsset(customer, headline3),
      createTextAsset(customer, desc1),
      createTextAsset(customer, desc2),
    ])

    // ── 4. Upload da imagem ─────────────────────────────────────────────────
    let imageAssetResourceName = null
    if (creative.localPath && fs.existsSync(creative.localPath)) {
      log('Imagem', `Upload: ${creative.name}`)
      imageAssetResourceName = await uploadImageAsset(customer, creative.localPath, creative.name)
      log('Imagem OK', imageAssetResourceName)
    }

    // ── 5. Asset Group (apenas em campanha nova) ────────────────────────────
    if (!assetGroupResourceName) {
      log('Asset Group', 'Criando grupo de recursos')
      const [agRes] = await customer.assetGroups.create([{
        name:       `${campaignName} — Main`,
        campaign:   campaignResourceName,
        final_urls: [finalUrl],
        status:     enums.AssetGroupStatus.ENABLED,
      }])
      assetGroupResourceName = agRes.resource_name
      log('Asset Group OK', assetGroupResourceName)

      // ── 6. Linka assets de texto ao asset group ─────────────────────────
      await customer.assetGroupAssets.create([
        { asset_group: assetGroupResourceName, asset: h1, field_type: enums.AssetFieldType.HEADLINE },
        { asset_group: assetGroupResourceName, asset: h2, field_type: enums.AssetFieldType.HEADLINE },
        { asset_group: assetGroupResourceName, asset: h3, field_type: enums.AssetFieldType.HEADLINE },
        { asset_group: assetGroupResourceName, asset: d1, field_type: enums.AssetFieldType.DESCRIPTION },
        { asset_group: assetGroupResourceName, asset: d2, field_type: enums.AssetFieldType.DESCRIPTION },
      ])
      log('Texto linkado', '3 headlines + 2 descriptions')
    }

    // ── 7. Linka imagem ao asset group ──────────────────────────────────────
    // Mesma imagem para marketing (landscape), square e logo — Google faz o crop
    if (imageAssetResourceName && assetGroupResourceName) {
      log('Linkando imagem', 'MARKETING_IMAGE + SQUARE + LOGO')
      await customer.assetGroupAssets.create([
        { asset_group: assetGroupResourceName, asset: imageAssetResourceName, field_type: enums.AssetFieldType.MARKETING_IMAGE },
        { asset_group: assetGroupResourceName, asset: imageAssetResourceName, field_type: enums.AssetFieldType.SQUARE_MARKETING_IMAGE },
        { asset_group: assetGroupResourceName, asset: imageAssetResourceName, field_type: enums.AssetFieldType.LOGO },
      ])
      log('Imagem linkada', creative.name)
    }

    // ── 8. Ativa campanha ───────────────────────────────────────────────────
    if (activate) {
      log('Ativando', campaignResourceName)
      await customer.campaigns.update([{
        resource_name: campaignResourceName,
        status:        enums.CampaignStatus.ENABLED,
      }])
      log('Ativada', 'Campanha Google PMax no ar')
    }

    log('Concluído', `"${campaignName}" — ${creative.name}`)
    return {
      success:      true,
      campaignName,
      campaignId:   campaignResourceName,
      budgetId:     budgetResourceName,
      assetGroupId: assetGroupResourceName,
      creatives:    [{ name: creative.name, assetId: imageAssetResourceName }],
    }

  } catch (err) {
    const msg = err.message || err.details || JSON.stringify(err)
    log('Erro', msg, 'error')
    return { success: false, error: msg }
  }
}

// ── Métricas de campanha ─────────────────────────────────────────────────────

export async function getCampaignMetrics({ customerId, clientId, clientSecret, developerToken, refreshToken, campaignResourceName }) {
  try {
    const cid      = customerId.replace(/-/g, '')
    const client   = buildClient({ clientId, clientSecret, developerToken })
    const customer = getCustomer(client, cid, refreshToken)

    const rows = await customer.query(`
      SELECT
        campaign.resource_name,
        campaign.status,
        metrics.impressions,
        metrics.clicks,
        metrics.ctr,
        metrics.average_cpm,
        metrics.cost_micros,
        metrics.conversions
      FROM campaign
      WHERE campaign.resource_name = '${campaignResourceName}'
        AND segments.date DURING LAST_30_DAYS
    `)

    if (!rows?.length) return null

    // Agrega os múltiplos segmentos de data
    const agg = rows.reduce((acc, r) => {
      acc.impressions  += (r.metrics.impressions  || 0)
      acc.clicks       += (r.metrics.clicks       || 0)
      acc.cost_micros  += (r.metrics.cost_micros  || 0)
      acc.conversions  += (r.metrics.conversions  || 0)
      acc.cpm_sum      += (r.metrics.average_cpm  || 0)
      acc.count++
      return acc
    }, { impressions: 0, clicks: 0, cost_micros: 0, conversions: 0, cpm_sum: 0, count: 0 })

    const spend = agg.cost_micros / 1_000_000
    const ctr   = agg.impressions > 0 ? (agg.clicks / agg.impressions) * 100 : 0
    const cpm   = agg.count > 0 ? (agg.cpm_sum / agg.count) / 1_000_000 : 0

    return {
      impressions: agg.impressions,
      clicks:      agg.clicks,
      ctr:         parseFloat(ctr.toFixed(2)),
      cpm:         parseFloat(cpm.toFixed(2)),
      spend:       parseFloat(spend.toFixed(2)),
      conversions: agg.conversions,
      status:      rows[0]?.campaign?.status,
    }
  } catch {
    return null
  }
}

// ── Pausar campanha ──────────────────────────────────────────────────────────

export async function pauseCampaign({ customerId, clientId, clientSecret, developerToken, refreshToken, campaignResourceName }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  await customer.campaigns.update([{
    resource_name: campaignResourceName,
    status:        enums.CampaignStatus.PAUSED,
  }])
  return { success: true }
}

// ── Ativar campanha ──────────────────────────────────────────────────────────

export async function activateCampaign({ customerId, clientId, clientSecret, developerToken, refreshToken, campaignResourceName }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  await customer.campaigns.update([{
    resource_name: campaignResourceName,
    status:        enums.CampaignStatus.ENABLED,
  }])
  return { success: true }
}

// ── Escalar orçamento ────────────────────────────────────────────────────────

export async function scaleBudget({ customerId, clientId, clientSecret, developerToken, refreshToken, budgetResourceName, newBudget }) {
  const cid      = customerId.replace(/-/g, '')
  const client   = buildClient({ clientId, clientSecret, developerToken })
  const customer = getCustomer(client, cid, refreshToken)

  await customer.campaignBudgets.update([{
    resource_name: budgetResourceName,
    amount_micros: newBudget * 1_000_000,
  }])
  return { success: true }
}
