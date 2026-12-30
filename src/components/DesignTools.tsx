import { useState } from 'react'
import { Sparkles, ScanLine, Ruler, X, Presentation, Image, FileText, Contact, Store, RectangleHorizontal } from 'lucide-react'
import { useStore, addImageFromFile } from '../store'
import { getAllProviders, getImageCapabilities, type PrintSpec } from '../types'
import { matchPrint, parseRatio } from '../lib/size'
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

const presetIcons=[Presentation,Image,FileText,Contact,Store,RectangleHorizontal]

function PrintFrame({spec,request}:{spec:PrintSpec;request:string}){
  const generated=parseRatio(request)
  if(!generated)return null
  // Fit the generated picture inside the finished sheet just like printJpeg.
  const scale=Math.min(252/spec.width,96/spec.height)
  const w=spec.width*scale,h=spec.height*scale
  const fit=Math.min(w/generated.width,h/generated.height)
  const iw=generated.width*fit,ih=generated.height*fit
  const gap=Math.max(0,100*(1-iw*ih/(w*h)))
  const height=h+35
  return <figure className="print-frame">
    <svg viewBox={'0 0 344 '+height} role="img" aria-label={'成品宽 '+spec.width+' 厘米，高 '+spec.height+' 厘米，生图 '+request}>
      <g transform={'translate(151 '+(h/2+25)+')'}>
        <rect x={-w/2} y={-h/2} width={w} height={h} fill="var(--card)" stroke="var(--ink)" strokeWidth="1.4"/>
        <rect x={-iw/2} y={-ih/2} width={iw} height={ih} fill="var(--accent)" fillOpacity=".22" stroke="var(--accent)" strokeDasharray="4 2"/>
        <text x="0" y={-h/2-9} textAnchor="middle">{spec.width} cm</text>
        <text x={w/2+7} y="4">{spec.height} cm</text>
      </g>
    </svg>
    <figcaption><span>成品边界</span><span>生图范围</span>{gap>=.1 && <b>留白约 {gap.toFixed(1)}%</b>}</figcaption>
  </figure>
}

function PrintPanel({close}:{close:()=>void}) {
  const params=useStore(s=>s.params)
  const [spec,setSpec]=useState<PrintSpec>(params.print || {width:80,height:180,dpi:72})
  const [brief,setBrief]=useState('')
  const settings=useStore(s=>s.settings)
  const tiers=getImageCapabilities(settings).resolutions
  const [tier,setTier]=useState(params.print ? params.resolution : tiers[tiers.length-1])
  const plan=printPlan(spec)
  const match=plan && matchPrint(settings,spec,tier)
  return <>
    <div className="preset-grid">{presets.map(([name,width,height,dpi,text],i)=>{
      const Icon=presetIcons[i]
      return <button key={name} aria-pressed={spec.width===width && spec.height===height && spec.dpi===dpi}
        onClick={()=>{setSpec({width,height,dpi});setBrief(text)}}>
        <span><Icon size={17} strokeWidth={1.7}/>{name}</span><small>{width} × {height}</small>
      </button>
    })}</div>
    <div className="print-fields">{(['width','height','dpi'] as const).map((field,i)=>
      <label key={field}>{['宽 cm','高 cm','DPI'][i]}<input type="number" inputMode="decimal" value={spec[field] || ''} onChange={e=>setSpec({...spec,[field]:Number(e.target.value)})}/></label>)}</div>
    <div className="choices">{tiers.map(t=><button key={t} aria-pressed={tier===t} onClick={()=>setTier(t)}>{t.toUpperCase()}</button>)}</div>
    {plan && match ? <div className="tool-note print-result">
      <div className="print-metrics">
        <div>成品比例<strong>{match.ratio}</strong></div>
        <div>生图请求<strong>{match.request}{match.request.includes('x')?' px':' · '+tier.toUpperCase()}</strong></div>
      </div>
      <PrintFrame spec={spec} request={match.request}/>
      <div className="print-target">成品像素 <b>{plan.w} × {plan.h} px</b></div>
      <p>{match.approximate && '按近似比例等比放入，可能留白。'}{plan.canExport?'可导出高质量 JPG。':'超出手机导出上限，请下载原图后在电脑制版。'}</p>
    </div> : <p>{plan?'当前模型没有可匹配的画幅。':'请输入有效尺寸，DPI 范围 30–1200。'}</p>}
    {brief && <textarea aria-label="广告模板文案" value={brief} onChange={e=>setBrief(e.target.value)}/>}
    <button className="primary w-full" disabled={!plan || !match} onClick={()=>{
      if(!plan || !match)return
      const s=useStore.getState()
      s.setParams({size:match.size,resolution:tier,output_format:'jpeg',quality:'high',print:spec})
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
    <p className="tool-note">{!apiKey || !cfg ? '请先在「我的」中配置该供应商的密钥。' : reverse && !images.length ? '请选择要分析的图片。' : !reverse && !prompt.trim() ? '请先写下要润色的描述。' : '点击后仅将'+(reverse?'选中的图片':'当前描述')+'发给 '+cfg.label+'，可能产生费用。'}</p>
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
