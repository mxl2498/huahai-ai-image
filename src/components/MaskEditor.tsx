import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { getProviderConfig } from '../types'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { ArrowLeft, Hand, Lasso, Square, PenTool, Eraser, ImagePlus, Move } from 'lucide-react'

type Point = {x:number;y:number}
type Shape = {kind:string;points:Point[];width:number}
type Layer = Point & {image:HTMLImageElement;initial:number;scale:number;angle:number;alpha:number}
type Scene = {shapes:Shape[];layer?:Layer}
const tools = [['圈选',Lasso],['矩形',Square],['画笔',PenTool],['擦除',Eraser],['移动',Hand],['置入',ImagePlus],['调整',Move]] as const
const empty:Scene = {shapes:[]}

function surface(w:number,h:number){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c
}
function selection(scene:Scene,w:number,h:number) {
  const c=surface(w,h)
  const ctx=c.getContext('2d')!
  ctx.fillStyle=ctx.strokeStyle='#ff5429'
  ctx.lineJoin=ctx.lineCap='round'
  for(const {kind,points,width} of scene.shapes){
    const a=points[0], b=points[points.length-1]
    ctx.globalCompositeOperation=kind==='擦除'?'destination-out':'source-over'
    if(kind==='矩形'){ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);continue}
    ctx.beginPath()
    ctx.moveTo(a.x,a.y)
    for(const p of points)ctx.lineTo(p.x,p.y)
    if(kind==='圈选')ctx.fill()
    else {ctx.lineWidth=width;ctx.lineTo(b.x+.01,b.y);ctx.stroke()}
  }
  return c
}
function drawLayer(ctx:CanvasRenderingContext2D,l:Layer) {
  ctx.save()
  ctx.translate(l.x,l.y)
  ctx.rotate(l.angle*Math.PI/180)
  ctx.scale(l.scale,l.scale)
  ctx.globalAlpha=l.alpha
  ctx.drawImage(l.image,-l.image.width/2,-l.image.height/2)
  ctx.restore()
}
function readImage(src:string){
  const img=new Image()
  img.src=src
  return img.decode().then(()=>img)
}
export default function MaskEditor(){
  const visible=useStore(s=>s.showMaskEditor)
  const src=useStore(s=>s.inputImages[0]?.dataUrl)
  const url=useStore(s=>s.editorSource)
  return visible && (url||src) ? <Editor key={url || src} src={(url||src)!}/> : null
}

function Editor({src}:{src:string}){
  const close=()=>useStore.setState({showMaskEditor:false,editorSource:undefined,editorInputId:undefined})
  useBodyScrollLock(true)
  useCloseOnEscape(true,close)
  const toast=useStore(s=>s.showToast)
  const supportsMask=useStore(s=>getProviderConfig(s.settings)?.apiStyle!=='grsai')
  const [base,setBase]=useState<HTMLImageElement>()
  const [tool,setTool]=useState('圈选')
  const [stack,setStack]=useState<Scene[]>([empty])
  const [step,setStep]=useState(0)
  const [draft,setDraft]=useState<Scene>()
  const scene=draft || stack[step]
  const [original,compare]=useState(false)
  const [zoom,magnify]=useState(1)
  const [pan,move]=useState({x:0,y:0})
  const [width,brush]=useState(24)
  const [fit,setFit]=useState(1)
  const [busy,setBusy]=useState(false)
  const [property,change]=useState<'scale'|'angle'|'alpha'>('scale')
  const view=useRef<HTMLDivElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const insert=useRef<HTMLInputElement>(null)
  const drag=useRef<{id:number;start:Point;origin:Point;shape:Shape;scene:Scene}|null>(null)
  const reset=()=>{magnify(1);move({x:0,y:0})}
  function commit(next:Scene){
    const list=[...stack.slice(0,step+1),next].slice(-40)
    setStack(list);setStep(list.length-1);setDraft(undefined)
  }
  useEffect(()=>{
    let live=true
    readImage(src).then(img=>{if(live)setBase(img)}).catch(()=>{if(live)toast('无法读取底图','error')})
    return ()=>{live=false}
  },[src])
  useEffect(()=>{
    if(!base || !view.current)return
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      setFit(Math.min(width/base.width,height/base.height))
    })
    observer.observe(view.current)
    return ()=>observer.disconnect()
  },[base])
  useEffect(()=>{
    const c=canvas.current
    if(!c||!base)return
    const k=Math.min(1,1800/Math.max(base.width,base.height))
    c.width=Math.max(1,Math.round(base.width*k));c.height=Math.max(1,Math.round(base.height*k))
    const ctx=c.getContext('2d')!
    ctx.scale(k,k)
    ctx.drawImage(base,0,0)
    if(original)return
    const mask=surface(c.width,c.height)
    const m=mask.getContext('2d')!
    const scaled={shapes:scene.shapes.map(s=>({...s,width:s.width*k,points:s.points.map(p=>({x:p.x*k,y:p.y*k}))}))}
    m.drawImage(selection(scaled,c.width,c.height),0,0)
    if(scene.layer){
      m.globalCompositeOperation='source-in'
      const overlay=surface(c.width,c.height)
      const o=overlay.getContext('2d')!
      o.scale(k,k);drawLayer(o,scene.layer)
      m.drawImage(overlay,0,0)
    } else ctx.globalAlpha=.46
    ctx.drawImage(mask,0,0,base.width,base.height)
  },[base,scene,original])
  function point(e:React.PointerEvent){
    const r=canvas.current!.getBoundingClientRect()
    return {x:(e.clientX-r.left)*base!.width/r.width,y:(e.clientY-r.top)*base!.height/r.height}
  }
  function down(e:React.PointerEvent){
    if(!base || !e.isPrimary || original)return
    e.currentTarget.setPointerCapture(e.pointerId)
    const start=point(e)
    drag.current={id:e.pointerId,start,origin:{x:e.clientX-pan.x,y:e.clientY-pan.y},scene,shape:{kind:tool,points:[start],width:width/(fit*zoom)}}
  }
  function update(e:React.PointerEvent,done=false){
    const d=drag.current
    if(!d || d.id!==e.pointerId)return
    if(done)drag.current=null
    if(tool==='移动'){move({x:e.clientX-d.origin.x,y:e.clientY-d.origin.y});return}
    const p=point(e)
    let next:Scene
    if(tool==='调整'){
      const l=d.scene.layer
      if(!l)return
      next={...d.scene,layer:{...l,x:l.x+p.x-d.start.x,y:l.y+p.y-d.start.y}}
    }else{
      d.shape.points.push(p)
      next={...d.scene,shapes:[...d.scene.shapes,d.shape]}
    }
    if(done)commit(next)
    else setDraft(next)
  }
  function bounds(){
    if(!base)return
    const k=Math.min(1,1024/Math.max(base.width,base.height))
    const w=Math.max(1,Math.round(base.width*k)),h=Math.max(1,Math.round(base.height*k))
    const mask=selection({shapes:scene.shapes.map(s=>({...s,width:s.width*k,points:s.points.map(p=>({x:p.x*k,y:p.y*k}))}))},w,h)
    const pixels=mask.getContext('2d')!.getImageData(0,0,w,h).data
    let x=w,y=h,right=-1,bottom=-1
    for(let i=0;i<w*h;i++)if(pixels[4*i+3]){
      const col=i%w,row=Math.floor(i/w)
      x=Math.min(x,col);y=Math.min(y,row);right=Math.max(right,col);bottom=Math.max(bottom,row)
    }
    if(right<0)return
    return {x:(x+right+1)/2/k,y:(y+bottom+1)/2/k,w:(right-x+1)/k,h:(bottom-y+1)/k}
  }
  function place(image:HTMLImageElement,cover:boolean){
    const b=bounds()
    if(!b)return toast('先画出要替换的区域','info')
    const scale=(cover?Math.max:Math.min)(b.w/image.width,b.h/image.height)
    commit({...scene,layer:{image,x:b.x,y:b.y,initial:scale,scale,angle:0,alpha:1}})
    setTool('调整');change('scale')
  }
  async function load(e:React.ChangeEvent<HTMLInputElement>,replace=false){
    const file=e.target.files?.[0]
    if(!file)return
    e.target.value=''
    const url=URL.createObjectURL(file)
    try {
      const image=await readImage(url)
      if(replace){setBase(image);setStack([empty]);setStep(0);setTool('圈选');reset();compare(false)}
      else place(image,true)
    }catch{toast('无法读取图片','error')}
    finally{URL.revokeObjectURL(url)}
  }
  async function finish(redraw:boolean){
    if(!base || busy)return
    if(!bounds())return toast('请先圈选有效区域','info')
    setBusy(true)
    try {
      const {width:w,height:h}=base
      const mask=selection(scene,w,h)
      const output=surface(w,h)
      const ctx=output.getContext('2d')!
      if(scene.layer){
        drawLayer(ctx,scene.layer)
        ctx.globalCompositeOperation='destination-in'
        ctx.drawImage(mask,0,0)
        ctx.globalCompositeOperation='destination-over'
      }
      ctx.drawImage(base,0,0)
      const markedRegion=redraw && !supportsMask
      if(markedRegion){
        ctx.globalCompositeOperation='source-over'
        ctx.globalAlpha=.46
        ctx.drawImage(mask,0,0)
      }
      const dataUrl=output.toDataURL('image/png')
      if(dataUrl==='data:,')throw Error()
      const state=useStore.getState()
      const index=state.inputImages.findIndex(i=>state.editorInputId ? i.id===state.editorInputId : i.dataUrl===src)
      const inputImages=[...state.inputImages]
      const replacement={id:crypto.randomUUID(),dataUrl,markedRegion}
      if(index>=0)inputImages.splice(index,1)
      if(inputImages.length>=16)return toast('参考图已满，请移除一张再合成','info')
      inputImages.unshift(replacement)
      let maskImage=null
      if(redraw && supportsMask){
        const m=mask.getContext('2d')!
        m.globalCompositeOperation='source-out'
        m.fillStyle='white';m.fillRect(0,0,w,h)
        maskImage={id:crypto.randomUUID(),dataUrl:mask.toDataURL('image/png')}
      }
      useStore.setState({inputImages,maskImage,editingId:index===0?state.editingId:undefined})
      close()
      toast(redraw?'选区已带回，请填写修改要求后点生成':'已用合成图替换当前参考图','success')
    }catch{toast('处理失败，请缩小底图后再试','error')}
    finally{setBusy(false)}
  }
  const l=scene.layer
  const slider=l ? {scale:[.001,Math.max(.01,l.initial*4),.001],angle:[-180,180,1],alpha:[0,1,.01]}[property] : []
  return <section className="cut" role="dialog" aria-label="圈选编辑">
    <div className="cut-row"><button aria-label="返回" onClick={close}><ArrowLeft size={19}/></button><b>圈选编辑</b>
      <label>换底图<input type="file" hidden accept="image/*" onChange={e=>load(e,true)}/></label>
      <button disabled={!step} onClick={()=>{setStep(step-1);setTool('圈选')}}>撤销</button>
      <button disabled={step===stack.length-1} onClick={()=>setStep(step+1)}>重做</button>
    </div>
    <div className="cut-view" ref={view}>
      <canvas ref={canvas} style={{width:(base?.width||1)*fit*zoom,height:(base?.height||1)*fit*zoom,transform:'translate('+pan.x+'px,'+pan.y+'px)'}}
        onPointerDown={down} onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)}
        onPointerCancel={()=>{drag.current=null;setDraft(undefined)}}/>
    </div>
    <div className="cut-panel">
      <div className="cut-row">
        <button onClick={()=>magnify(Math.max(.5,zoom-.25))}>−</button>
        <button onClick={reset}>{Math.round(zoom*100)}%</button>
        <button onClick={()=>magnify(Math.min(6,zoom+.25))}>＋</button>
        <button onClick={()=>{commit(empty);setTool('圈选')}}>清空</button>
        <button aria-pressed={original} onClick={()=>compare(!original)}>{original?'返回编辑':'原图'}</button>
      </div>
      <div className="cut-row tools">{tools.map(([name,Icon])=><button key={name} disabled={original || (name==='调整'&&!l)} aria-pressed={tool===name} onClick={()=>{
        if(name==='置入'){if(bounds())insert.current?.click();else toast('请先圈选区域','info')}
        else setTool(name)
      }}><Icon size={18}/>{name}</button>)}</div>
      <input type="file" hidden ref={insert} accept="image/*" onChange={e=>load(e)}/>
      {tool==='调整'&&l ? <>
        <div className="cut-row">{(['scale','angle','alpha'] as const).map((key,i)=><button key={key} aria-pressed={property===key} onClick={()=>change(key)}>{['大小','旋转','透明度'][i]}</button>)}
        <button onClick={()=>place(l.image,false)}>适应</button><button onClick={()=>place(l.image,true)}>铺满</button></div>
        <div className="cut-row"><input type="range" min={slider[0]} max={slider[1]} step={slider[2]} value={l[property]}
          onChange={e=>setDraft({...scene,layer:{...l,[property]:Number(e.target.value)}})}
          onPointerUp={()=>{if(draft)commit(draft)}} onKeyUp={()=>{if(draft)commit(draft)}}/>
          {property==='angle'?l.angle+'°':Math.round(l[property]*100)+'%'}</div>
      </> : tool==='画笔'||tool==='擦除'?<div className="cut-row">笔宽<input type="range" min={3} max={100} value={width} onChange={e=>brush(+e.target.value)}/>{width}</div>:
      <p>{supportsMask?'圈选后可置入图片，或将选区带回创作页重绘。':'选图可直接替换圈内内容。标记改图会把红色选区画到参考图上，模型可能改动圈外。'}</p>}
      <div className="cut-row actions">
        <button disabled={busy||original} onClick={()=>{
          if(l)return finish(false)
          if(bounds())insert.current?.click()
          else toast('请先圈选要替换的区域','info')
        }}>{l?'完成替换':'选图替换'}</button>
        <button disabled={busy||original} onClick={()=>finish(true)}>{supportsMask?'AI 重绘 →':'标记改图 →'}</button>
      </div>
    </div>
  </section>
}
