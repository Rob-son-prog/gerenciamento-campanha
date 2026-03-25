/**
 * Gerador de copy autônomo — Gestor de Marketing IA
 *
 * Para imagens: Claude analisa VISUALMENTE o criativo e escreve copy contextualizada.
 * Para vídeos:  Claude usa nome + contexto do funil + prompt especializado para vídeo.
 *
 * Retorna sempre: { primaryText, headline, description }
 */

import fs from 'fs'
import path from 'path'

const CLAUDE_API = 'https://api.anthropic.com/v1/messages'

const BRAND = `
Produto: Iahive — plataforma all-in-one de IA pré-paga.
Portais disponíveis: Texto (GPT-5), Imagem (DALL·E 3 / Leonardo AI), Áudio (ElevenLabs), Vídeo (Google Veo).
Diferencial principal: SEM mensalidade. Paga só o que usar. Créditos nunca expiram. Tudo em uma plataforma.
Público-alvo: criadores de conteúdo, agências de marketing, e-commerce, freelancers, profissionais liberais.
Dores reais: pagar R$300+/mês em várias assinaturas separadas, custo fixo mesmo sem usar, trocar de ferramenta toda hora.
Tom de voz: direto, informal, provocador. Como um amigo expert falando. Imperativo quando possível.
URL: https://iahive.com.br/
`.trim()

const STAGE_GUIDE = {
  tofu: `
ETAPA: TOPO DO FUNIL — público 100% frio, nunca ouviu falar da Iahive.
OBJETIVO ÚNICO: parar o scroll. Gerar curiosidade ou dor. NÃO mencionar produto ainda.
ESTRATÉGIA: pergunta que dói, afirmação que provoca, ou dado surpreendente.
primaryText: 1-2 frases. Direto ao osso. Máx 90 caracteres. Sem nome do produto.
headline: 3-5 palavras de impacto. Pode ser pergunta ou afirmação bold.
description: complementa com contexto ou segunda dor. Máx 25 caracteres.
`.trim(),

  mofu: `
ETAPA: MEIO DO FUNIL — público já conhece a marca, engajou mas não comprou.
OBJETIVO: mostrar diferencial, criar desejo, comparar com alternativas caras.
ESTRATÉGIA: benefício concreto + comparação implícita com concorrentes.
primaryText: 2-3 frases. Menciona a Iahive. Destaca o diferencial sem mensalidade.
headline: benefício principal em 4-6 palavras. Foco em valor.
description: reforço de proposta ou comparação. Máx 25 caracteres.
`.trim(),

  bofu: `
ETAPA: FUNDO DO FUNIL — público quente, considerando comprar agora.
OBJETIVO: eliminar última objeção e converter AGORA. Urgência real.
ESTRATÉGIA: CTA direto + benefício concreto + eliminar medo de risco.
primaryText: 2-3 frases com benefício + CTA claro. Pode mencionar "grátis para começar".
headline: CTA imperativo direto. Ex: "Crie sua conta grátis", "Comece agora".
description: elimina objeção final. Ex: "Sem cartão. Sem contrato." Máx 25 caracteres.
`.trim(),
}

// Fallbacks de alta qualidade — usados quando não há API key
const FALLBACKS = {
  tofu: {
    primaryText: 'Você paga todo mês por ferramentas de IA que usa uma vez? Isso precisa parar.',
    headline: 'Pare de desperdiçar dinheiro',
    description: 'IA pré-paga, sem mensalidade',
  },
  mofu: {
    primaryText: 'GPT-5, DALL·E 3, ElevenLabs e Google Veo em uma só plataforma — e você só paga o que usar. Seus créditos nunca expiram.',
    headline: 'Tudo que você precisa, sem assinar nada',
    description: 'Créditos sem prazo de validade',
  },
  bofu: {
    primaryText: 'Chega de pagar R$300/mês em ferramentas separadas. Na Iahive você paga só o que usa — comece grátis agora, sem cartão.',
    headline: 'Crie sua conta grátis agora',
    description: 'Sem cartão. Sem contrato.',
  },
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function jsonInstruction() {
  return `
Responda SOMENTE com JSON válido, sem markdown, sem texto fora do JSON:
{
  "primaryText": "texto principal do anúncio",
  "headline": "título curto e impactante",
  "description": "descrição curta (máx 25 chars)"
}

OBRIGATÓRIO: todos os três campos preenchidos.
PROIBIDO: hashtags, URLs, emojis excessivos, "Iahive" no tofu.
IDIOMA: Português do Brasil, informal, direto.`.trim()
}

function perfContext(topPerformers) {
  if (!topPerformers.length) return ''
  return `\n\nREFERÊNCIA — copies que já performaram bem neste funil (CTR alto):\n${
    topPerformers.map(c => `• "${c.primaryText}" | headline: "${c.headline}" → CTR ${c.ctr?.toFixed(2)}%`).join('\n')
  }\nUse o mesmo tom e estilo, mas crie texto original.`
}

async function callClaude({ apiKey, messages }) {
  const res = await fetch(CLAUDE_API, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      messages,
    }),
  })

  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  if (data.error) throw new Error(data.error.message)

  const text = data.content?.[0]?.text?.trim()
  if (!text) throw new Error('Resposta vazia da API')

  const match = text.match(/\{[\s\S]*?\}/)
  if (!match) throw new Error('JSON não encontrado na resposta')

  const copy = JSON.parse(match[0])
  if (!copy.primaryText || !copy.headline || !copy.description) {
    throw new Error(`Campos incompletos: ${JSON.stringify(copy)}`)
  }
  return copy
}

// ── Copy para IMAGEM — Claude analisa visualmente ─────────────────────────────

async function copyFromImage({ localPath, creativeName, stage, apiKey, topPerformers }) {
  const ext       = path.extname(localPath).toLowerCase()
  const mediaType = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/jpeg'
  const imageData = fs.readFileSync(localPath).toString('base64')

  const prompt = `
Você é um copywriter sênior especializado em Meta Ads (Facebook/Instagram) de alta performance.

MARCA:
${BRAND}

GUIA DA ETAPA:
${STAGE_GUIDE[stage] || STAGE_GUIDE.tofu}
${perfContext(topPerformers)}

TAREFA:
Analise a imagem do criativo acima com atenção aos detalhes visuais — cores, pessoas, ambiente, emoção transmitida, estilo.
Use o que você enxerga para criar uma copy que complemente e amplifique o impacto visual da imagem.
Nome do arquivo: "${creativeName}"

${jsonInstruction()}
`.trim()

  return callClaude({
    apiKey,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageData } },
        { type: 'text', text: prompt },
      ],
    }],
  })
}

// ── Copy para VÍDEO — prompt otimizado para criativo em movimento ─────────────

async function copyFromVideo({ creativeName, stage, apiKey, topPerformers }) {
  const nameClean = creativeName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const prompt = `
Você é um copywriter sênior especializado em Meta Ads (Facebook/Instagram) de alta performance.

MARCA:
${BRAND}

GUIA DA ETAPA:
${STAGE_GUIDE[stage] || STAGE_GUIDE.tofu}
${perfContext(topPerformers)}

CRIATIVO: Vídeo — "${nameClean}"

CONTEXTO IMPORTANTE PARA VÍDEOS:
- O vídeo já carrega a mensagem visual — a copy deve ser o gancho que faz a pessoa clicar em "ver mais"
- primaryText deve ser CURTO e IMPACTANTE — máximo 2 frases, os primeiros 3 segundos definem tudo
- headline precisa criar urgência ou curiosidade imediata
- description elimina última objeção ou reforça benefício principal

${jsonInstruction()}
`.trim()

  return callClaude({
    apiKey,
    messages: [{ role: 'user', content: prompt }],
  })
}

// ── Gerador principal ─────────────────────────────────────────────────────────

export async function generateCopy({ creativeName, stage, apiKey, topPerformers = [], localPath = null, fileType = 'image' }) {
  const fallback = FALLBACKS[stage] || FALLBACKS.tofu

  if (!apiKey) {
    console.log(`[COPY] API key não configurada — usando fallback para ${stage}`)
    return fallback
  }

  try {
    let copy

    if (fileType === 'image' && localPath && fs.existsSync(localPath)) {
      console.log(`[COPY] Analisando imagem: "${creativeName}"`)
      copy = await copyFromImage({ localPath, creativeName, stage, apiKey, topPerformers })
    } else {
      console.log(`[COPY] Gerando copy para vídeo: "${creativeName}"`)
      copy = await copyFromVideo({ creativeName, stage, apiKey, topPerformers })
    }

    console.log(`[COPY] ✓ ${stage} | "${copy.headline}" | "${copy.description}"`)
    return copy

  } catch (err) {
    console.warn(`[COPY] Erro (${err.message}) — usando fallback`)
    return fallback
  }
}
