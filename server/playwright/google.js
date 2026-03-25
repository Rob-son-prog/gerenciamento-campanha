/**
 * Google Ads Manager — Automação Performance Max (2024/25)
 *
 * REGRAS PMAX:
 *  1. Performance Max — único tipo de campanha que usa todos os canais Google
 *  2. 1 campanha por etapa do funil — mesmo padrão do Meta Andromeda
 *  3. Orçamento diário no nível da campanha
 *  4. Asset Groups — criativos organizados em grupos temáticos
 *  5. Smart Bidding — Maximizar conversões (sem CPC manual)
 *  6. Google AI decide canal (Search, Display, YouTube, Shopping, Gmail, Maps)
 *  7. Criativos sobidos 1 por 1 com delay humano
 */

import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { getPage } from './browser.js'
import {
  delay, thinkingPause, microPause,
  humanClick, humanClickAndWait, humanType, humanClearAndType,
  exists, actionLog
} from './human.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SCREENSHOT_DIR = path.join(__dirname, '..', '..', 'screenshots')

const GOOGLE_ADS_URL = 'https://ads.google.com/aw/campaigns'

const CREATIVE_DELAY_MIN = 25_000
const CREATIVE_DELAY_MAX = 70_000

export const CAMPAIGN_NAME = {
  tofu: '[TOFU] PMax — Awareness',
  mofu: '[MOFU] PMax — Consideration',
  bofu: '[BOFU] PMax — Conversão',
}

// Objetivo por etapa — usado em selectCampaignGoal
const GOAL_BY_STAGE = {
  tofu: ['text=Vendas', 'text=Sales'],
  mofu: ['text=Vendas', 'text=Sales'],
  bofu: ['text=Vendas', 'text=Sales', 'text=Leads'],
}

// ── Screenshot de erro ─────────────────────────────────────────────────────

async function screenshotOnError(page, label) {
  try {
    if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    const file = path.join(SCREENSHOT_DIR, `google-${label}-${Date.now()}.png`)
    await page.screenshot({ path: file, fullPage: true })
    console.log('[Screenshot] Erro capturado:', file)
    return file
  } catch {
    return null
  }
}

// ── Verificar se campanha já existe ────────────────────────────────────────

async function campaignExists(page, name) {
  await page.goto(GOOGLE_ADS_URL, { waitUntil: 'domcontentloaded' })
  await delay(3000, 5000)

  const searchInput = '[placeholder*="Pesquisar"], [aria-label*="Search campaigns"]'
  if (await exists(page, searchInput, 5000)) {
    await humanType(page, searchInput, name)
    await delay(2000, 3000)
  }

  return await exists(page, `text=${name}`, 5000)
}

// ── Criar campanha Performance Max ─────────────────────────────────────────

export async function createCampaign({ stage, budget, creatives, onProgress }) {
  const page = await getPage()
  const logs = []
  const name = CAMPAIGN_NAME[stage]

  const log = (action, details, result = 'success') => {
    const entry = actionLog(action, details)
    logs.push(entry)
    onProgress?.({ ...entry, result })
    return entry
  }

  try {
    // ── PRÉ-VERIFICAÇÃO: campanha já existe? → adiciona criativos em vez de criar
    log('Verificando', `Checando se "${name}" já existe`)
    if (await campaignExists(page, name)) {
      log('Existente', `Campanha "${name}" já existe — adicionando criativos`)
      return await addCreativesToExisting({ campaignName: name, creatives, onProgress })
    }

    // ── PASSO 1: Navega para Google Ads ─────────────────────────────────
    log('Navegando', 'Abrindo Google Ads')
    await page.goto(GOOGLE_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    // ── PASSO 2: Clica em Nova Campanha ──────────────────────────────────
    log('Criando', 'Iniciando nova campanha PMax')
    const createBtns = ['text=Nova campanha', 'text=New campaign', '[aria-label*="New campaign"]']
    let createFound = false
    for (const btn of createBtns) {
      if (await exists(page, btn, 5000)) {
        await humanClickAndWait(page, btn, 2000)
        createFound = true
        break
      }
    }
    if (!createFound) throw new Error('Botão de nova campanha não encontrado')
    await thinkingPause()

    // ── PASSO 3: Seleciona objetivo correto para a etapa
    log('Objetivo', `Etapa ${stage}: ${GOAL_BY_STAGE[stage][0]}`)
    const goalSelected = await selectCampaignGoal(page, stage)
    if (!goalSelected) log('Aviso', 'Objetivo não encontrado — pode já estar selecionado', 'warn')
    await thinkingPause()

    // ── PASSO 4: Seleciona Performance Max
    log('PMax', 'Selecionando Performance Max')
    const pmaxSelected = await selectPerformanceMax(page)
    if (!pmaxSelected) log('Aviso', 'Performance Max não encontrado na lista', 'warn')
    await thinkingPause()

    // ── PASSO 5: Continua
    for (const btn of ['text=Continuar', 'text=Continue', 'text=Avançar']) {
      if (await exists(page, btn, 3000)) {
        await humanClickAndWait(page, btn, 2500)
        break
      }
    }
    await thinkingPause()

    // ── PASSO 6: Orçamento diário
    log('Orçamento', `R$${budget}/dia`)
    const budgetSet = await setBudget(page, budget)
    if (!budgetSet) throw new Error('Campo de orçamento não encontrado')
    await thinkingPause()

    // ── PASSO 7: Smart Bidding — Maximizar conversões
    log('Lances', 'Smart Bidding: Maximizar conversões')
    const biddingSet = await setSmartBidding(page)
    if (!biddingSet) log('Aviso', 'Maximizar conversões não encontrado — verifique se há meta de conversão configurada', 'warn')
    await thinkingPause()

    // ── PASSO 8: Nome da campanha
    log('Nome', name)
    await setCampaignName(page, name)
    await thinkingPause()

    // ── PASSO 9: Avança para Asset Group
    for (const btn of ['text=Avançar', 'text=Next', 'text=Próximo']) {
      if (await exists(page, btn, 3000)) {
        await humanClickAndWait(page, btn, 2500)
        break
      }
    }
    await thinkingPause()

    // ── PASSO 10: Preenche Asset Group com criativos
    log('Asset Group', `${creatives.length} criativo(s)`)
    await fillAssetGroup(page, name, creatives, log)

    // ── PASSO 11: Publica
    log('Publicando', 'Enviando campanha para revisão Google')
    const publishBtns = ['text=Publicar campanha', 'text=Publish campaign', 'text=Criar campanha']
    let published = false
    for (const btn of publishBtns) {
      if (await exists(page, btn, 5000)) {
        await humanClickAndWait(page, btn, 5000)
        published = true
        break
      }
    }
    if (!published) throw new Error('Botão de publicar não encontrado')
    await thinkingPause()

    log('Concluído', `Campanha PMax "${name}" criada — ${creatives.length} criativos`)
    return { success: true, campaignName: name, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'create-campaign')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Adicionar criativos a campanha existente ───────────────────────────────

export async function addCreativesToExisting({ campaignName, creatives, onProgress }) {
  const page = await getPage()
  const logs = []

  const log = (action, details, result = 'success') => {
    const entry = actionLog(action, details)
    logs.push(entry)
    onProgress?.({ ...entry, result })
    return entry
  }

  try {
    log('Navegando', 'Abrindo Google Ads')
    await page.goto(GOOGLE_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada no Google Ads`)
    await thinkingPause()

    // Navega para Asset Groups
    const assetGroupBtns = ['text=Grupos de recursos', 'text=Asset groups', '[aria-label*="Asset group"]']
    for (const btn of assetGroupBtns) {
      if (await exists(page, btn, 3000)) {
        await humanClick(page, btn)
        await delay(2000, 3000)
        break
      }
    }
    await thinkingPause()

    // Abre o primeiro asset group
    const firstGroup = page.locator('table tbody tr').first()
    if (await firstGroup.isVisible()) {
      await firstGroup.hover()
      await microPause()
      await firstGroup.click()
      await delay(2000, 3000)
    }

    log('Criativos', `Adicionando ${creatives.length} criativo(s)`)
    for (let i = 0; i < creatives.length; i++) {
      const creative = creatives[i]
      log('Subindo', `${i + 1}/${creatives.length}: ${creative.name}`)
      await uploadAsset(page, creative)

      if (i < creatives.length - 1) {
        const wait = Math.floor(Math.random() * (CREATIVE_DELAY_MAX - CREATIVE_DELAY_MIN) + CREATIVE_DELAY_MIN)
        log('Aguardando', `${Math.round(wait / 1000)}s`)
        await delay(wait, wait + 2000)
      }
    }

    // Salva
    for (const btn of ['text=Salvar', 'text=Save', 'text=Salvar grupo']) {
      if (await exists(page, btn, 3000)) {
        await humanClickAndWait(page, btn, 3000)
        break
      }
    }

    log('Concluído', `${creatives.length} criativo(s) adicionado(s)`)
    return { success: true, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'add-creatives')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Pausar criativo ─────────────────────────────────────────────────────────

export async function pauseCreative({ campaignName, adName, onProgress }) {
  const page = await getPage()
  const logs = []

  const log = (action, details, result = 'success') => {
    const entry = actionLog(action, details)
    logs.push(entry)
    onProgress?.({ ...entry, result })
    return entry
  }

  try {
    log('Navegando', 'Abrindo Google Ads')
    await page.goto(GOOGLE_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada`)
    await thinkingPause()

    // Navega para Anúncios
    const adsBtns = ['text=Anúncios', 'text=Ads', '[aria-label*="Ads"]']
    for (const btn of adsBtns) {
      if (await exists(page, btn, 3000)) {
        await humanClick(page, btn)
        await delay(2000, 3000)
        break
      }
    }

    log('Pausando', `Criativo: ${adName}`)
    const row = page.locator(`tr:has-text("${adName}")`).first()
    if (!(await row.isVisible())) throw new Error(`Criativo "${adName}" não encontrado na tabela`)
    await row.hover()
    await microPause()
    const toggle = row.locator('[role="switch"], input[type="checkbox"]').first()
    if (await toggle.isVisible()) {
      await humanClick(page, toggle)
      await thinkingPause()
    }

    log('Concluído', `"${adName}" pausado no Google`)
    return { success: true, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'pause-creative')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Escalar orçamento de campanha existente ─────────────────────────────────

export async function scaleBudget({ campaignName, newBudget, onProgress }) {
  const page = await getPage()
  const logs = []

  const log = (action, details, result = 'success') => {
    const entry = actionLog(action, details)
    logs.push(entry)
    onProgress?.({ ...entry, result })
    return entry
  }

  try {
    log('Navegando', 'Abrindo Google Ads')
    await page.goto(GOOGLE_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada`)
    await thinkingPause()

    // Abre configurações da campanha
    const settingsBtns = ['text=Configurações', 'text=Settings', '[aria-label*="Settings"]']
    let settingsFound = false
    for (const btn of settingsBtns) {
      if (await exists(page, btn, 3000)) {
        await humanClick(page, btn)
        await delay(2000, 3000)
        settingsFound = true
        break
      }
    }
    if (!settingsFound) log('Aviso', 'Aba Configurações não encontrada — tentando continuar', 'warn')
    await thinkingPause()

    log('Orçamento', `Atualizando para R$${newBudget}/dia`)
    const budgetInputs = [
      'input[aria-label*="orçamento diário"]',
      'input[aria-label*="Daily budget"]',
      'input[placeholder*="orçamento"]',
    ]
    let budgetSet = false
    for (const sel of budgetInputs) {
      if (await exists(page, sel, 3000)) {
        await humanClearAndType(page, sel, String(newBudget))
        budgetSet = true
        break
      }
    }
    if (!budgetSet) throw new Error('Campo de orçamento não encontrado')
    await thinkingPause()

    // Salva
    for (const btn of ['text=Salvar', 'text=Save']) {
      if (await exists(page, btn, 3000)) {
        await humanClickAndWait(page, btn, 3000)
        break
      }
    }

    log('Concluído', `Orçamento de "${campaignName}" → R$${newBudget}/dia`)
    return { success: true, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'scale-budget')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Helpers internos ────────────────────────────────────────────────────────

// Seleciona o objetivo correto para a etapa do funil
async function selectCampaignGoal(page, stage) {
  const selectors = GOAL_BY_STAGE[stage] || ['text=Vendas', 'text=Sales']
  for (const sel of selectors) {
    if (await exists(page, sel, 5000)) {
      await humanClick(page, sel)
      await delay(1000, 2000)
      return true
    }
  }
  return false
}

async function selectPerformanceMax(page) {
  const options = [
    'text=Performance Max',
    'text=Máximo desempenho',
    '[aria-label*="Performance Max"]',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 5000)) {
      await humanClick(page, sel)
      await delay(1000, 2000)
      return true
    }
  }
  return false
}

async function setBudget(page, budget) {
  const inputs = [
    'input[aria-label*="orçamento diário"]',
    'input[aria-label*="Daily budget"]',
    'input[placeholder*="0,00"]',
    'input[type="number"]',
  ]
  for (const sel of inputs) {
    if (await exists(page, sel, 4000)) {
      await humanClearAndType(page, sel, String(budget))
      return true
    }
  }
  return false
}

async function setSmartBidding(page) {
  const options = [
    'text=Maximizar conversões',
    'text=Maximize conversions',
    '[aria-label*="Maximize conversions"]',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClick(page, sel)
      await delay(1000, 2000)
      return true
    }
  }
  return false
}

async function setCampaignName(page, name) {
  const options = [
    'input[aria-label*="Nome da campanha"]',
    'input[aria-label*="Campaign name"]',
    'input[placeholder*="Nome da campanha"]',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClearAndType(page, sel, name)
      return
    }
  }
  console.warn('[Google] Campo de nome da campanha não encontrado')
}

async function fillAssetGroup(page, groupName, creatives, log) {
  // Nome do asset group
  const nameInputs = [
    'input[aria-label*="Nome do grupo"]',
    'input[aria-label*="Asset group name"]',
  ]
  for (const sel of nameInputs) {
    if (await exists(page, sel, 3000)) {
      await humanClearAndType(page, sel, groupName)
      break
    }
  }
  await thinkingPause()

  // Sobe cada criativo
  for (let i = 0; i < creatives.length; i++) {
    const creative = creatives[i]
    log('Subindo', `${i + 1}/${creatives.length}: ${creative.name}`)
    await uploadAsset(page, creative)

    if (i < creatives.length - 1) {
      const wait = Math.floor(Math.random() * (CREATIVE_DELAY_MAX - CREATIVE_DELAY_MIN) + CREATIVE_DELAY_MIN)
      log('Aguardando', `${Math.round(wait / 1000)}s`)
      await delay(wait, wait + 2000)
    }
  }
}

async function uploadAsset(page, creative) {
  // Imagens e vídeos têm botões de upload separados
  const isVideo = creative.type === 'video' || creative.name?.match(/\.(mp4|mov|avi|webm)$/i)
  const uploadBtns = isVideo
    ? ['text=Adicionar vídeo', 'text=Add video', '[aria-label*="Add video"]']
    : ['text=Adicionar imagem', 'text=Add image', '[aria-label*="Add image"]', 'text=Adicionar recurso']

  for (const btn of uploadBtns) {
    if (await exists(page, btn, 3000)) {
      await humanClick(page, btn)
      await delay(1500, 2500)
      break
    }
  }

  // Aguarda o input de arquivo aparecer no DOM após clicar no botão
  let fileInput = null
  for (let attempt = 0; attempt < 5; attempt++) {
    fileInput = await page.$('input[type="file"]')
    if (fileInput) break
    await delay(800, 1200)
  }

  if (!fileInput) {
    console.warn(`[Google] input[type="file"] não encontrado para "${creative.name}"`)
    return
  }

  if (!creative.localPath) {
    console.warn(`[Google] localPath não definido para "${creative.name}"`)
    return
  }

  await fileInput.setInputFiles(creative.localPath)
  await delay(4000, 8000) // aguarda upload + processamento Google

  // Confirma
  for (const confirm of ['text=Salvar', 'text=Save', 'text=OK', 'text=Concluído']) {
    if (await exists(page, confirm, 5000)) {
      await humanClick(page, confirm)
      break
    }
  }
  await delay(1000, 2000)
}

// Encontra campanha pelo nome — retorna true se encontrou
async function findAndOpenCampaign(page, name) {
  const searchInput = '[placeholder*="Pesquisar"], [aria-label*="Search campaigns"]'
  if (await exists(page, searchInput, 3000)) {
    await humanType(page, searchInput, name)
    await delay(1500, 2500)
  }
  if (await exists(page, `text=${name}`, 5000)) {
    await humanClick(page, `text=${name}`)
    await delay(2000, 3000)
    return true
  }
  return false
}
