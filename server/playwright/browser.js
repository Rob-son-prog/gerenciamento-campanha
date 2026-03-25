import { chromium } from 'playwright'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import { execSync } from 'child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Perfil dedicado para o AdsManager — separado do Chrome principal
// O usuário precisa logar na Meta uma vez neste perfil
const PROFILE_DIR = path.join(process.env.APPDATA || '', 'AdsManager', 'chrome-profile')

// Caminhos possíveis do Chrome no Windows
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
].filter(Boolean)

function findChrome() {
  return CHROME_PATHS.find(p => fs.existsSync(p)) || null
}

let context = null
let page    = null

function killStaleChromeProcesses() {
  // Mata processos Chrome que ainda seguram o perfil dedicado
  try {
    execSync(`wmic process where "name='chrome.exe' and commandline like '%AdsManager%'" delete`, { stdio: 'ignore' })
  } catch {}
}

function clearLocks() {
  // Remove arquivos de lock que travam o Chrome quando fechado de forma abrupta
  const locks = [
    path.join(PROFILE_DIR, 'Default', 'LOCK'),
    path.join(PROFILE_DIR, 'Default', 'lockfile'),
    path.join(PROFILE_DIR, 'SingletonLock'),
    path.join(PROFILE_DIR, 'SingletonCookie'),
    path.join(PROFILE_DIR, 'SingletonSocket'),
  ]
  for (const lock of locks) {
    try { if (fs.existsSync(lock)) { fs.unlinkSync(lock); console.log('[Browser] Lock removido:', lock) } } catch {}
  }
}

async function launchContext(opts = {}) {
  if (!fs.existsSync(PROFILE_DIR)) fs.mkdirSync(PROFILE_DIR, { recursive: true })
  killStaleChromeProcesses()
  clearLocks()

  const base = {
    headless:   false,
    viewport:   { width: 1280, height: 900 },
    locale:     'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
    ],
    ...opts,
  }

  // 1. Tenta executablePath direto (mais confiável no Windows)
  const chromePath = findChrome()
  if (chromePath) {
    try {
      const ctx = await chromium.launchPersistentContext(PROFILE_DIR, { ...base, executablePath: chromePath })
      console.log('[Browser] Chrome encontrado em:', chromePath)
      return ctx
    } catch (e) {
      console.log('[Browser] executablePath falhou:', e.message)
    }
  }

  // 2. Tenta channel: 'chrome'
  try {
    const ctx = await chromium.launchPersistentContext(PROFILE_DIR, { ...base, channel: 'chrome' })
    console.log('[Browser] Usando channel: chrome')
    return ctx
  } catch (e) {
    console.log('[Browser] channel:chrome falhou:', e.message)
  }

  // 3. Fallback: Chromium do Playwright
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, base)
  console.log('[Browser] Usando Chromium do Playwright')
  return ctx
}

export async function getBrowser() {
  if (context && page) return { context, page }

  context = await launchContext({ slowMo: 0 })

  // Remove o "navigator.webdriver" que frameworks detectam
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    Object.defineProperty(navigator, 'plugins',   { get: () => [1, 2, 3, 4, 5] })
  })

  page = context.pages()[0] || await context.newPage()
  return { context, page }
}

export async function getPage() {
  const { page } = await getBrowser()
  return page
}

export async function closeBrowser() {
  if (context) {
    await context.close()
    context = null
    page    = null
  }
}

export function isOpen() {
  return context !== null
}

// Abre o Chrome no modo de setup — para o usuário logar manualmente na Meta
export async function openForLogin() {
  if (context) await closeBrowser()

  try {
    context = await launchContext()
  } catch (e) {
    throw new Error(`Não foi possível abrir o navegador: ${e.message}`)
  }

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    Object.defineProperty(navigator, 'plugins',   { get: () => [1, 2, 3, 4, 5] })
  })

  page = context.pages()[0] || await context.newPage()
  await page.goto('https://www.facebook.com/login', { waitUntil: 'domcontentloaded' })
  return page
}

// Verifica se o usuário está logado na Meta
export async function checkMetaLogin() {
  if (!context || !page) return false
  try {
    const url = page.url()
    if (url.includes('/login') || url.includes('login.php')) return false
    const isLoggedIn = !(await page.$('input[name="email"]'))
    return isLoggedIn
  } catch {
    return false
  }
}

// Abre o Chrome na tela de login do Google Ads
export async function openForGoogleLogin() {
  if (context) await closeBrowser()

  try {
    context = await launchContext()
  } catch (e) {
    throw new Error(`Não foi possível abrir o navegador: ${e.message}`)
  }

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    Object.defineProperty(navigator, 'plugins',   { get: () => [1, 2, 3, 4, 5] })
  })

  page = context.pages()[0] || await context.newPage()
  await page.goto('https://ads.google.com', { waitUntil: 'domcontentloaded' })
  return page
}

// Verifica se o usuário está logado no Google Ads
export async function checkGoogleLogin() {
  if (!context || !page) return false
  try {
    const url = page.url()
    // Logado se estiver em ads.google.com e não na tela de accounts/signin
    if (url.includes('accounts.google.com') || url.includes('signin')) return false
    if (!url.includes('ads.google.com') && !url.includes('google.com/aw')) return false
    const loginForm = await page.$('input[type="email"]')
    return !loginForm
  } catch {
    return false
  }
}

export { PROFILE_DIR }
