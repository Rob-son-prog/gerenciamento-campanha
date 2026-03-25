import { Folder, Film, FileText, Plus, Upload, X, CheckCircle, Clock, ChevronDown, Pencil } from 'lucide-react'
import { useState, useRef, useCallback, useEffect } from 'react'

const API = 'http://localhost:3001'

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function FileRow({ file, neon, onDelete, onCopySave }) {
  const [showOverride, setShowOverride] = useState(false)
  const [primaryText,  setPrimaryText]  = useState(file.primaryText || '')
  const [headline,     setHeadline]     = useState(file.headline    || '')
  const [description,  setDescription]  = useState(file.description || '')

  const hasManualCopy = file.primaryText || file.headline
  const isDirty = primaryText !== (file.primaryText || '') ||
                  headline    !== (file.headline    || '') ||
                  description !== (file.description || '')

  const save = async () => {
    await onCopySave(file.id, { primaryText, headline, description })
    setShowOverride(false)
  }

  const clear = async () => {
    setPrimaryText(''); setHeadline(''); setDescription('')
    await onCopySave(file.id, { primaryText: '', headline: '', description: '' })
    setShowOverride(false)
  }

  return (
    <div className="py-1.5 group">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 flex-1 min-w-0 mr-2">
          {file.uploaded
            ? <CheckCircle size={10} className="flex-shrink-0" style={{ color: '#34d399' }} />
            : <Clock size={10} className="flex-shrink-0 text-white/30" />
          }
          {file.type === 'video'
            ? <Film size={9} className="flex-shrink-0 text-white/30" />
            : <FileText size={9} className="flex-shrink-0 text-white/30" />
          }
          <span className="text-white/80 text-xs truncate">{file.name}</span>
          {hasManualCopy && (
            <span className="text-[8px] px-1 py-0.5 rounded" style={{ background: `${neon}20`, color: neon }}>
              copy manual
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-white/40 text-[10px]">{formatSize(file.size)}</span>
          <button
            onClick={() => setShowOverride(v => !v)}
            className="text-white/20 hover:text-white/50 transition-colors"
            title="Editar copy manualmente"
          >
            <Pencil size={9} />
          </button>
          <button
            onClick={() => onDelete(file.id)}
            className="opacity-0 group-hover:opacity-100 text-red-400/40 hover:text-red-400 transition-all"
          >
            <X size={10} />
          </button>
        </div>
      </div>

      {/* Copy automática — indicador */}
      {!hasManualCopy && !showOverride && (
        <p className="text-[9px] text-white/25 pl-4 mt-0.5">✦ Copy gerada por IA automaticamente ao disparar</p>
      )}

      {/* Override manual — colapsável */}
      {showOverride && (
        <div
          className="mt-1.5 rounded-md px-2 py-2 space-y-1.5"
          style={{ background: '#161b27', border: `1px solid ${neon}25` }}
        >
          <p className="text-[9px] text-white/35 mb-1">Substituir copy da IA (opcional)</p>

          <textarea
            rows={2}
            value={primaryText}
            onChange={e => setPrimaryText(e.target.value)}
            placeholder="Texto principal..."
            className="w-full text-[10px] px-2 py-1 rounded-md outline-none resize-none"
            style={{ background: '#ffffff08', border: `1px solid rgba(255,255,255,0.1)`, color: '#ffffffcc' }}
          />
          <input
            type="text"
            value={headline}
            onChange={e => setHeadline(e.target.value)}
            placeholder="Título..."
            className="w-full text-[10px] px-2 py-1 rounded-md outline-none"
            style={{ background: '#ffffff08', border: `1px solid rgba(255,255,255,0.1)`, color: '#ffffffcc' }}
          />
          <input
            type="text"
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Descrição..."
            className="w-full text-[10px] px-2 py-1 rounded-md outline-none"
            style={{ background: '#ffffff08', border: `1px solid rgba(255,255,255,0.1)`, color: '#ffffffcc' }}
          />

          <div className="flex gap-1.5 pt-0.5">
            {isDirty && (
              <button onClick={save} className="text-[10px] px-2 py-0.5 rounded-md transition-colors"
                style={{ background: `${neon}20`, border: `1px solid ${neon}40`, color: neon }}>
                Salvar
              </button>
            )}
            {hasManualCopy && (
              <button onClick={clear} className="text-[10px] px-2 py-0.5 rounded-md text-white/30 hover:text-white/50 transition-colors"
                style={{ background: '#ffffff08', border: '1px solid rgba(255,255,255,0.1)' }}>
                Usar IA
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function FolderCard({ platform, stage, neon = '#3b82f6' }) {
  const [expanded,  setExpanded]  = useState(false)
  const [files,     setFiles]     = useState([])
  const [dragging,  setDragging]  = useState(false)
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef(null)

  const loadFiles = useCallback(async () => {
    try {
      // Busca imagens e vídeos juntos e mescla
      const [resText, resVideo] = await Promise.all([
        fetch(`${API}/api/files/${platform}/${stage}/text`),
        fetch(`${API}/api/files/${platform}/${stage}/video`),
      ])
      const text  = resText.ok  ? await resText.json()  : []
      const video = resVideo.ok ? await resVideo.json() : []
      setFiles([...text, ...video].sort((a, b) => b.id - a.id))
    } catch {}
  }, [platform, stage])

  useEffect(() => { if (expanded) loadFiles() }, [expanded, loadFiles])

  const uploadFile = async (file) => {
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    try {
      // Envia como 'text' — o servidor detecta automaticamente se é imagem ou vídeo
      const res = await fetch(`${API}/api/files/${platform}/${stage}/text`, { method: 'POST', body: fd })
      if (res.ok) await loadFiles()
    } catch {}
    finally { setUploading(false) }
  }

  const onDrop = useCallback(async (e) => {
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) await uploadFile(file)
  }, [platform, stage]) // eslint-disable-line

  const onDragOver   = (e) => { e.preventDefault(); setDragging(true) }
  const onDragLeave  = () => setDragging(false)
  const onFileChange = async (e) => { const f = e.target.files[0]; if (f) await uploadFile(f); e.target.value = '' }

  const deleteFile = async (id) => {
    await fetch(`${API}/api/files/${id}`, { method: 'DELETE' })
    setFiles(f => f.filter(x => x.id !== id))
  }

  const saveCopy = async (id, data) => {
    await fetch(`${API}/api/files/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    setFiles(f => f.map(x => x.id === id ? { ...x, ...data } : x))
  }

  const uploaded = files.filter(f => f.uploaded).length
  const pending  = files.filter(f => !f.uploaded).length

  return (
    <div
      className="rounded-xl overflow-hidden transition-colors"
      style={{
        background: '#1a1d27',
        border: `1px solid ${dragging ? neon : neon + '25'}`,
        boxShadow: dragging ? `0 0 8px ${neon}40` : 'none',
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-white/5 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <Folder size={13} style={{ color: `${neon}cc` }} />
          <span className="text-white/85 text-xs font-medium">Criativos</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: `${neon}18`, color: `${neon}99` }}>
            {files.length}
          </span>
          {uploaded > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: '#34d39920', color: '#34d399' }}>
              {uploaded} enviado{uploaded > 1 ? 's' : ''}
            </span>
          )}
          {pending > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: '#ffffff10', color: '#ffffff50' }}>
              {pending} pendente{pending > 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={e => { e.stopPropagation(); inputRef.current?.click() }}
            className="w-5 h-5 flex items-center justify-center rounded transition-colors text-white/45 hover:text-white/80"
          >
            <Plus size={11} />
          </button>
          <ChevronDown
            size={12}
            className="transition-transform duration-200"
            style={{ color: `${neon}60`, transform: expanded ? 'rotate(180deg)' : 'rotate(0)' }}
          />
        </div>
      </div>

      {/* Conteúdo */}
      {expanded && (
        <div className="px-3 pb-2.5 space-y-0.5" style={{ borderTop: `1px solid ${neon}20` }}>
          {files.length === 0 && !uploading && (
            <p className="text-white/40 text-[10px] text-center py-2">Nenhum arquivo — suba um criativo abaixo</p>
          )}

          {files.map(file => (
            <FileRow key={file.id} file={file} neon={neon} onDelete={deleteFile} onCopySave={saveCopy} />
          ))}

          <div
            className="flex items-center justify-center mt-1 p-2 rounded-lg border border-dashed text-[10px] gap-1 cursor-pointer transition-all"
            style={{
              borderColor: dragging ? neon : `${neon}30`,
              color:       dragging ? neon : `${neon}50`,
              background:  dragging ? `${neon}10` : 'transparent',
            }}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={10} />
            {uploading ? 'Enviando...' : 'Clique ou solte o criativo aqui'}
          </div>

          <input ref={inputRef} type="file" className="hidden" accept="image/*,video/*" onChange={onFileChange} />
        </div>
      )}
    </div>
  )
}
