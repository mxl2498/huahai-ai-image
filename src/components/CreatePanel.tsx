import EditSummary from './EditSummary'
import PreviewStage from './PreviewStage'
import DesignTools from './DesignTools'
import QuickModel from './QuickModel'
import { ideas } from './Inspiration'
import { requestPixels } from '../lib/size'
import { MAX_BATCH, getImageCapabilities, getProviderConfig } from '../types'
import { ImagePlus, SlidersHorizontal, WandSparkles, Shuffle, Expand, Ban } from 'lucide-react'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { useRef, useEffect, useState } from 'react'
import { useStore, submitTask, addImageFromFile } from '../store'
import { isNative } from '../lib/platform'
import ParamPanel from './ParamPanel'

export default function CreatePanel({ gallery, submitting, setSubmitting }: { gallery:()=>void; submitting: boolean; setSubmitting: (v: boolean) => void }) {
  const editingId=useStore(s=>s.editingId)
  const parent=useStore(s=>s.editingId ? s.tasks.find(t=>t.id===s.editingId) : undefined)
  const prompt = useStore((s) => s.prompt)
  const setPrompt = useStore((s) => s.setPrompt)
  const inputImages = useStore((s) => s.inputImages)
  const removeInputImage = useStore((s) => s.removeInputImage)
  const clearInputImages = useStore((s) => s.clearInputImages)
  const maskImage = useStore((s) => s.maskImage)
  const params = useStore((s) => s.params)
  const settings = useStore((s) => s.settings)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const showToast = useStore((s) => s.showToast)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [countDraft,setCountDraft]=useState('')
  const countDialog=useRef<HTMLDialogElement>(null)
  const customCount=()=>{
    setCountDraft(String(params.n))
    countDialog.current?.showModal()
    countDialog.current?.querySelector('input')?.select()
  }
  const count=Number(countDraft)
  const validCount=Number.isInteger(count) && count>=1 && count<=MAX_BATCH
  const [modelOpen,showModel]=useState(false)
  const [expanded,expand]=useState(false)
  const [excluding,exclude]=useState(false)
  const setParams=useStore(s=>s.setParams)
  const caps=getImageCapabilities(settings)
  const protocol=getProviderConfig(settings)?.apiStyle
  const native=protocol==='gemini'
  const fixed=/x/i.test(params.size)
  const quickSize=fixed ? params.size : !native && protocol!=='grsai' && params.size!=='auto' ? requestPixels(settings,params.size,params.resolution) : null
  const [showParams, setShowParams] = useState(false)
  useBodyScrollLock(showParams || expanded)
  useCloseOnEscape(expanded,()=>expand(false))
  useCloseOnEscape(showParams, () => setShowParams(false))
  const dragCounter = useRef(0)
  const [isDragging, setIsDragging] = useState(false)

  const canSubmit = (prompt.trim() || inputImages.length) && settings.apiKey
  const atImageLimit = inputImages.length >= 16

  const handleFiles = async (files: FileList | File[]) => {
    try {
      for (const file of Array.from(files)) {
        if (file.type.startsWith('image/')) {
          await addImageFromFile(file)
        }
      }
    } catch (err) {
      showToast(`图片添加失败：${err instanceof Error ? err.message : String(err)}`, 'error')
    }
  }

  const handleFilesRef = useRef(handleFiles)
  handleFilesRef.current = handleFiles

  // 粘贴图片
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      const files: File[] = []
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length > 0) {
        e.preventDefault()
        handleFilesRef.current(files)
      }
    }
    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  // 拖拽图片
  useEffect(() => {
    const enter = (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation()
      dragCounter.current++
      if (e.dataTransfer?.types.includes('Files')) setIsDragging(true)
    }
    const over = (e: DragEvent) => { e.preventDefault(); e.stopPropagation() }
    const leave = (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation()
      dragCounter.current--
      if (dragCounter.current === 0) setIsDragging(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation()
      dragCounter.current = 0
      setIsDragging(false)
      if (e.dataTransfer?.files?.length) handleFilesRef.current(e.dataTransfer.files)
    }
    document.addEventListener('dragenter', enter)
    document.addEventListener('dragover', over)
    document.addEventListener('dragleave', leave)
    document.addEventListener('drop', drop)
    return () => {
      document.removeEventListener('dragenter', enter)
      document.removeEventListener('dragover', over)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('drop', drop)
    }
  }, [])

  const pickImage = async () => {
    if (atImageLimit) return
    if (isNative()) {
      try {
        const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')
        const image = await Camera.getPhoto({
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Prompt,
          promptLabelHeader: '添加参考图',
          promptLabelPhoto: '从相册选择',
          promptLabelPicture: '拍照',
          quality: 90,
        })
        if (image.dataUrl) {
          const resp = await fetch(image.dataUrl)
          const blob = await resp.blob()
          const file = new File([blob], `photo-${Date.now()}.${image.format || 'jpeg'}`, { type: blob.type })
          await addImageFromFile(file)
        }
      } catch (err: any) {
        if (err?.message !== 'User cancelled photos app') {
          showToast(`图片添加失败：${err?.message || err}`, 'error')
        }
      }
    } else {
      fileInputRef.current?.click()
    }
  }

  const doSubmit = () => {
    if(params.n>4 && settings.apiKey){
      useStore.getState().setConfirmDialog({title:'生成 '+params.n+' 张图片？',message:'将分别提交 '+params.n+' 次单图请求，供应商可能逐次计费。',variant:'primary',action:()=>void enqueue()})
    }else void enqueue()
  }

  const enqueue = async () => {
    if (submitting) return
    if (!settings.apiKey) {
      setShowSettings(true)
      return
    }
    setSubmitting(true)
    try {
      await submitTask()
    } finally {
      setSubmitting(false)
    }
  }

  // 参数摘要
  const ratioLabel = params.size === 'auto' ? '自动' : params.size

  const qualityLabel = {auto: '自动画质', low: '快速', medium: '均衡', high: '精细'}[params.quality]
  const fmtLabel = maskImage && (maskImage.lockOutside || (maskImage.regionMode ?? 'mask')==='mask') ? '原尺寸 PNG' : params.output_format.toUpperCase()


  return (
    <>
      <dialog ref={countDialog} className="count-dialog" aria-label="自定义张数">
        <form onSubmit={e=>{e.preventDefault();if(validCount){setParams({n:count});countDialog.current?.close()}}}>
          <label>自定义张数<input aria-label="自定义张数" type="number" inputMode="numeric" min={1} max={MAX_BATCH} step={1}
            value={countDraft} onChange={e=>setCountDraft(e.target.value)} onFocus={e=>e.target.select()}/></label>
          <p>{validCount?'每张单独请求，最多同时生成 '+settings.maxConcurrency+' 张。':'请输入 1–'+MAX_BATCH+' 的整数'}</p>
          <div className="choices"><button type="button" onClick={()=>countDialog.current?.close()}>取消</button><button disabled={!validCount} type="submit">确定</button></div>
        </form>
      </dialog>
      {modelOpen && <QuickModel close={()=>showModel(false)}/>}
      {expanded && <section className="full-prompt" role="dialog" aria-label="完整提示词">
        <div className="section-label"><h2>画面描述</h2><button onClick={()=>expand(false)}>完成</button></div>
        <textarea autoFocus aria-label="完整描述" value={prompt} onChange={e=>setPrompt(e.target.value)}/>
        <small>{prompt.length} 字</small>
      </section>}
      {isDragging && (
        <div className="fixed inset-0 z-[100] bg-white/60 dark:bg-gray-950/60 backdrop-blur-md flex items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center gap-3">
            <div className="w-20 h-20 rounded-full border-2 border-dashed border-orange-400 flex items-center justify-center">
              <svg className="w-9 h-9 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">释放以添加参考图</p>
          </div>
        </div>
      )}

      <div className="composer">
        <PreviewStage pick={pickImage} gallery={gallery}/>
        <DesignTools/>
        {editingId && <div className="revision">
          <button onClick={()=>{useStore.getState().clearInputImages();setPrompt('')}}>结束改图</button>
          <b>继续改图 · 第 {(parent?.history?.length || 0)+1} 轮</b>
          <details><summary>查看前序要求</summary>{[...(parent?.history || []),parent?.prompt].map((v,i)=><p key={i}>{i+1}. {v}</p>)}</details>
        </div>}
        <div className="prompt-box">
          <div className="composer-label"><button className="model" aria-label="切换模型" onClick={()=>showModel(true)}><i className={settings.apiKey?"online":""}/><span className="truncate">{settings.model||"选择模型"}</span>⌄</button><button title="生成参数" onClick={()=>setShowParams(true)}><SlidersHorizontal size={14}/>{native?'生成参数':qualityLabel+' · '+fmtLabel}</button><button aria-label="展开描述" onClick={()=>expand(true)}><Expand size={16}/></button></div>
          {/* 参考图 + 蒙版缩略 */}
          {inputImages.length > (maskImage ? 1 : 0) && (
            <div className="reference-strip flex overflow-x-auto items-center gap-3 px-1 py-2">
              {inputImages.map((img, idx) => (
                <div key={img.id} className="relative">
                  <img src={img.dataUrl} className="w-12 h-12 rounded-xl object-cover border border-gray-100 dark:border-gray-700" alt="" />
                  {idx === 0 && inputImages.length > 1 && (
                    <span className="absolute -top-1.5 -left-1.5 text-[9px] px-1 rounded-full bg-gray-800 text-white">+{inputImages.length - 1}</span>
                  )}
                  <button
                    onClick={() => removeInputImage(idx)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-800/90 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                  >
                    <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
              {inputImages.length > 0 && (
                <button
                  onClick={() => clearInputImages()}
                  className="text-[10px] text-gray-300 dark:text-gray-600 hover:text-red-400 transition-colors px-1"
                  title="清空参考图"
                >
                  清空
                </button>
              )}
            </div>
          )}

          {maskImage && <EditSummary/>}
          {/* 输入行 */}
          <div className="prompt-space">
            <textarea
              id="prompt" aria-label="画面描述"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  doSubmit()
                }
              }}
              rows={2}
              placeholder={maskImage?"选区内要改成什么？":editingId?"这次要修改哪里？":"写下主体、场景、光线和风格…"}
              className="min-w-0 flex-1 px-2 py-2.5 bg-transparent text-[15px] leading-relaxed resize-none outline-none placeholder:text-gray-500 dark:placeholder:text-gray-400 overflow-y-auto"
            />

          </div>
          {!maskImage && inputImages.length > 1 && <div className="choices mb-3">
            <button aria-pressed={settings.multiMode !== 'collage'} onClick={() => useStore.getState().setSettings({multiMode:'native'})}>独立多图 · {inputImages.length}</button>
            <button aria-pressed={settings.multiMode === 'collage'} onClick={() => useStore.getState().setSettings({multiMode:'collage'})}>兼容拼图</button>
          </div>}
          <div className="composer-tools">
            <button onClick={pickImage} disabled={atImageLimit} title="添加参考图"><ImagePlus size={17}/>参考图</button>
            <button aria-pressed={!!params.exclude || excluding} onClick={()=>exclude(!excluding)}><Ban size={15}/>排除内容</button>
            <button onClick={()=>{
              const options=ideas.filter(i=>i[2]!==prompt)
              const next=options[Math.floor(Math.random()*options.length)][2]
              if(prompt.trim())useStore.getState().setConfirmDialog({title:'换一条灵感',message:next,action:()=>setPrompt(next),variant:'primary'})
              else setPrompt(next)
            }}><Shuffle size={15}/>随机灵感</button>
          </div>
          {excluding && <div className="negative"><input aria-label="排除内容" placeholder="例如：水印、多余文字、杂乱背景" value={params.exclude||''} onChange={e=>setParams({exclude:e.target.value})}/><button onClick={()=>{setParams({exclude:''});exclude(false)}}>清除</button></div>}
          </div>
          <div className="fast-controls" style={{gridTemplateColumns:'1fr '+(!fixed&&caps.resolutions.length>1?'1fr ':'')+'1fr 1.85fr'}}>

            <button onClick={()=>setShowParams(true)}><small>比例</small><b>{ratioLabel}</b></button>
            {!fixed && caps.resolutions.length>1 && <label>分辨率<select aria-label="分辨率" value={params.resolution} onChange={e=>setParams({resolution:e.target.value as typeof params.resolution})}>
              {caps.resolutions.map(v=><option key={v} value={v}>{v.toUpperCase()}</option>)}</select></label>}
            <label>张数<select aria-label="张数" value={params.n} onChange={e=>e.target.value==='custom'?customCount():setParams({n:+e.target.value})}>
              {[1,2,3,4,...(params.n>4?[params.n]:[])].map(n=><option key={n} value={n}>{n} 张</option>)}
              <option value="custom">自定义…</option></select></label>
          <button className="primary generate" onClick={doSubmit} disabled={submitting || !!(settings.apiKey && !canSubmit)}>
            <WandSparkles size={18}/>{submitting ? '生成中…' : settings.apiKey ? (params.n>1?`生成 ${params.n} 张`:maskImage?'开始改图':editingId?'生成修改版':'生成图片') : '连接模型'}
          </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFilesRef.current(e.target.files || [])
              e.target.value = ''
            }}
          />
      </div>

      {/* 参数面板弹层 */}
      {showParams && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/20 backdrop-blur-sm animate-overlay-in" onClick={() => setShowParams(false)} />
          <div className="relative z-10 w-full max-w-lg sm:rounded-3xl rounded-t-3xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-2xl p-5 max-h-[82vh] overflow-y-auto animate-bottom-sheet-in sm:animate-modal-in" style={{ paddingBottom: 'calc(1.25rem + var(--safe-bottom))' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">生成参数</h3>
              <button
                onClick={() => setShowParams(false)}
                aria-label="关闭参数" className="p-1 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <ParamPanel compact onCustomCount={customCount} />
            {quickSize && <p className="version">参考尺寸 {quickSize.replace('x',' × ')} px · 以模型输出为准</p>}
            <button className="primary w-full mt-5" onClick={() => setShowParams(false)}>完成</button>
          </div>
        </div>
      )}
    </>
  )
}
