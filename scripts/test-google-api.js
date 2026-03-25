/**
 * Testa se a Google Ads API está funcionando
 * Rode: node scripts/test-google-api.js
 */

import { GoogleAdsApi } from 'google-ads-api'
import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const adapter   = new JSONFile(path.join(__dirname, '../server/adsmanager.json'))
const db        = new Low(adapter, {})
await db.read()

const g = db.data.settings?.google || {}
console.log('Credenciais:')
console.log('  clientId:',       g.clientId ? 'OK' : 'FALTANDO')
console.log('  clientSecret:',   g.clientSecret ? 'OK' : 'FALTANDO')
console.log('  developerToken:', g.developerToken || 'FALTANDO')
console.log('  customerId:',     g.customerId || 'FALTANDO')
console.log('  refreshToken:',   g.refreshToken ? g.refreshToken.slice(0,20)+'...' : 'FALTANDO')
console.log('')

const client = new GoogleAdsApi({
  client_id:       g.clientId,
  client_secret:   g.clientSecret,
  developer_token: g.developerToken,
})

const customer = client.Customer({
  customer_id:   g.customerId.replace(/-/g, ''),
  refresh_token: g.refreshToken,
})

console.log('Testando query na conta MCC...')
try {
  const rows = await customer.query(`
    SELECT customer.id, customer.descriptive_name, customer.status
    FROM customer
    LIMIT 1
  `)
  console.log('✓ API funcionando!')
  console.log('  Conta:', rows[0]?.customer?.descriptive_name)
  console.log('  Status:', rows[0]?.customer?.status)

  // Tenta criar conta de teste
  console.log('\nCriando conta de teste...')
  const result = await customer.customers.createCustomerClient({
    customer_id: g.customerId.replace(/-/g, ''),
    customer_client: {
      descriptive_name: 'Iahive Test',
      currency_code: 'BRL',
      time_zone: 'America/Sao_Paulo',
      test_account: true,
    },
  })
  console.log('✓ Conta criada:', result)

} catch (err) {
  console.error('✗ Erro:', err.message || JSON.stringify(err))
}
