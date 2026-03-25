/**
 * Cria uma conta de teste do Google Ads sob o MCC
 * Rode: node scripts/create-test-account.js
 */

import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const adapter   = new JSONFile(path.join(__dirname, '../server/adsmanager.json'))
const db        = new Low(adapter, {})

await db.read()
const g = db.data.settings?.google || {}

async function getAccessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:     g.clientId,
      client_secret: g.clientSecret,
      refresh_token: g.refreshToken,
      grant_type:    'refresh_token',
    }),
  })
  const data = await res.json()
  if (data.error) throw new Error(data.error_description || data.error)
  return data.access_token
}

const mccId = g.customerId.replace(/-/g, '')
const accessToken = await getAccessToken()
console.log('Access token OK. Criando conta de teste...')

// Tenta v17 (versão estável atual)
const res = await fetch(`https://googleads.googleapis.com/v17/customers/${mccId}:createCustomerClient`, {
  method:  'POST',
  headers: {
    'Authorization':     `Bearer ${accessToken}`,
    'developer-token':   g.developerToken,
    'login-customer-id': mccId,
    'Content-Type':      'application/json',
  },
  body: JSON.stringify({
    customerClient: {
      descriptiveName: 'Iahive Test Account',
      currencyCode:    'BRL',
      timeZone:        'America/Sao_Paulo',
      testAccount:     true,
    },
  }),
})

const text = await res.text()
console.log('Status:', res.status)

let data
try {
  data = JSON.parse(text)
} catch {
  console.error('Resposta não é JSON:', text.slice(0, 300))
  process.exit(1)
}

if (data.error) {
  console.error('Erro Google:', JSON.stringify(data.error, null, 2))
  process.exit(1)
}

console.log('Resposta:', JSON.stringify(data, null, 2))

const resourceName  = data.resourceName || data.resource_name
const rawId         = resourceName?.match(/customers\/(\d+)/)?.[1]
const formatted     = rawId?.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')

console.log('\n✓ Conta de teste criada! Customer ID:', formatted)
db.data.settings.google.testCustomerId = formatted
await db.write()
console.log('Salvo no banco.')
