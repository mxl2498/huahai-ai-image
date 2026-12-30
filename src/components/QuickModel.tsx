import { useState } from 'react'
import { Check, ChevronDown, KeyRound, RefreshCw, Server, X } from 'lucide-react'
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
  return <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center model-sheet">
    <div className="absolute inset-0 animate-overlay-in" onClick={close}/>
    <section role="dialog" aria-label="切换模型" className="relative w-full max-w-md animate-modal-in rounded-t-3xl sm:rounded-3xl p-5 space-y-4 overflow-auto max-h-[88vh]" style={{paddingBottom:'calc(20px + var(--safe-bottom))'}}>
      <div className="model-sheet-head"><div><small>花海 AI Studio</small><h3>模型工作台</h3></div><button className="sheet-close" aria-label="关闭" onClick={close}><X size={18}/></button></div>
      <div className="model-current"><span className={apiKey?'connected-dot':''}/><div><b>{cfg?.label || '选择服务商'}</b><small>{apiKey?'已填写密钥':'需要配置 API Key'}</small></div><Server size={18}/></div>
      <label className="model-field"><span><Server size={15}/>服务商</span>
        <select value={key} disabled={busy} className="model-select" onChange={e=>{
          const k=e.target.value
          setKey(k)
          setModel(k===settings.provider ? settings.model : settings.providerModels?.[k] || providers.find(p=>p.key===k)?.model || '')
          setList([])
          setError('')
        }}>{providers.map(p=><option value={p.key} key={p.key}>{p.label}</option>)}</select>
      </label>
      <label className="model-field"><span><KeyRound size={15}/>模型名称</span><div className="model-input-row"><input className="model-input" aria-label="模型名称" placeholder="输入模型名称" value={model} onChange={e=>setModel(e.target.value)}/>
        <button className="model-refresh" disabled={!apiKey || busy} onClick={load}><RefreshCw size={15}/>{busy?'拉取中':'拉取列表'}</button></div></label>
      {error && <p className="model-error">{error}</p>}
      <div className="model-list-title"><span>可用模型</span><small>{list.length ? `${list.length} 个返回模型` : '选择一个，或手动输入'}</small></div>
      <div className="model-list">{[...new Set([cfg?.model,...(cfg?.builtinModels || []),...list])].filter(Boolean).map(m=>
        <button key={m} className={model===m?'selected':''} onClick={()=>setModel(m!)}><span>{model===m?<Check size={15}/>:<span className="model-radio"/>}{m}</span><ChevronDown size={14}/></button>)}</div>
      <button className="primary model-apply" disabled={busy || !cfg || (!!apiKey && !model.trim())} onClick={()=>apply(!apiKey)}>{apiKey?'使用此模型':'配置此供应商'}</button>
      <button className="model-manage" onClick={()=>apply(true)}>管理供应商与密钥</button>
    </section>
  </div>
}
