import { useState } from 'react'
import { X } from 'lucide-react'
import { useStore } from '../store'
import { getAllProviders } from '../types'
import { fetchModels } from '../lib/api'
import { explainError } from '../lib/errors'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'

export default function QuickModel({ close }: {close: () => void}) {
  const settings = useStore(s => s.settings)
  const providers = getAllProviders(settings.customProviders)
  const [key, setKey] = useState(settings.provider)
  const [model,setModel] = useState(settings.model)
  const [list,setList] = useState<string[]>([])
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  useBodyScrollLock(true)
  useCloseOnEscape(true,close)
  const cfg = providers.find(p => p.key === key)
  const apiKey = key === settings.provider ? settings.apiKey : settings.providerKeys[key] || ''
  const baseUrl = key === settings.provider ? settings.baseUrl : cfg?.baseUrl || ''
  async function load() {
    setBusy(true)
    setError('')
    try {
      const result = await fetchModels({...settings,provider:key,baseUrl,apiKey})
      setList(result.raw)
    } catch (err) { setError(explainError(err)) }
    finally { setBusy(false) }
  }
  function apply(configure: boolean) {
    const state = useStore.getState()
    state.setSettings({provider:key,model:model.trim(),apiKey,baseUrl})
    close()
    if (configure) state.setShowSettings(true)
  }
  return <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center">
    <div className="absolute inset-0 animate-overlay-in" onClick={close}/>
    <section role="dialog" aria-label="切换模型" className="relative w-full max-w-md animate-modal-in rounded-t-3xl sm:rounded-3xl p-5 space-y-4 overflow-auto max-h-[88vh]" style={{paddingBottom:'calc(20px + var(--safe-bottom))'}}>
      <div className="flex items-center justify-between"><h3>切换模型</h3><button aria-label="关闭" onClick={close}><X size={18}/></button></div>
      <label className="block text-sm">供应商
        <select value={key} disabled={busy} className="block w-full border mt-2 px-3" onChange={e=>{
          const k=e.target.value
          setKey(k)
          setModel(k===settings.provider ? settings.model : settings.providerModels?.[k] || providers.find(p=>p.key===k)?.model || '')
          setList([])
          setError('')
        }}>{providers.map(p=><option value={p.key} key={p.key}>{p.label}</option>)}</select>
      </label>
      <div className="flex gap-2"><input className="border flex-1 min-w-0 px-3" aria-label="模型名称" placeholder="输入模型名称" value={model} onChange={e=>setModel(e.target.value)}/>
        {cfg?.apiStyle !== 'grsai' && <button className="text-sm disabled:opacity-50" disabled={!apiKey || busy} onClick={load}>{busy?'拉取中…':'拉取模型'}</button>}</div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="max-h-44 overflow-auto">{[...new Set([cfg?.model,...(cfg?.builtinModels || []),...list])].filter(Boolean).map(m=>
        <button key={m} className="block py-2 w-full text-left text-sm break-all" onClick={()=>setModel(m!)}>{model===m?'✓　':''}{m}</button>)}</div>
      <button className="primary w-full" disabled={busy || !cfg || (!!apiKey && !model.trim())} onClick={()=>apply(!apiKey)}>{apiKey?'使用此模型':'配置此供应商'}</button>
      <button className="w-full text-sm py-2" onClick={()=>apply(true)}>管理供应商与密钥</button>
    </section>
  </div>
}
