import { useRef, useState } from 'react'
import { useStore, addImageFromFile } from '../store'
import { getImageCapabilities, getProviderConfig } from '../types'
import { isNative } from '../lib/platform'
import { ChevronDown } from 'lucide-react'
import { sizeError } from '../lib/size'

const SIZE_PATTERN = /^\s*(\d+)\s*[xX×]\s*(\d+)\s*$/
const RATIO_PATTERN = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/
function SizeInput({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const settings = useStore(s=>s.settings)
  const capabilities = getImageCapabilities(settings)
  const ratios = capabilities.ratios
  const pixels=value.match(SIZE_PATTERN)
  const ratio=!ratios.includes(value) && value.match(RATIO_PATTERN)
  const [mode,setMode]=useState<'preset'|'size'|'ratio'>(pixels?'size':ratio?'ratio':'preset')
  const [w,setW]=useState(pixels?.[1] || (ratio && ratio[1]) || '')
  const [h,setH]=useState(pixels?.[2] || (ratio && ratio[2]) || '')
  const tier=useStore(s=>s.params.resolution)
  function start(next:'size'|'ratio'){
    setW('');setH('');setMode(next)
  }
  if(mode!=='preset'){
    const size=mode==='size'
    const draft=w+(size?'x':':')+h
    const error=sizeError(settings,draft,tier)
    function update(width:string,height:string){
      setW(width);setH(height)
      const next=width+(size?'x':':')+height
      if(!sizeError(settings,next,tier))onChange(next)
    }
    return <div className="size-entry">
      <div><input aria-label={size?'像素宽':'宽比例'} inputMode={size?'numeric':'decimal'} placeholder={size?'宽 px':'宽比例'} value={w} onChange={e=>update(e.target.value,h)}/>
        <span>{size?'×':':'}</span>
        <input aria-label={size?'像素高':'高比例'} inputMode={size?'numeric':'decimal'} placeholder={size?'高 px':'高比例'} value={h} onChange={e=>update(w,e.target.value)}/>
        <button onClick={()=>{setMode('preset');onChange('auto')}}>预设</button>
      </div>
      <small role="status">{w&&h&&error ? error : size?'输入精确像素，例如 1920 × 1080':'输入宽高比，例如 7:3 或 2.5:1'}</small>
      {error && <small>当前仍使用 {value==='auto'?'自动':value}</small>}
    </div>
  }

  return <div className="ratios">
    {ratios.map(r => {
      const [w,h] = r === 'auto' ? [1,1] : r.split(':').map(Number)
      const width=32*w/Math.max(w,h), height=32*h/Math.max(w,h)
      // SVG strokes straddle the path. Inset it so the outer edge has the requested ratio.
      const stroke=Math.min(1.2,width/3,height/3)
      return <button key={r} aria-pressed={value === r} onClick={() => onChange(r)}>
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <rect x={(32-width+stroke)/2} y={(32-height+stroke)/2}
            width={width-stroke} height={height-stroke} rx={Math.min(1.6,width/5,height/5)}
            stroke="currentColor" strokeWidth={stroke} strokeDasharray={r==='auto'?'3 2':undefined}
            fill="currentColor" fillOpacity={value===r ? 0.16 : 0}/>
        </svg>
        <span>{r === 'auto' ? '自动' : r}</span>
      </button>
    })}
    {capabilities.supportsCustomRatio && <button onClick={() => start('ratio')}>自定义比例</button>}
    {capabilities.supportsCustomSize && <button onClick={() => start('size')}>自定义尺寸</button>}
  </div>
}

/** 参数标签行 */
function ParamRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-gray-500 w-16 flex-shrink-0">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

/** 遮罩图帮助弹窗 */
export default function ParamPanel({ compact = false, onCustomCount }: { compact?: boolean; onCustomCount?:()=>void }) {
  const settings = useStore((s) => s.settings)
  const capabilities = getImageCapabilities(settings)
  const inputImages = useStore((s) => s.inputImages)
  const removeInputImage = useStore((s) => s.removeInputImage)
  const clearInputImages = useStore((s) => s.clearInputImages)
  const maskImage = useStore((s) => s.maskImage)
  const setMaskImage = useStore((s) => s.setMaskImage)
  const clearMaskImage = useStore((s) => s.clearMaskImage)
  const params = useStore((s) => s.params)
  const setParams = useStore((s) => s.setParams)
  const setLightboxImageUrl = useStore((s) => s.setLightboxImageUrl)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const setShowPhotoLibrary = useStore((s) => s.setShowPhotoLibrary)
  const showToast = useStore((s) => s.showToast)
  const setShowMaskHelp = useStore((s) => s.setShowMaskHelp)
  const setShowMaskEditor = useStore((s) => s.setShowMaskEditor)

  // 基于配置判断同步/异步模式（不再依赖具体供应商名）
  const isSync = (() => {
    const cfg = getProviderConfig({ provider: settings.provider, customProviders: settings.customProviders })
    return cfg ? !cfg.isAsync : false
  })()


  const fileInputRef = useRef<HTMLInputElement>(null)
  const maskFileInputRef = useRef<HTMLInputElement>(null)

  const atImageLimit = inputImages.length >= 16

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files?.length) return
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        await addImageFromFile(file)
      }
    } catch (err) {
      showToast(`图片添加失败：${err instanceof Error ? err.message : String(err)}`, 'error')
    }
    e.target.value = ''
  }

  // Capacitor 原生相机/相册
  const handleNativeCamera = async () => {
    if (atImageLimit) return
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
  }

  const handleMaskUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件作为遮罩', 'error')
      return
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)
      setMaskImage({ id, dataUrl })
      showToast('遮罩图已添加（需配合参考图使用）', 'info')
    } catch {
      showToast('遮罩图读取失败', 'error')
    }
    e.target.value = ''
  }



  return (
    <div className="flex flex-col gap-5">
      {/* 同步模式提示 */}
      {!compact && isSync && !inputImages.length && (
        <section>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-[11px] text-amber-700 leading-relaxed">
            <strong>同步模式</strong> — 提交后直接返回图片，无需轮询等待。
            添加参考图可使用 OpenAI 标准 <code className="bg-amber-100/50 px-1 rounded">/v1/images/edits</code> 端点。
          </div>
        </section>
      )}

      {/* 参考图 + 遮罩（compact 模式隐藏，主面板已有入口） */}
      {!compact && (
        <>
      {/* 参考图（两个供应商均支持） */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-medium text-gray-500">参考图</h4>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                if (isNative()) handleNativeCamera()
                else fileInputRef.current?.click()
              }}
              disabled={atImageLimit}
              className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-30"
              title="上传参考图"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            </button>
            <button
              onClick={() => setShowPhotoLibrary(true)}
              className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              title="从图片库选择"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>
          </div>
        </div>
        {inputImages.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {inputImages.map((img, idx) => (
              <div key={img.id} className="relative group">
                <img
                  src={img.dataUrl}
                  className="w-12 h-12 rounded-lg object-cover border border-gray-200 cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => setLightboxImageUrl(img.dataUrl, inputImages.map((i) => i.dataUrl))}
                  alt=""
                />
                <button
                  onClick={() => removeInputImage(idx)}
                  className="absolute -top-2 -right-2 w-5 h-5 sm:w-4 sm:h-4 rounded-full bg-red-500 text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-sm hover:bg-red-600"
                >
                  <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
            {inputImages.length > 0 && (
              <button
                onClick={() =>
                  setConfirmDialog({
                    title: '清空参考图',
                    message: `确定要清空全部 ${inputImages.length} 张参考图吗？`,
                    action: () => clearInputImages(),
                  })
                }
                className="w-12 h-12 rounded-lg border border-dashed border-gray-300 flex items-center justify-center text-gray-400 hover:text-red-500 hover:border-red-300 hover:bg-red-50/50 transition-all"
                title="清空全部"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            )}
          </div>
        ) : (
          <div
            onClick={() => {
              if (isNative()) handleNativeCamera()
              else fileInputRef.current?.click()
            }}
            className="border border-dashed border-gray-200 rounded-lg py-3 flex flex-col items-center gap-1 cursor-pointer hover:border-gray-300 hover:bg-gray-50/50 transition-colors"
          >
            <svg className="w-5 h-5 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="text-[10px] text-gray-400">点击添加上传或从图片库选择</span>
          </div>
        )}
        <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileUpload} />
      </section>

      {/* 同步模式提示：当同时有参考图时 */}
      {isSync && inputImages.length > 0 && (
        <div className="bg-orange-50 border border-orange-100 rounded-lg p-2 text-[10px] text-orange-600 leading-relaxed">
          参考图将通过标准 <code className="bg-orange-100/50 px-1 rounded">/v1/images/edits</code> 端点提交。
          {inputImages.length > 1 && (
            <span className="block mt-1 text-amber-600">多张参考图将自动合成为一张拼图后再提交。</span>
          )}
        </div>
      )}

      {/* 遮罩图（局部重绘） */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-medium text-gray-500 flex items-center gap-1">
            遮罩图
            <span className="text-[10px] text-gray-300 font-normal">(局部重绘)</span>
            {/* 帮助按钮 */}
            <button
              onClick={() => setShowMaskHelp(true)}
              className="w-3.5 h-3.5 rounded-full bg-gray-200 text-gray-500 text-[9px] font-bold flex items-center justify-center hover:bg-purple-200 hover:text-rose-600 transition-colors"
              title="查看遮罩图使用说明"
            >?</button>
          </h4>
          {maskImage && (
            <button onClick={clearMaskImage} className="p-1 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors" title="清除遮罩">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
        </div>
        {maskImage ? (
          <div className="relative group inline-block">
            <img src={maskImage.dataUrl} className="w-16 h-16 rounded-lg object-cover border border-purple-300 shadow-sm" alt="遮罩" />
            <button
              onClick={clearMaskImage}
              className="absolute -top-2 -right-2 w-5 h-5 sm:w-4 sm:h-4 rounded-full bg-red-500 text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-sm hover:bg-red-600"
            >
              <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <div
              onClick={() => maskFileInputRef.current?.click()}
              className="flex-1 border border-dashed border-gray-200 rounded-lg py-2.5 flex flex-col items-center gap-1 cursor-pointer hover:border-purple-300 hover:bg-purple-50/50 transition-colors"
            >
              <svg className="w-4 h-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <span className="text-[10px] text-gray-400">上传</span>
            </div>
            {inputImages.length > 0 && (
              <button
                onClick={() => setShowMaskEditor(true)}
                className="flex-1 border border-dashed border-purple-200 rounded-lg py-2.5 flex flex-col items-center gap-1 cursor-pointer hover:border-purple-300 hover:bg-purple-50/50 transition-colors"
              >
                <svg className="w-4 h-4 text-purple-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
                <span className="text-[10px] text-purple-400">绘制</span>
              </button>
            )}
          </div>
        )}
        {/* 使用说明 */}
        {inputImages.length > 0 && maskImage && (
          <div className="mt-2 p-2 bg-purple-50/50 border border-purple-100 rounded-lg">
            <p className="text-[10px] text-rose-600 leading-relaxed">
              遮罩图尺寸需与首张参考图一致。透明区域将被重绘，不透明区域保留原图。
            </p>
          </div>
        )}
        {inputImages.length === 0 && maskImage && (
          <div className="mt-1 text-[10px] text-amber-500">需同时添加参考图才能使用局部重绘</div>
        )}
        <input ref={maskFileInputRef} type="file" accept="image/*" className="hidden" onChange={handleMaskUpload} />
      </section>
        </>
      )}

      {/* 分隔线 */}
      {!compact && <div className="border-t border-gray-100" />}

      {/* 生成参数 */}
      <section className="space-y-3">
        <h4 className="text-sm font-medium">画面比例</h4>
        <SizeInput key={settings.provider+settings.model} value={params.size} onChange={(val) => setParams({ size: val })} />
        {!SIZE_PATTERN.test(params.size) && capabilities.resolutions.length>1 && <ParamRow label="分辨率">
              <div className="choices">{capabilities.resolutions.map(resolution =>
            <button key={resolution} aria-pressed={params.resolution === resolution} onClick={() => setParams({ resolution })}>{resolution.toUpperCase()}</button>)}</div>
        </ParamRow>}
        <ParamRow label="数量">
          <div className="choices">{[1,2,3,4].map(n =>
            <button key={n} aria-pressed={params.n === n} onClick={() => setParams({ n })}>{n} 张</button>)}
            <button aria-pressed={params.n>4} onClick={()=>onCustomCount?.()}>{params.n>4?params.n+' 张':'自定'}</button>
          </div>
        </ParamRow>
        {getProviderConfig(settings)?.apiStyle!=='gemini' && <>
        <details className="advanced-params">
          <summary>高级设置<small>{{auto:'自动画质',low:'快速',medium:'平衡',high:'精细'}[params.quality]} · {params.output_format.toUpperCase()}</small><ChevronDown size={16}/></summary>
          <ParamRow label="质量">
            <div className="choices">{(['auto','low','medium','high'] as const).map((quality,i)=>
              <button key={quality} aria-pressed={params.quality===quality} onClick={()=>setParams({quality})}>{['自动','快速','平衡','精细'][i]}</button>)}</div>
          </ParamRow>
          <ParamRow label="格式">
            <div className="choices">{(['png','jpeg','webp'] as const).map(output_format=>
              <button key={output_format} aria-pressed={params.output_format===output_format} onClick={()=>setParams({output_format})}>{output_format.toUpperCase()}</button>)}</div>
          </ParamRow>
        </details>
        </>}
      </section>
    </div>
  )
}
