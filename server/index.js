import express from 'express'
import cors from 'cors'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { db, uploadsDir, thumbnailsDir, initDb } from './db.js'
import { runCycle, pauseBadCreative, scaleCampaignBudget, syncMetrics, cleanupDeleted, getStatus, addProgressListener, removeProgressListener, emit } from './automation.js'
import { openForLogin, checkMetaLogin, openForGoogleLogin, checkGoogleLogin, closeBrowser, isOpen, PROFILE_DIR } from './playwright/browser.js'
import { runFatigueAnalysis, getCreativeHealth } from './analytics.js'
import { startCron, stopCron, getCronStatus, runNow } from './cron.js'
import { runAdvisor } from './advisor.js'
import { processChat } from './chat.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = express()
app.use(cors())
app.use(express.json())
app.use('/uploads',    express.static(uploadsDir))
app.use('/thumbnails', express.static(thumbnailsDir))

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename:    (_req, file,  cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9)
    cb(null, unique + '-' + file.originalname)
  },
})
const upload = multer({ storage })

let nextId = () => Date.now()

// ── Files ──────────────────────────────────────────────────────────────────

app.get('/api/files/:platform/:stage/:type', async (req, res) => {
  await db.read()
  const { platform, stage, type } = req.params
  const files = db.data.files.filter(
    f => f.platform === platform && f.stage === stage && f.type === type
  )
  res.json(files)
})

app.post('/api/files/:platform/:stage/:type', upload.single('file'), async (req, res) => {
  await db.read()
  const { platform, stage } = req.params
  const { originalname, size, filename } = req.file

  // Detecta tipo real pelo nome do arquivo — nunca deixa mp4 como "text"
  const videoExts = ['.mp4', '.mov', '.avi', '.webm', '.mkv']
  const ext = '.' + originalname.split('.').pop().toLowerCase()
  const type = videoExts.includes(ext) ? 'video' : 'text'

  const record = { id: nextId(), platform, stage, type, name: originalname, size, path: filename, uploaded: false, created_at: new Date().toISOString() }
  db.data.files.push(record)
  await db.write()
  res.json(record)
})

// Atualiza descrição ou análise de um criativo
app.patch('/api/files/:id', async (req, res) => {
  await db.read()
  const id  = Number(req.params.id)
  const idx = db.data.files.findIndex(f => f.id === id)
  if (idx >= 0) {
    const allowed = ['description', 'primaryText', 'headline', 'analysis', 'uploaded', 'uploadedAt', 'metaAdId']
    allowed.forEach(k => { if (req.body[k] !== undefined) db.data.files[idx][k] = req.body[k] })
    await db.write()
    res.json(db.data.files[idx])
  } else {
    res.status(404).json({ error: 'File not found' })
  }
})

app.delete('/api/files/:id', async (req, res) => {
  await db.read()
  const id  = Number(req.params.id)
  const row = db.data.files.find(f => f.id === id)
  if (row) {
    const filePath = path.join(uploadsDir, row.path)
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
    db.data.files = db.data.files.filter(f => f.id !== id)
    await db.write()
  }
  res.json({ ok: true })
})

// ── Campaigns ──────────────────────────────────────────────────────────────

app.get('/api/campaigns', async (req, res) => {
  await db.read()
  let list = db.data.campaigns
  if (req.query.platform) list = list.filter(c => c.platform === req.query.platform)
  if (req.query.stage)    list = list.filter(c => c.stage    === req.query.stage)
  res.json(list)
})

app.post('/api/campaigns', async (req, res) => {
  await db.read()
  const { name, platform, stage, objective, budget } = req.body
  const record = { id: nextId(), name, platform, stage, objective, budget, status: 'active', created_at: new Date().toISOString() }
  db.data.campaigns.push(record)
  await db.write()
  res.json(record)
})

app.patch('/api/campaigns/:id', async (req, res) => {
  await db.read()
  const id = Number(req.params.id)
  const c  = db.data.campaigns.find(c => c.id === id)
  if (c) { Object.assign(c, req.body); await db.write() }
  res.json({ ok: true })
})

app.delete('/api/campaigns/:id', async (req, res) => {
  await db.read()
  const id = Number(req.params.id)
  db.data.campaigns = db.data.campaigns.filter(c => c.id !== id)
  await db.write()
  res.json({ ok: true })
})

// ── Board do Gestor (Claude escreve, Robson executa) ───────────────────────

app.get('/api/board', async (_req, res) => {
  await db.read()
  res.json(db.data.board || [])
})

app.post('/api/board', async (req, res) => {
  await db.read()
  db.data.board ??= []
  const { title, description, priority = 'normal', type = 'task' } = req.body
  const item = {
    id:          Date.now(),
    title,
    description,
    priority,    // 'urgent' | 'normal' | 'info'
    type,        // 'task' | 'alert' | 'insight'
    status:      'pending',  // 'pending' | 'done' | 'skipped'
    createdAt:   new Date().toISOString(),
    doneAt:      null,
  }
  db.data.board.unshift(item)
  db.data.board = db.data.board.slice(0, 50)
  await db.write()
  res.json(item)
})

app.patch('/api/board/:id', async (req, res) => {
  await db.read()
  const id  = Number(req.params.id)
  const idx = (db.data.board || []).findIndex(i => i.id === id)
  if (idx >= 0) {
    Object.assign(db.data.board[idx], req.body)
    if (req.body.status === 'done') db.data.board[idx].doneAt = new Date().toISOString()
    await db.write()
    res.json(db.data.board[idx])
    // Quando usuário conclui um passo, o advisor avança para o próximo
    if (req.body.status === 'done') {
      try { await runAdvisor() } catch {}
    }
  } else {
    res.status(404).json({ error: 'Item not found' })
  }
})

app.delete('/api/board/:id', async (req, res) => {
  await db.read()
  db.data.board = (db.data.board || []).filter(i => i.id !== Number(req.params.id))
  await db.write()
  res.json({ ok: true })
})

// ── Sent Creatives ─────────────────────────────────────────────────────────

app.get('/api/creatives', async (req, res) => {
  await db.read()
  let list = db.data.sentCreatives || []
  if (req.query.platform) list = list.filter(c => c.platform === req.query.platform)
  if (req.query.stage)    list = list.filter(c => c.stage    === req.query.stage)
  if (req.query.status)   list = list.filter(c => c.status   === req.query.status)
  res.json(list)
})

app.patch('/api/creatives/:id', async (req, res) => {
  await db.read()
  db.data.sentCreatives ??= []
  const id  = Number(req.params.id)
  const idx = db.data.sentCreatives.findIndex(c => c.id === id)
  if (idx >= 0) {
    Object.assign(db.data.sentCreatives[idx], req.body)
    await db.write()
    res.json(db.data.sentCreatives[idx])
  } else {
    res.status(404).json({ error: 'Creative not found' })
  }
})

app.delete('/api/creatives/:id', async (req, res) => {
  await db.read()
  const id = Number(req.params.id)
  // Remove também thumbnail local se existir
  const sc = (db.data.sentCreatives || []).find(c => c.id === id)
  if (sc?.thumbPath) {
    try { fs.unlinkSync(path.join(thumbnailsDir, sc.thumbPath)) } catch {}
  }
  db.data.sentCreatives = (db.data.sentCreatives || []).filter(c => c.id !== id)
  await db.write()
  res.json({ ok: true })
})

// ── Settings ───────────────────────────────────────────────────────────────

app.get('/api/settings', async (_req, res) => {
  await db.read()
  res.json(db.data.settings)
})

app.post('/api/settings', async (req, res) => {
  await db.read()
  const { platform, values } = req.body          // platform: 'meta' | 'google' | 'claude'
  const trimmed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
  db.data.settings[platform] = { ...db.data.settings[platform], ...trimmed }
  await db.write()
  res.json({ ok: true })
})

// ── Metrics ────────────────────────────────────────────────────────────────

// Salva métricas de um criativo (virá da Meta API futuramente, por enquanto manual)
app.post('/api/metrics', async (req, res) => {
  await db.read()
  const { fileId, date, ctr, cpm, frequency, impressions, clicks, spend } = req.body
  const record = { id: Date.now(), fileId, date, ctr, cpm, frequency, impressions, clicks, spend }
  db.data.metrics.push(record)
  await db.write()

  // Roda análise de fadiga automaticamente após salvar métricas
  const newAlerts = await runFatigueAnalysis()
  res.json({ record, newAlerts })
})

app.get('/api/metrics/:fileId', async (req, res) => {
  await db.read()
  const metrics = db.data.metrics
    .filter(m => m.fileId === Number(req.params.fileId))
    .sort((a, b) => new Date(a.date) - new Date(b.date))
  res.json(metrics)
})

// ── Alerts ─────────────────────────────────────────────────────────────────

app.get('/api/alerts', async (_req, res) => {
  await db.read()
  res.json((db.data.alerts || []).filter(a => !a.resolved))
})

app.post('/api/alerts/:id/resolve', async (req, res) => {
  await db.read()
  const alert = db.data.alerts.find(a => a.id == req.params.id)
  if (alert) { alert.resolved = true; alert.resolvedAt = new Date().toISOString() }
  await db.write()
  res.json({ ok: true })
})

app.post('/api/analytics/run', async (_req, res) => {
  const newAlerts = await runFatigueAnalysis()
  res.json({ newAlerts, count: newAlerts.length })
})

// ── Relatório completo — para Claude ler e analisar ────────────────────────

app.get('/api/report', async (_req, res) => {
  await db.read()
  const today    = new Date().toISOString().slice(0, 10)
  const metrics  = db.data.metrics  || []
  const alerts   = db.data.alerts   || []
  const files    = db.data.files    || []
  const campaigns = db.data.campaigns || []

  const report = {
    generatedAt: new Date().toISOString(),
    campaigns: campaigns.map(c => {
      const history = metrics
        .filter(m => m.campaignId === c.id)
        .sort((a, b) => new Date(a.date) - new Date(b.date))
      const pending = files.filter(f => f.platform === c.platform && f.stage === c.stage && !f.uploaded)
      const campAlerts = alerts.filter(a => a.campaignId === c.id && !a.resolved)
      const daysActive = Math.floor((Date.now() - new Date(c.created_at)) / 86400000)

      return {
        id:              c.id,
        name:            c.name,
        platform:        c.platform,
        stage:           c.stage,
        budget:          c.budget,
        status:          c.status,
        daysActive,
        latestCTR:       c.latestCTR   ?? null,
        latestCPM:       c.latestCPM   ?? null,
        totalSpend:      c.totalSpend  ?? null,
        impressions:     c.impressions ?? null,
        lastSync:        c.lastSync    ?? null,
        needsCreatives:  c.needsCreatives ?? false,
        analysis:        c.analysis    ?? null,
        pendingCreatives: pending.length,
        alerts:          campAlerts.map(a => ({ reasons: a.reasons, latestMetrics: a.latestMetrics })),
        metricsHistory:  history,
      }
    }),
    pendingByStage: {
      meta: {
        tofu: files.filter(f => f.platform === 'meta' && f.stage === 'tofu' && !f.uploaded).length,
        mofu: files.filter(f => f.platform === 'meta' && f.stage === 'mofu' && !f.uploaded).length,
        bofu: files.filter(f => f.platform === 'meta' && f.stage === 'bofu' && !f.uploaded).length,
      },
      google: {
        tofu: files.filter(f => f.platform === 'google' && f.stage === 'tofu' && !f.uploaded).length,
        mofu: files.filter(f => f.platform === 'google' && f.stage === 'mofu' && !f.uploaded).length,
        bofu: files.filter(f => f.platform === 'google' && f.stage === 'bofu' && !f.uploaded).length,
      },
    },
    activeAlerts: alerts.filter(a => !a.resolved),
    cronStatus:   db.data.cron,
  }

  res.json(report)
})

// ── Google OAuth ────────────────────────────────────────────────────────────

const GOOGLE_OAUTH_REDIRECT = 'http://localhost:3001/api/google/oauth/callback'
const GOOGLE_OAUTH_SCOPE    = 'https://www.googleapis.com/auth/adwords'

// Inicia o fluxo — abre o browser na URL de autorização Google
app.post('/api/google/oauth/start', async (_req, res) => {
  await db.read()
  const { clientId } = db.data.settings?.google || {}
  if (!clientId) return res.status(400).json({ error: 'Client ID não configurado' })

  const params = new URLSearchParams({
    client_id:     clientId,
    redirect_uri:  GOOGLE_OAUTH_REDIRECT,
    response_type: 'code',
    scope:         GOOGLE_OAUTH_SCOPE,
    access_type:   'offline',
    prompt:        'consent',
  })
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params}`

  res.json({ ok: true, authUrl })
})

// Callback — Google redireciona aqui com o código
app.get('/api/google/oauth/callback', async (req, res) => {
  const { code, error } = req.query
  if (error) return res.send(`<h2>Erro: ${error}</h2>`)
  if (!code)  return res.send('<h2>Código não recebido</h2>')

  await db.read()
  const { clientId, clientSecret } = db.data.settings?.google || {}

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id:     clientId,
        client_secret: clientSecret,
        redirect_uri:  GOOGLE_OAUTH_REDIRECT,
        grant_type:    'authorization_code',
      }),
    })
    const tokens = await tokenRes.json()

    if (tokens.error) return res.send(`<h2>Erro ao trocar código: ${tokens.error_description || tokens.error}</h2>`)

    // Salva refresh token no banco
    db.data.settings.google.refreshToken = tokens.refresh_token
    await db.write()

    res.send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:60px;background:#0d1117;color:#fff">
        <h2 style="color:#22c55e">Google Ads conectado!</h2>
        <p style="color:#aaa">Refresh Token salvo. Pode fechar esta janela.</p>
        <script>setTimeout(()=>window.close(),3000)</script>
      </body></html>
    `)
  } catch (err) {
    res.send(`<h2>Erro: ${err.message}</h2>`)
  }
})

// Status da conexão Google OAuth
app.get('/api/google/oauth/status', async (_req, res) => {
  await db.read()
  const g = db.data.settings?.google || {}
  res.json({
    connected:   !!(g.refreshToken && g.clientId && g.clientSecret && g.developerToken && g.customerId),
    hasToken:    !!g.refreshToken,
    hasClientId: !!g.clientId,
  })
})

// ── Browser Setup ──────────────────────────────────────────────────────────

// Abre o Chrome para o usuário logar na Meta
app.post('/api/browser/open-login', async (_req, res) => {
  try {
    await openForLogin()
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Verifica se já está logado (Meta ou Google)
app.get('/api/browser/check-login', async (req, res) => {
  const platform  = req.query.platform || 'meta'
  const loggedIn  = platform === 'google' ? await checkGoogleLogin() : await checkMetaLogin()
  const browserOn = isOpen()
  res.json({ loggedIn, browserOpen: browserOn, profileDir: PROFILE_DIR })
})

// Abre Chrome para login no Google Ads
app.post('/api/browser/open-google-login', async (_req, res) => {
  try {
    await openForGoogleLogin()
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Fecha o Chrome após confirmar login
app.post('/api/browser/close', async (_req, res) => {
  await closeBrowser()
  res.json({ ok: true })
})

// ── Automation ─────────────────────────────────────────────────────────────

// Status atual
app.get('/api/automation/status', (_req, res) => {
  res.json(getStatus())
})

// Log de ações
app.get('/api/automation/log', async (_req, res) => {
  await db.read()
  res.json(db.data.automationLog || [])
})

// Sync métricas da Meta API → banco local
app.post('/api/automation/sync-metrics', async (_req, res) => {
  try {
    await syncMetrics()
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Cleanup imediato — remove campanhas/criativos deletados na Meta
app.post('/api/automation/cleanup', async (_req, res) => {
  try {
    const result = await cleanupDeleted()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Dispara ciclo de automação
app.post('/api/automation/run', async (req, res) => {
  const { platform = 'meta', stage = 'tofu', budget = 20 } = req.body
  // Responde imediatamente — automação roda em background
  res.json({ ok: true, message: 'Automação iniciada' })
  runCycle({ platform, stage, budget })
})

// Pausa criativo específico
app.post('/api/automation/pause', async (req, res) => {
  const { campaignName, adName, platform = 'meta' } = req.body
  const result = await pauseBadCreative({ campaignName, adName, platform })
  res.json(result)
})

// Escala orçamento de campanha
app.post('/api/automation/scale', async (req, res) => {
  const { campaignName, newBudget, platform = 'meta' } = req.body
  const result = await scaleCampaignBudget({ campaignName, newBudget, platform })
  res.json(result)
})

// SSE — stream de progresso em tempo real para o frontend
app.get('/api/automation/progress', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
  addProgressListener(send)
  req.on('close', () => removeProgressListener(send))
})

// ── Cron ───────────────────────────────────────────────────────────────────

app.get('/api/cron/status', async (_req, res) => {
  res.json(await getCronStatus())
})

app.post('/api/cron/start', async (req, res) => {
  const { hour } = req.body
  if (hour !== undefined) {
    await db.read()
    db.data.cron.hour = Number(hour)
    await db.write()
  }
  res.json(await startCron())
})

app.post('/api/cron/stop', async (_req, res) => {
  res.json(await stopCron())
})

app.post('/api/cron/run-now', async (_req, res) => {
  res.json({ ok: true, message: 'Ciclo manual iniciado' })
  runNow()
})

// ── Chat ───────────────────────────────────────────────────────────────────

app.get('/api/chat/history', async (_req, res) => {
  await db.read()
  res.json(db.data.chatHistory || [])
})

app.post('/api/chat', async (req, res) => {
  const { message, history } = req.body
  await db.read()
  const apiKey = db.data.settings?.claude?.apiKey || ''
  const result = await processChat({ message, history, apiKey })
  res.json(result)
})

app.post('/api/advisor/run', async (_req, res) => {
  try {
    const item = await runAdvisor()
    res.json({ ok: true, item })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── Start ──────────────────────────────────────────────────────────────────

await initDb()

// Restaura cron se estava ativo antes de reiniciar
if (db.data.cron?.enabled) {
  await startCron()
  console.log('[CRON] Restaurado automaticamente')
}

app.listen(3001, async () => {
  console.log('AdsManager API → http://localhost:3001')

  // Sync inicial de métricas ao subir o servidor
  try {
    await syncMetrics()
    console.log('[SYNC] Métricas atualizadas na inicialização')
  } catch (err) {
    console.warn('[SYNC] Falhou na inicialização:', err.message)
  }

  // Popula o board com o próximo passo ao iniciar
  try {
    await runAdvisor()
    console.log('[ADVISOR] Passo inicial escrito no board')
  } catch (err) {
    console.warn('[ADVISOR] Falhou na inicialização:', err.message)
  }

  // Cleanup automático a cada 5 minutos — remove deletados na Meta
  setInterval(async () => {
    try {
      const r = await cleanupDeleted()
      if (r.removed > 0) console.log(`[CLEANUP] ${r.removed} item(s) removido(s) automaticamente`)
    } catch (err) {
      console.warn('[CLEANUP] Erro no cleanup automático:', err.message)
    }
  }, 5 * 60 * 1000)

  // Sync automático a cada 30 minutos (independente do cron diário)
  setInterval(async () => {
    try {
      await syncMetrics()
      console.log('[SYNC] Métricas atualizadas (30min)')
    } catch (err) {
      console.warn('[SYNC] Erro no sync automático:', err.message)
    }
  }, 30 * 60 * 1000)
})
