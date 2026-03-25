/**
 * Utilitários de comportamento humano
 * Tudo que o browser faz passa por aqui — nunca ações instantâneas
 */

// Pausa aleatória entre min e max ms
export function delay(min = 600, max = 2000) {
  const ms = Math.floor(Math.random() * (max - min) + min)
  return new Promise(r => setTimeout(r, ms))
}

// Pausa longa — simula leitura ou indecisão
export function thinkingPause() {
  return delay(1500, 4000)
}

// Pausa curta — após clicar, antes de clicar
export function microPause() {
  return delay(150, 450)
}

// Digita texto letra por letra como humano
export async function humanType(page, selector, text) {
  await page.click(selector)
  await microPause()
  for (const char of text) {
    await page.type(selector, char, { delay: Math.random() * 120 + 40 })
    // ~10% de chance de pausar um pouco (pensando)
    if (Math.random() < 0.10) await delay(300, 700)
  }
  await microPause()
}

// Move o mouse até o elemento e clica (não teleporta direto)
export async function humanClick(page, selector) {
  await page.hover(selector)
  await microPause()
  await page.click(selector)
  await microPause()
}

// Clica e espera navegação/mudança na página
export async function humanClickAndWait(page, selector, waitFor = 1500) {
  await humanClick(page, selector)
  await delay(waitFor, waitFor + 1000)
}

// Scroll natural — não vai direto, vai aos poucos
export async function humanScroll(page, totalDistance = 400) {
  const steps = Math.floor(Math.random() * 4) + 3
  const perStep = totalDistance / steps
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, perStep + Math.random() * 30 - 15)
    await delay(80, 200)
  }
  await microPause()
}

// Sobe arquivo como humano — abre o seletor de arquivo e envia o path
export async function humanUploadFile(page, selector, filePath) {
  const input = await page.$(selector)
  if (input) {
    await input.setInputFiles(filePath)
    await delay(800, 1500)
  }
}

// Seleciona uma opção em dropdown
export async function humanSelect(page, selector, value) {
  await page.hover(selector)
  await microPause()
  await page.selectOption(selector, value)
  await microPause()
}

// Limpa um campo e digita novo valor
export async function humanClearAndType(page, selector, text) {
  await page.click(selector, { clickCount: 3 }) // seleciona tudo
  await microPause()
  await page.keyboard.press('Backspace')
  await microPause()
  await humanType(page, selector, text)
}

// Verifica se elemento existe sem lançar erro
export async function exists(page, selector, timeout = 3000) {
  try {
    await page.waitForSelector(selector, { timeout })
    return true
  } catch {
    return false
  }
}

// Log de ação com timestamp
export function actionLog(action, details = '') {
  const time = new Date().toLocaleTimeString('pt-BR')
  console.log(`[${time}] 🤖 ${action}${details ? ' — ' + details : ''}`)
  return { timestamp: new Date().toISOString(), action, details }
}
