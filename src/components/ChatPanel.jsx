import { useState, useEffect, useRef } from 'react'
import { Send, Bot, User, Zap } from 'lucide-react'

const API = 'http://localhost:3001'

export default function ChatPanel() {
  const [messages, setMessages] = useState([])
  const [input, setInput]       = useState('')
  const [loading, setLoading]   = useState(false)
  const bottomRef = useRef(null)
  const inputRef  = useRef(null)

  // Carrega histórico
  const loadHistory = async () => {
    try {
      const r = await fetch(`${API}/api/chat/history`)
      if (r.ok) setMessages(await r.json())
    } catch {}
  }

  useEffect(() => {
    loadHistory()
    const id = setInterval(loadHistory, 10000) // atualiza a cada 10s (pega msgs auto do cron)
    return () => clearInterval(id)
  }, [])

  // Scroll para o fim quando chega msg nova
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const send = async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg = { role: 'user', content: text, timestamp: new Date().toISOString() }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      const r = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: messages.slice(-10) }),
      })
      const data = await r.json()
      if (data.message) {
        const assistantMsg = { role: 'assistant', content: data.message, timestamp: new Date().toISOString(), executed: data.executed }
        setMessages(prev => [...prev, assistantMsg])
      }
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Erro ao conectar com o servidor.', timestamp: new Date().toISOString() }])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }

  return (
    <div
      className="flex flex-col rounded-2xl overflow-hidden"
      style={{
        width: 340,
        height: 480,
        background: '#0d1117',
        border: '1.5px solid rgba(139,92,246,0.35)',
        boxShadow: '0 0 32px rgba(139,92,246,0.12), 0 8px 32px rgba(0,0,0,0.3)',
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(139,92,246,0.2)', background: 'rgba(139,92,246,0.06)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-500 to-orange-400 flex items-center justify-center flex-shrink-0">
            <Bot size={14} className="text-white" />
          </div>
          <div>
            <p className="text-white/90 text-sm font-black leading-none">Gestor · Claude</p>
            <p className="text-purple-400/70 text-[10px] mt-0.5">Iahive Digital</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
          <span className="text-white/30 text-[10px]">online</span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3" style={{ scrollbarWidth: 'thin', scrollbarColor: '#ffffff15 transparent' }}>
        {messages.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full gap-3 pb-4">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500/20 to-orange-400/20 flex items-center justify-center border border-purple-500/20">
              <Bot size={22} className="text-purple-400" />
            </div>
            <p className="text-white/30 text-xs text-center leading-relaxed">
              Olá, sou seu gestor de marketing.<br />Me pergunte sobre suas campanhas.
            </p>
          </div>
        )}

        {messages.map((msg, i) => (
          <Message key={i} msg={msg} />
        ))}

        {loading && (
          <div className="flex items-end gap-2">
            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-purple-500 to-orange-400 flex items-center justify-center flex-shrink-0">
              <Bot size={11} className="text-white" />
            </div>
            <div className="px-3 py-2.5 rounded-2xl rounded-bl-sm" style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div className="flex gap-1 items-center h-4">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400/60 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 px-3 py-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder="Pergunte sobre as campanhas..."
            rows={1}
            className="flex-1 resize-none rounded-xl px-3 py-2.5 text-xs text-white/80 placeholder-white/20 focus:outline-none transition-colors"
            style={{
              background: '#161b27',
              border: '1px solid rgba(255,255,255,0.08)',
              maxHeight: 80,
              lineHeight: 1.5,
            }}
            onFocus={e => e.target.style.borderColor = 'rgba(139,92,246,0.4)'}
            onBlur={e  => e.target.style.borderColor = 'rgba(255,255,255,0.08)'}
            onInput={e => {
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 80) + 'px'
            }}
          />
          <button
            onClick={send}
            disabled={!input.trim() || loading}
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ background: 'rgba(139,92,246,0.25)', border: '1px solid rgba(139,92,246,0.4)' }}
          >
            <Send size={14} className="text-purple-400" />
          </button>
        </div>
      </div>
    </div>
  )
}

function Message({ msg }) {
  const isUser  = msg.role === 'user'
  const isAuto  = msg.auto === true

  if (isUser) {
    return (
      <div className="flex items-end gap-2 justify-end">
        <div
          className="max-w-[80%] px-3 py-2.5 rounded-2xl rounded-br-sm text-xs text-white/85 leading-relaxed"
          style={{ background: 'rgba(139,92,246,0.2)', border: '1px solid rgba(139,92,246,0.3)' }}
        >
          {msg.content}
        </div>
        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0">
          <User size={11} className="text-white/50" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-end gap-2">
      <div className="w-6 h-6 rounded-full bg-gradient-to-br from-purple-500 to-orange-400 flex items-center justify-center flex-shrink-0">
        <Bot size={11} className="text-white" />
      </div>
      <div className="max-w-[85%] flex flex-col gap-1">
        <div
          className="px-3 py-2.5 rounded-2xl rounded-bl-sm text-xs text-white/80 leading-relaxed whitespace-pre-wrap"
          style={{ background: isAuto ? 'rgba(59,130,246,0.1)' : '#161b27', border: isAuto ? '1px solid rgba(59,130,246,0.2)' : '1px solid rgba(255,255,255,0.06)' }}
        >
          {isAuto && (
            <span className="inline-flex items-center gap-1 text-blue-400/70 text-[9px] font-bold uppercase tracking-wider mb-1.5 block">
              <Zap size={9} /> Análise automática
            </span>
          )}
          {msg.content}
        </div>
        {msg.executed?.length > 0 && (
          <div className="px-3 py-1.5 rounded-xl text-[10px] space-y-0.5" style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.15)' }}>
            {msg.executed.map((a, i) => (
              <p key={i} className="text-green-400/80">{a}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
