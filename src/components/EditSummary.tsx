import { useEffect, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { useStore } from '../store'
import { getProviderConfig, type RegionMode } from '../types'
import { editPrompt, planEdit } from '../lib/editPlan'
import { renderRegion } from '../lib/region'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'

export default function EditSummary() {
  const mask = useStore(s=>s.maskImage)
  const setMask = useStore(s=>s.setMaskImage)
  const clear = useStore(s=>s.clearMaskImage)
  const [open,setOpen] = useState(false)
  if (!mask) return null
  return <div className="edit-summary">
    <select aria-label="改图方式" value={mask.regionMode ?? 'mask'}
      onChange={e=>setMask({...mask,regionMode:e.target.value as RegionMode})}>
      <option value="pair">原图＋标注图</option>
      <option value="marked">标记改图</option>
      <option value="mask">蒙版改图</option>
    </select>
    <button onClick={()=>setOpen(true)}>预览发送内容</button>
    <button aria-label="取消圈选" onClick={clear}><X size={16}/></button>
    {open && <SendPreview close={()=>setOpen(false)}/>}
  </div>
}

function SendPreview({close}:{close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const mask=useStore(s=>s.maskImage)!
  const setMask=useStore(s=>s.setMaskImage)
  const inputs=useStore(s=>s.inputImages)
  const localMask=useStore(s=>['grsai','gemini'].includes(getProviderConfig(s.settings)?.apiStyle || ''))
  const prompt=useStore(s=>s.prompt)
  const exclude=useStore(s=>s.params.exclude)
  const parent=useStore(s=>s.tasks.find(t=>t.id===s.editingId))
  const plan=planEdit(inputs,mask.dataUrl,localMask,mask)
  const text=editPrompt(plan,prompt,exclude,parent ? [...(parent.history||[]),parent.prompt].slice(-12) : undefined)
  const source=plan.images.find(i=>i.annotate)?.dataUrl
  const [guide,setGuide]=useState('')
  const [error,setError]=useState(false)
  useBodyScrollLock(true)
  useEffect(()=>{dialog.current?.showModal()},[])
  useEffect(()=>{
    let active=true
    setGuide('');setError(false)
    if(source) renderRegion(source,mask.dataUrl).then(url=>{if(active)setGuide(url)})
      .catch(()=>{if(active)setError(true)})
    return ()=>{active=false}
  },[source,mask.dataUrl])
  return <dialog ref={dialog} aria-label="预览发送内容" className="send-preview" onCancel={close}
    onClick={e=>{if(e.target===dialog.current)close()}}>
    <section className="tool-sheet">
      <div className="section-label"><strong>预览发送内容</strong><button onClick={close}>完成</button></div>
      <div className="send-images">
        {plan.images.map((img,i)=>{
          const url=img.annotate ? guide : img.dataUrl
          return <figure key={i}>{url ? <img src={url} alt={img.label}/> : <span>{error?'图片处理失败':'准备中…'}</span>}
            <figcaption>{i+1} · {img.label}</figcaption></figure>
        })}
        {plan.mask && <figure><img src={plan.mask} alt="蒙版"/><figcaption>独立蒙版</figcaption></figure>}
      </div>
      {plan.mode==='mask' && localMask && <small>当前接口不接收蒙版。发送标注图，生成后在本机按蒙版合成。</small>}
      <details>
        <summary>发送提示词<ChevronDown size={17}/></summary>
        <p>{text}</p>
      </details>
      {!prompt.trim() && <small>请返回填写修改要求</small>}
      {plan.mode==='mask' ? <small>蒙版改图会锁定圈外画面。</small> :
        <label>锁定圈外画面<input type="checkbox" checked={plan.lockOutside}
          onChange={e=>setMask({...mask,lockOutside:e.target.checked})}/></label>}
      {plan.lockOutside && <small>生成后仅替换选区，按原图尺寸保存 PNG。</small>}
    </section>
  </dialog>
}
