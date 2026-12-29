import { useState } from 'react'
import { Sparkles, ScanLine, Ruler, X } from 'lucide-react'
import { useStore, addImageFromFile } from '../store'
import { getAllProviders, type PrintSpec } from '../types'
import { assist, printPlan } from '../lib/studio'
import { explainError } from '../lib/errors'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'

const presets = [
  ['展架',80,180,72,'竖版展架，顶部突出主标题，中部展示核心产品，底部留出联系方式和二维码位置'],
  ['海报',60,90,100,'活动海报，醒目标题与主视觉，关键信息分层呈现，四周预留安全边距'],
  ['A4 单页',21,29.7,300,'A4 宣传单，清晰网格排版，主图与卖点分区，底部预留联系信息'],
  ['名片',9,5.4,300,'横版名片，品牌标志与联系信息分区，字体精简，四周保留安全边距'],
  ['门头',300,80,50,'横向门头，突出店名与行业标识，远距离可辨，高对比度配色'],
  ['横幅',500,70,40,'长横幅，单行大字，信息简洁，左右预留安装位置'],
] as const

function PrintPanel({close}:{close:()=>void}) {
  const params=useStore(s=>s.params)
  const [spec,setSpec]=useState<PrintSpec>(params.print || {width:80,height:180,dpi:72})
  const [brief,setBrief]=useState('')
  const [tier,setTier]=useState(params.print ? params.resolution : '4k' as const)
  const plan=printPlan(spec,tier)
  return <>
    <div className="preset-grid">{presets.map(([name,width,height,dpi,text])=>
      <button key={name} onClick={()=>{setSpec({width,height,dpi});setBrief(text)}}>{name}<small>{width} × {height}</small></button>)}</div>
    <div className="print-fields">{(['width','height','dpi'] as const).map((field,i)=>
      <label key={field}>{['宽 cm','高 cm','DPI'][i]}<input type="number" inputMode="decimal" value={spec[field] || ''} onChange={e=>setSpec({...spec,[field]:Number(e.target.value)})}/></label>)}</div>
    <div className="choices">{(['1k','2k','4k'] as const).map(t=><button key={t} aria-pressed={tier===t} onClick={()=>setTier(t)}>{t.toUpperCase()}</button>)}</div>
    {plan ? <div className="tool-note">成品目标　{plan.w} × {plan.h} px<br/>生图请求　{plan.size} px<br/>{plan.canExport?'可在大图页导出高质量 JPG，放大不会增加原图细节。':'超出手机导出上限，请下载原图后在电脑制版。'}{Math.max(spec.width/spec.height,spec.height/spec.width)>3 && ' 超长画幅可能不被模型支持。'}</div> : <p>请输入有效尺寸，DPI 范围 30–1200。</p>}
    {brief && <textarea aria-label="广告模板文案" value={brief} onChange={e=>setBrief(e.target.value)}/>}
    <button className="primary w-full" disabled={!plan} onClick={()=>{
      if(!plan)return
      const s=useStore.getState()
      s.setParams({size:plan.size,resolution:tier,output_format:'jpeg',quality:'high',print:spec})
      if(brief.trim())s.setPrompt([s.prompt,brief.trim()].filter(Boolean).join('，'))
      close()
    }}>应用尺寸{brief?'和模板':''}</button>
  </>
}

function Assistant({reverse,close}:{reverse:boolean;close:()=>void}) {
  const settings=useStore(s=>s.settings)
  const images=useStore(s=>s.inputImages)
  const prompt=useStore(s=>s.prompt)
  const [provider,setProvider]=useState(settings.assistantProvider || settings.provider)
  const [model,setModel]=useState(settings.assistantModel || '')
  const [index,pick]=useState(0)
  const [result,setResult]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const providers=getAllProviders(settings.customProviders)
  const cfg=providers.find(p=>p.key===provider)
  const apiKey=provider===settings.provider?settings.apiKey:settings.providerKeys[provider]
  const baseUrl=provider===settings.provider?settings.baseUrl:cfg?.baseUrl
  async function request() {
    if(!cfg || !apiKey || !baseUrl)return
    setBusy(true);setError('')
    try {
      useStore.getState().setSettings({assistantProvider:provider,assistantModel:model.trim()})
      setResult(await assist({...settings,provider,apiKey,baseUrl},model.trim(),prompt,reverse?images[index].dataUrl:undefined))
    } catch(err){setError(explainError(err))} finally {setBusy(false)}
  }
  return <>
    <select disabled={busy} aria-label="助手供应商" value={provider} onChange={e=>setProvider(e.target.value)}>
      {providers.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}
    </select>
    <input disabled={busy} aria-label="助手模型" placeholder={reverse?'输入支持识图的视觉模型名':'输入对话模型名'} value={model} onChange={e=>setModel(e.target.value)}/>
    {reverse && <label className="text-sm">添加参考图
      <input type="file" accept="image/*" disabled={busy} onChange={async e=>{
        const file=e.target.files?.[0]
        if (!file) return
        try {
          const id=await addImageFromFile(file)
          pick(useStore.getState().inputImages.findIndex(i=>i.id===id))
        } catch(err){setError(explainError(err))}
      }}/>
    </label>}
    {reverse && <div className="photo-strip">{images.map((img,i)=><button key={img.id} disabled={busy} aria-pressed={index===i} onClick={()=>pick(i)}><img alt={'参考图 '+(i+1)} src={img.dataUrl}/></button>)}</div>}
    <p className="tool-note">{!apiKey || !cfg ? '请先在「我的」中配置该供应商的密钥。' : reverse && !images.length ? '请选择要分析的图片。' : !reverse && !prompt.trim() ? '请先写下要润色的描述。' : '点击后仅将'+(reverse?'选中的图片':'当前描述')+'发给 '+cfg.label+'，可能产生费用。需支持 /v1/chat/completions。'}</p>
    <button className="primary w-full" disabled={busy||!model.trim()||!apiKey||!cfg||(reverse?!images[index]:!prompt.trim())} onClick={request}>{busy?'正在分析…':reverse?'反推提示词':'开始润色'}</button>
    {error && <p role="alert">{error}</p>}
    {result && <><textarea aria-label="助手结果" value={result} onChange={e=>setResult(e.target.value)}/>
      <div className="choices">{['替换描述','追加到末尾'].map((label,i)=><button key={label} disabled={busy} onClick={()=>{
        useStore.getState().setPrompt(i && prompt?prompt+'，'+result:result);close()
      }}>{label}</button>)}</div></>}
  </>
}

export default function DesignTools() {
  const [mode,set]=useState(-1)
  const close=()=>set(-1)
  useBodyScrollLock(mode>=0)
  useCloseOnEscape(mode>=0,close)
  const labels=['AI 润色','图片反推','广告尺寸']
  const spec=useStore(s=>s.params.print)
  return <>
    <div className="design-tools">{[Sparkles,ScanLine,Ruler].map((Icon,i)=><button key={i} onClick={()=>set(i)}><Icon size={16}/>{labels[i]}</button>)}</div>
    {spec && <div className="spec-label"><button onClick={()=>set(2)}>{spec.width} × {spec.height} cm · {spec.dpi} DPI</button><button aria-label="取消印刷尺寸" onClick={()=>useStore.getState().setParams({print:undefined,size:'auto'})}><X size={15}/></button></div>}
    {mode>=0 && <div className="fixed inset-0 z-[76] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 animate-overlay-in" onClick={close}/>
      <section role="dialog" aria-label={labels[mode]} className="tool-sheet relative w-full max-w-md animate-modal-in rounded-t-3xl sm:rounded-3xl">
        <div className="flex justify-between items-center"><h3>{labels[mode]}</h3><button aria-label="关闭" onClick={close}><X size={18}/></button></div>
        {mode===2?<PrintPanel close={close}/>:<Assistant reverse={mode===1} close={close}/>}
      </section>
    </div>}
  </>
}
