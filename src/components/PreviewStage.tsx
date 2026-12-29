import { ChevronLeft, ChevronRight, Expand, ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { fetchImageAsDataUrl } from '../lib/api'
import { useStore } from '../store'

export default function PreviewStage({ pick, gallery }: {pick:()=>void; gallery:()=>void}) {
  const refs = useStore(s=>s.inputImages)
  const mask = useStore(s=>s.maskImage)
  const tasks = useStore(s=>s.tasks)
  const newest = tasks[0]
  const last = tasks.find(t=>t.status==='completed' && t.outputUrls.length)
  const [showRefs,setShowRefs] = useState(!!refs.length)
  const [index,setIndex] = useState(0)
  const [broken,setBroken] = useState('')
  const open = useStore(s=>s.setLightboxImageUrl)
  useEffect(()=>{setShowRefs(!!refs.length); setIndex(0)},[refs])
  const previous = useRef(last?.id)
  useEffect(()=>{
    if(last && last.id !== previous.current){setShowRefs(false);setIndex(0)}
    previous.current = last?.id
  },[last?.id])
  const reference = refs.length>0 && (showRefs || !last)
  const images = reference ? refs.map(i=>i.dataUrl) : last?.outputUrls || []
  const selected = Math.min(index,images.length-1)
  const url = images[selected]
  return <section className="stage" aria-label="画面预览">
    {url && broken!==url ?
      <button className="stage-image" aria-label="查看大图" onClick={()=>open(url,images,reference?null:last?.id)}>
        <img src={url} alt={reference?'参考图预览':'生成结果'} onError={()=>setBroken(url)}/>
        {reference && selected===0 && mask && <img aria-hidden="true" alt="" src={mask.dataUrl}
          style={{position:'absolute',inset:0,opacity:.32,filter:'brightness(0)',pointerEvents:'none'}}/>}
        <Expand size={32}/>
      </button> :
      <button className="stage-empty" onClick={pick}>
        <ImagePlus size={32} strokeWidth={1.5}/>
        <b>{url?'预览不可用，添加参考图':'添加参考图'}</b>
        <small>也可以直接输入描述，生成后在这里预览</small>
      </button>}
    {url && broken!==url && <button className="stage-edit" onClick={async()=>{
      try {
        const editorSource=url.startsWith('data:')?url:await fetchImageAsDataUrl(url)
        useStore.setState({editorSource,editorInputId:reference?refs[selected].id:undefined,showMaskEditor:true})
      }catch{useStore.getState().showToast('底图读取失败','error')}
    }}>圈选编辑</button>}
    {!!refs.length && last && <div className="stage-switch">
      <button aria-pressed={reference} onClick={()=>{setShowRefs(true);setIndex(0)}}>参考图</button>
      <button aria-pressed={!reference} onClick={()=>{setShowRefs(false);setIndex(0)}}>生成结果</button>
    </div>}
    {newest && <button className="latest" onClick={gallery}>
      {newest.outputUrls[0] && <img src={newest.outputUrls[0]} alt=""/>}
      {newest.status==='completed'?'作品':newest.status==='failed'?'查看失败原因':newest.status==='submitted'?'排队中':'生成中'} ↗
    </button>}
    {images.length>1 && <div className="stage-pages">
      <button aria-label="上一张" onClick={()=>setIndex((selected+images.length-1)%images.length)}><ChevronLeft size={16}/></button>
      {selected+1} / {images.length}
      <button aria-label="下一张" onClick={()=>setIndex((selected+1)%images.length)}><ChevronRight size={16}/></button>
    </div>}
  </section>
}
