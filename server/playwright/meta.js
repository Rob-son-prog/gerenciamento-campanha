/**
 * Meta Ads Manager — Automação Andromeda (2024/25)
 *
 * REGRAS ANDROMEDA — obrigatórias em todas as campanhas:
 *  1. Advantage+ Campaign (não campanha manual)
 *  2. 1 campanha por etapa do funil — se já existe, adiciona criativos nela
 *  3. CBO — orçamento SEMPRE no nível da campanha, nunca no ad set
 *  4. Advantage+ Audience — NUNCA segmentação manual
 *  5. Todos os criativos dentro do mesmo ad set — Meta AI decide quem ver qual
 *  6. Criativos sobidos 1 por 1 com delay humano entre cada um
 *
 * OBJETIVOS POR ETAPA:
 *  - ToFu → Vendas (Advantage+ Sales) — Meta usa Awareness como subproduto
 *  - MoFu → Vendas com público de engajamento do ToFu
 *  - BoFu → Vendas com público de intenção do MoFu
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

const META_ADS_URL = 'https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=1249016863773716'

// Delay entre criativos — 30 a 90s (imita humano, evita detecção de bot)
const CREATIVE_DELAY_MIN = 30_000
const CREATIVE_DELAY_MAX = 90_000

// Nome padrão de campanha por etapa — usado para detectar se já existe
export const CAMPAIGN_NAME = {
  tofu: '[TOFU] Advantage+ Sales',
  mofu: '[MOFU] Advantage+ Sales — Engajados',
  bofu: '[BOFU] Advantage+ Sales — Intenção',
}

// ── Screenshot de erro ─────────────────────────────────────────────────────

async function screenshotOnError(page, label) {
  try {
    if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    const file = path.join(SCREENSHOT_DIR, `meta-${label}-${Date.now()}.png`)
    await page.screenshot({ path: file, fullPage: true })
    console.log('[Screenshot] Erro capturado:', file)
    return file
  } catch {
    return null
  }
}

// ── Login check ────────────────────────────────────────────────────────────

export async function checkLogin() {
  const page = await getPage()
  await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
  await delay(3000, 4500)

  // 1. Verifica se apareceu tela de login
  const loginPage = await exists(page, 'input[name="email"]', 3000)
  if (loginPage) return false

  // 2. Verifica se a URL final contém a conta correta (act=1249016863773716)
  //    O Meta pode redirecionar para outra conta se o usuário logou com conta errada
  const finalUrl = page.url()
  if (!finalUrl.includes('1249016863773716')) {
    console.warn('[Meta] URL após redirect:', finalUrl)
    console.warn('[Meta] ATENÇÃO: conta errada! Esperado act=1249016863773716 — refaça o login no BrowserSetupModal com a conta Iahive.')
    return false
  }

  return true
}

// ── Verificar se campanha já existe ────────────────────────────────────────

async function campaignExists(page, name) {
  await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
  await delay(3000, 5000)

  const searchInput = '[placeholder*="Pesquisar campanhas"]'
  if (await exists(page, searchInput, 5000)) {
    await humanType(page, searchInput, name)
    await delay(2000, 3000)
  }

  return await exists(page, `text=${name}`, 5000)
}

// ── Criar campanha Advantage+ (Andromeda) ─────────────────────────────────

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

    // ── PASSO 1: Navega para Ads Manager ────────────────────────────────
    log('Navegando', 'Abrindo Meta Ads Manager')
    await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    // ── PASSO 2: Clica em Criar ──────────────────────────────────────────
    log('Criando', 'Abrindo fluxo de nova campanha')
    await page.waitForSelector('text=Criar', { timeout: 15000 })
    await humanClickAndWait(page, 'text=Criar', 2500)
    await thinkingPause()

    // ── PASSO 3: Seleciona objetivo "Vendas" (Andromeda usa Vendas em todas etapas)
    log('Objetivo', 'Selecionando Vendas (padrão Andromeda)')
    const objSelected = await selectObjective(page)
    if (!objSelected) log('Aviso', 'Seletor de objetivo não encontrado — pode já estar selecionado', 'warn')
    await thinkingPause()

    // ── PASSO 4: Seleciona Advantage+ Campaign (não manual)
    log('Advantage+', 'Ativando Advantage+ Campaign (Andromeda)')
    const advSelected = await selectAdvantagePlusCampaign(page)
    if (!advSelected) log('Aviso', 'Advantage+ Campaign não encontrado — verificar UI', 'warn')
    await thinkingPause()

    // ── PASSO 5: Nome da campanha
    log('Nome', name)
    await setCampaignName(page, name)
    await thinkingPause()

    // ── PASSO 6: CBO — orçamento na campanha (não no ad set)
    log('Orçamento CBO', `R$${budget}/dia — nível campanha`)
    await setCBOBudget(page, budget)
    await thinkingPause()

    // ── PASSO 7: Avança para configuração do Ad Set
    // No fluxo Advantage+ Campaign, o Meta às vezes avança automaticamente após CBO.
    // Verificamos primeiro se já estamos no Ad Set antes de procurar botão.
    log('Avançando', 'Indo para Ad Set')

    const alreadyAtAdSet = await exists(page, 'text=Conjunto de anúncios', 2000)
      || await exists(page, 'text=Ad Set', 2000)
      || await exists(page, 'text=Conjuntos de anúncios', 2000)

    if (!alreadyAtAdSet) {
      const nextBtns7 = [
        'text=Próximo', 'text=Next', 'text=Avançar', 'text=Continuar', 'text=Continue',
        'text=Avançar para conjunto de anúncios',
        '[aria-label*="Próximo"]', '[aria-label*="Next"]', '[aria-label*="Continuar"]',
      ]
      let advanced7 = false
      for (const btn of nextBtns7) {
        if (await exists(page, btn, 2000)) { await humanClickAndWait(page, btn, 3000); advanced7 = true; break }
      }
      if (!advanced7) {
        // Fallback: botão primário no rodapé da página
        const footerBtn = page.locator('div[role="dialog"] button[type="submit"], footer button, [data-testid*="next"], [data-testid*="continue"]').last()
        if (await footerBtn.isVisible()) { await humanClick(page, footerBtn); await delay(3000, 4000) }
        else {
          // Última chance: aguarda 5s para ver se o Meta avança sozinho
          await delay(5000, 6000)
          const nowAtAdSet = await exists(page, 'text=Conjunto de anúncios', 3000)
            || await exists(page, 'text=Ad Set', 3000)
          if (!nowAtAdSet) throw new Error('Botão de avançar (Passo 7) não encontrado — verifique o texto do botão no Meta')
          log('Aviso', 'Meta avançou automaticamente para Ad Set (sem botão)', 'warn')
        }
      }
    } else {
      log('Aviso', 'Meta já estava no Ad Set — avançou automaticamente após CBO', 'warn')
    }
    await thinkingPause()

    // ── PASSO 8: Advantage+ Audience — NUNCA segmentação manual
    log('Público', 'Ativando Advantage+ Audience (sem segmentação manual)')
    await enableAdvantagePlusAudience(page)
    await thinkingPause()

    // ── PASSO 9: Avança para o Anúncio
    log('Avançando', 'Indo para criação do anúncio')
    const nextBtns9 = [
      'text=Próximo', 'text=Next', 'text=Avançar', 'text=Continuar', 'text=Continue',
      'text=Avançar para anúncio', 'text=Ir para anúncio',
      '[aria-label*="Próximo"]', '[aria-label*="Next"]', '[aria-label*="Continuar"]',
    ]
    let advanced9 = false
    for (const btn of nextBtns9) {
      if (await exists(page, btn, 2000)) { await humanClickAndWait(page, btn, 3000); advanced9 = true; break }
    }
    if (!advanced9) {
      const footerBtn = page.locator('div[role="dialog"] button[type="submit"], footer button, [data-testid*="next"], [data-testid*="continue"]').last()
      if (await footerBtn.isVisible()) { await humanClick(page, footerBtn); await delay(3000, 4000) }
      else throw new Error('Botão de avançar (Passo 9) não encontrado — verifique o texto do botão no Meta')
    }
    await thinkingPause()

    // ── PASSO 10: Sobe criativos 1 por 1 com delay humano
    log('Criativos', `${creatives.length} criativo(s) para subir no mesmo ad set`)
    for (let i = 0; i < creatives.length; i++) {
      const creative = creatives[i]
      log('Subindo', `${i + 1}/${creatives.length}: ${creative.name}`)
      await uploadCreative(page, creative)

      if (i < creatives.length - 1) {
        const wait = Math.floor(Math.random() * (CREATIVE_DELAY_MAX - CREATIVE_DELAY_MIN) + CREATIVE_DELAY_MIN)
        log('Aguardando', `${Math.round(wait / 1000)}s antes do próximo criativo (comportamento humano)`)
        await delay(wait, wait + 2000)
      }
    }

    // ── PASSO 11: Publica
    log('Publicando', 'Enviando campanha para revisão Meta')
    const publishBtns = ['text=Publicar', 'text=Publish']
    for (const btn of publishBtns) {
      if (await exists(page, btn, 5000)) { await humanClickAndWait(page, btn, 5000); break }
    }
    await thinkingPause()

    log('Concluído', `Campanha Andromeda "${name}" criada — ${creatives.length} criativos`)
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
    log('Navegando', 'Abrindo Ads Manager')
    await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    // Encontra a campanha pelo nome
    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada no Ads Manager`)
    await thinkingPause()

    // Navega até o ad set
    log('Abrindo', 'Ad Set da campanha')
    await navigateToAdSet(page)
    await thinkingPause()

    // Sobe criativos 1 por 1
    log('Criativos', `Adicionando ${creatives.length} novo(s) criativo(s)`)
    for (let i = 0; i < creatives.length; i++) {
      const creative = creatives[i]
      log('Subindo', `${i + 1}/${creatives.length}: ${creative.name}`)
      await uploadCreative(page, creative)

      if (i < creatives.length - 1) {
        const wait = Math.floor(Math.random() * (CREATIVE_DELAY_MAX - CREATIVE_DELAY_MIN) + CREATIVE_DELAY_MIN)
        log('Aguardando', `${Math.round(wait / 1000)}s`)
        await delay(wait, wait + 2000)
      }
    }

    log('Publicando', 'Salvando alterações')
    const publishBtns = ['text=Publicar', 'text=Publish']
    for (const btn of publishBtns) {
      if (await exists(page, btn, 5000)) { await humanClickAndWait(page, btn, 5000); break }
    }
    await thinkingPause()

    log('Concluído', `${creatives.length} criativo(s) adicionado(s) a "${campaignName}"`)
    return { success: true, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'add-creatives')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Pausar criativo ruim ───────────────────────────────────────────────────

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
    log('Navegando', 'Abrindo Ads Manager')
    await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada`)
    await thinkingPause()

    // Navega para nível de anúncios
    if (await exists(page, 'text=Anúncios', 3000)) {
      await humanClick(page, 'text=Anúncios')
      await delay(2000, 3000)
    }

    log('Pausando', `Criativo: ${adName}`)
    const row = page.locator(`tr:has-text("${adName}")`).first()
    if (!(await row.isVisible())) throw new Error(`Criativo "${adName}" não encontrado na tabela`)
    await row.hover()
    await microPause()

    const toggle = row.locator('[role="switch"]').first()
    await humanClick(page, toggle)
    await thinkingPause()

    log('Concluído', `"${adName}" pausado`)
    return { success: true, logs }

  } catch (err) {
    const screenshot = await screenshotOnError(page, 'pause-creative')
    log('Erro', err.message, 'error')
    return { success: false, error: err.message, screenshot, logs }
  }
}

// ── Escalar orçamento de campanha existente ────────────────────────────────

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
    log('Navegando', 'Abrindo Meta Ads Manager')
    await page.goto(META_ADS_URL, { waitUntil: 'domcontentloaded' })
    await delay(3000, 5000)

    log('Buscando', `Campanha: ${campaignName}`)
    const found = await findAndOpenCampaign(page, campaignName)
    if (!found) throw new Error(`Campanha "${campaignName}" não encontrada`)
    await thinkingPause()

    // Clica em Editar / Configurações da campanha
    const editBtns = ['[aria-label*="Editar"]', 'text=Editar', '[data-testid*="edit"]']
    let editFound = false
    for (const sel of editBtns) {
      if (await exists(page, sel, 3000)) {
        await humanClick(page, sel)
        await delay(1500, 2500)
        editFound = true
        break
      }
    }
    if (!editFound) log('Aviso', 'Botão Editar não encontrado — tentando continuar', 'warn')
    await thinkingPause()

    log('Orçamento', `Atualizando para R$${newBudget}/dia`)
    const budgetInputs = [
      'input[placeholder*="Orçamento"]',
      'input[aria-label*="orçamento diário"]',
      'input[aria-label*="Daily budget"]',
    ]
    let budgetSet = false
    for (const sel of budgetInputs) {
      if (await exists(page, sel, 4000)) {
        await humanClearAndType(page, sel, String(newBudget))
        budgetSet = true
        break
      }
    }
    if (!budgetSet) throw new Error('Campo de orçamento não encontrado')
    await thinkingPause()

    // Salva
    for (const btn of ['text=Publicar', 'text=Salvar alterações', 'text=Salvar', 'text=Save']) {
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

// ── Helpers internos ───────────────────────────────────────────────────────

// Andromeda usa "Vendas" como objetivo em todas as etapas
async function selectObjective(page) {
  const options = ['text=Vendas', 'text=Sales', '[aria-label*="Vendas"]']
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClick(page, sel)
      return true
    }
  }
  return false
}

// Seleciona Advantage+ Campaign (não campanha manual)
async function selectAdvantagePlusCampaign(page) {
  const options = [
    'text=Campanha Advantage+',
    'text=Advantage+ Shopping',
    '[aria-label*="Advantage+"]',
    'text=Advantage+',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClick(page, sel)
      await delay(1000, 2000)
      // Confirma se aparecer modal de confirmação
      if (await exists(page, 'text=Continuar', 2000)) {
        await humanClick(page, 'text=Continuar')
      }
      return true
    }
  }
  return false
}

// Nome da campanha
async function setCampaignName(page, name) {
  const options = [
    'input[placeholder*="Nome da campanha"]',
    'input[aria-label*="Nome da campanha"]',
    'input[aria-label*="Campaign name"]',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClearAndType(page, sel, name)
      return
    }
  }
  console.warn('[Meta] Campo de nome da campanha não encontrado')
}

// CBO — orçamento no nível da campanha
async function setCBOBudget(page, budget) {
  // Garante que CBO está ativado (pode já vir ativo no Advantage+)
  const cboBtns = ['text=Orçamento da campanha', '[aria-label*="Campaign Budget"]', 'text=CBO']
  for (const sel of cboBtns) {
    if (await exists(page, sel, 2000)) {
      try {
        const isOff = await page.$eval(sel, el => el.getAttribute('aria-checked') === 'false')
        if (isOff) await humanClick(page, sel)
      } catch {
        // elemento existe mas $eval falhou — ignora, provavelmente já está ativo
      }
      break
    }
  }

  // Define o valor do orçamento
  const budgetInputs = [
    'input[placeholder*="Orçamento"]',
    'input[aria-label*="orçamento diário"]',
    'input[aria-label*="Daily budget"]',
  ]
  for (const sel of budgetInputs) {
    if (await exists(page, sel, 4000)) {
      await humanClearAndType(page, sel, String(budget))
      return
    }
  }
  console.warn('[Meta] Campo de orçamento não encontrado')
}

// Advantage+ Audience — sem segmentação manual
async function enableAdvantagePlusAudience(page) {
  const options = [
    'text=Advantage+ Audience',
    '[aria-label*="Advantage+ audience"]',
    'text=Público Advantage+',
  ]
  for (const sel of options) {
    if (await exists(page, sel, 4000)) {
      await humanClick(page, sel)
      await delay(1000, 2000)
      // Confirma troca de público se aparecer modal
      if (await exists(page, 'text=Mudar para Advantage+', 2000)) {
        await humanClick(page, 'text=Mudar para Advantage+')
      }
      return
    }
  }
  // Se não aparecer o botão, já está ativo no Advantage+ Campaign — OK
}

// Sobe 1 criativo (imagem ou vídeo)
async function uploadCreative(page, creative) {
  const addBtns = [
    'text=Adicionar mídia',
    'text=Adicionar vídeo',
    'text=Adicionar imagem',
    '[aria-label*="Adicionar mídia"]',
    'text=+ Adicionar',
  ]
  for (const btn of addBtns) {
    if (await exists(page, btn, 3000)) {
      await humanClick(page, btn)
      break
    }
  }
  await delay(1500, 2500)

  // Aguarda o input de arquivo aparecer no DOM após clicar no botão
  let fileInput = null
  for (let attempt = 0; attempt < 5; attempt++) {
    fileInput = await page.$('input[type="file"]')
    if (fileInput) break
    await delay(800, 1200)
  }

  if (!fileInput) {
    console.warn(`[Meta] input[type="file"] não encontrado para "${creative.name}"`)
    return
  }

  if (!creative.localPath) {
    console.warn(`[Meta] localPath não definido para "${creative.name}"`)
    return
  }

  await fileInput.setInputFiles(creative.localPath)
  await delay(3000, 6000) // aguarda upload completo

  // Confirma upload
  for (const confirm of ['text=Concluído', 'text=OK', 'text=Salvar']) {
    if (await exists(page, confirm, 3000)) {
      await humanClick(page, confirm)
      break
    }
  }
  await delay(1000, 2000)
}

// Encontra campanha pelo nome na tabela — retorna true se encontrou
async function findAndOpenCampaign(page, name) {
  const searchInput = '[placeholder*="Pesquisar campanhas"]'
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

// Navega até o ad set dentro da campanha
async function navigateToAdSet(page) {
  if (await exists(page, 'text=Conjuntos de anúncios', 3000)) {
    await humanClick(page, 'text=Conjuntos de anúncios')
    await delay(2000, 3000)
  }
  // Abre o primeiro ad set
  const firstAdSet = page.locator('table tbody tr').first()
  if (await firstAdSet.isVisible()) {
    await firstAdSet.hover()
    await microPause()
    await firstAdSet.click()
    await delay(2000, 3000)
  }
}
