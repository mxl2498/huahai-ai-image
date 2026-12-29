import { useStore } from '../store'
import { getProviderConfig } from '../types'

export default function Header() {
  const setShowSettings = useStore((s) => s.setShowSettings)
  const settings = useStore((s) => s.settings)
  const cfg = getProviderConfig({ provider: settings.provider, customProviders: settings.customProviders })

  return (
    <header
      className="sticky top-0 z-40 bg-white/70 dark:bg-gray-950/60 backdrop-blur-xl border-b border-gray-100 dark:border-gray-800/60"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div className="px-5 h-14 flex items-center justify-between max-w-3xl mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.png" alt="花海AI 生图" className="w-8 h-8 rounded-full object-cover shadow-sm" />
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight">
              花海<span className="bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-transparent">AI 生图</span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[195px]">
              {settings.apiKey ? (cfg?.label || settings.provider) + ' · ' + (settings.model || '未选模型') : '点击右侧设置连接模型'}
            </div>
          </div>
        </div>

        <button
          onClick={() => setShowSettings(true)}
          className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
          title="设置"
          aria-label="设置"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>
      </div>
    </header>
  )
}
