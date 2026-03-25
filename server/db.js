import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const uploadsDir    = path.join(__dirname, 'uploads')
export const thumbnailsDir = path.join(__dirname, 'thumbnails')

const adapter  = new JSONFile(path.join(__dirname, 'adsmanager.json'))
const DEFAULT_SETTINGS = {
  meta:   { appId: '', appSecret: '', accessToken: '', adAccountId: '' },
  google: { clientId: '', clientSecret: '', developerToken: '', customerId: '', refreshToken: '' },
  claude: { apiKey: '' },
}

const DEFAULT_CRON = {
  enabled:   false,
  hour:      9,        // hora do dia para rodar (9am)
  lastRun:   null,
  nextRun:   null,
  cycleLog:  [],       // histórico de ciclos completos
}

export const db = new Low(adapter, { files: [], campaigns: [], settings: DEFAULT_SETTINGS, automationLog: [], metrics: [], alerts: [], cron: DEFAULT_CRON, board: [] })

export async function initDb() {
  if (!fs.existsSync(uploadsDir))    fs.mkdirSync(uploadsDir,    { recursive: true })
  if (!fs.existsSync(thumbnailsDir)) fs.mkdirSync(thumbnailsDir, { recursive: true })
  await db.read()
  db.data.files          ??= []
  db.data.campaigns      ??= []
  db.data.settings       ??= DEFAULT_SETTINGS
  db.data.automationLog  ??= []
  db.data.metrics        ??= []
  db.data.alerts         ??= []
  db.data.cron           ??= DEFAULT_CRON
  db.data.sentCreatives  ??= []
  db.data.board          ??= []
  await db.write()
}
