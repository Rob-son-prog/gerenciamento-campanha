import { Megaphone, Plus, ZoomIn, ZoomOut, Maximize2, Hand, MousePointer2, Bell, Settings, BarChart2 } from 'lucide-react'

export default function Header({ onNewCampaign, onAddAsset, onSettings, onMetrics, scale, onZoomIn, onZoomOut, onZoomReset, tool, onToolChange }) {
  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2.5"
      style={{ pointerEvents: 'none' }}
    >
      {/* Logo — esquerda */}
      <div
        className="flex items-center gap-2.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-sm"
        style={{ pointerEvents: 'all' }}
      >
        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-sm shadow-blue-200">
          <Megaphone size={15} className="text-white" />
        </div>
        <div>
          <h1 className="text-gray-900 font-bold text-sm leading-tight">AdsManager</h1>
          <p className="text-gray-400 text-[9px] uppercase tracking-widest font-medium">Visual Pipeline</p>
        </div>
      </div>

      {/* Tools — centro */}
      <div
        className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl px-2 py-1.5 shadow-sm"
        style={{ pointerEvents: 'all' }}
      >
        <button
          onClick={() => onToolChange('pointer')}
          title="Selecionar"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors
            ${tool === 'pointer' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'}`}
        >
          <MousePointer2 size={15} />
        </button>
        <button
          onClick={() => onToolChange('hand')}
          title="Mover canvas"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors
            ${tool === 'hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'}`}
        >
          <Hand size={15} />
        </button>

        <div className="w-px h-5 bg-gray-200 mx-1" />

        {/* Zoom controls */}
        <button onClick={onZoomOut} className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors">
          <ZoomOut size={15} />
        </button>
        <button
          onClick={onZoomReset}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors min-w-[48px] text-center"
        >
          {Math.round(scale * 100)}%
        </button>
        <button onClick={onZoomIn} className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors">
          <ZoomIn size={15} />
        </button>
        <button onClick={onZoomReset} className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors" title="Ajustar tela">
          <Maximize2 size={13} />
        </button>
      </div>

      {/* Actions — direita */}
      <div
        className="flex items-center gap-2"
        style={{ pointerEvents: 'all' }}
      >
        <button className="w-9 h-9 flex items-center justify-center bg-white border border-gray-200 rounded-xl shadow-sm text-gray-500 hover:text-gray-800 hover:bg-gray-50 transition-colors">
          <Bell size={15} />
        </button>
        <button onClick={onMetrics} className="w-9 h-9 flex items-center justify-center bg-white border border-gray-200 rounded-xl shadow-sm text-gray-500 hover:text-gray-800 hover:bg-gray-50 transition-colors" title="Inserir métricas">
          <BarChart2 size={15} />
        </button>
        <button onClick={onSettings} className="w-9 h-9 flex items-center justify-center bg-white border border-gray-200 rounded-xl shadow-sm text-gray-500 hover:text-gray-800 hover:bg-gray-50 transition-colors" title="Configurações">
          <Settings size={15} />
        </button>

        <button onClick={onAddAsset} className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl shadow-sm text-gray-700 hover:bg-gray-50 font-medium px-3 py-2 text-sm transition-colors cursor-pointer">
          <Plus size={14} />
          Add Asset
        </button>

        <button onClick={onNewCampaign} className="btn-primary rounded-xl shadow-sm" style={{ pointerEvents: 'all' }}>
          <Plus size={14} />
          New Campaign
        </button>

        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-xs font-bold text-white cursor-pointer shadow-sm">
          R
        </div>
      </div>
    </header>
  )
}
