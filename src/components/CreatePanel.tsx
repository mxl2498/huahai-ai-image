import DesignTools from './DesignTools'
import { ImagePlus, SlidersHorizontal, WandSparkles, Brush } from 'lucide-react'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { getProviderConfig } from '../types'
import { useRef, useEffect, useState, useCallback } from 'react'
import { useStore, submitTask, addImageFromFile } from '../store'
import { isNative } from '../lib/platform'
import ParamPanel from './ParamPanel'

export default function CreatePanel({ submitting, setSubmitting }: { submitting: boolean; setSubmitting: (v: boolean) => void }) {
  const editingId=useStore(s=>s.editingId)
  const parent=useStore(s=>s.editingId ? s.tasks.find(t=>t.id===s.editingId) : undefined)
  const prompt = useStore((s) => s.prompt)
  const setPrompt = useStore((s) => s.setPrompt)
  const inputImages = useStore((s) => s.inputImages)
  const removeInputImage = useStore((s) => s.removeInputImage)
  const clearInputImages = useStore((s) => s.clearInputImages)
  const maskImage = useStore((s) => s.maskImage)
  const clearMaskImage = useStore((s) => s.clearMaskImage)
  const params = useStore((s) => s.params)
  const settings = useStore((s) => s.settings)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const showToast = useStore((s) => s.showToast)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [showParams, setShowParams] = useState(false)
  useBodyScrollLock(showParams)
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

  const doSubmit = async () => {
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

  // 输入框自适应高度
  const adjustHeight = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 132) + 'px'
  }, [])
  useEffect(() => { adjustHeight() }, [prompt, adjustHeight])
  useEffect(() => {
    window.addEventListener('resize', adjustHeight)
    return () => window.removeEventListener('resize', adjustHeight)
  }, [adjustHeight])

  // 参数摘要
  const ratioLabel = params.size === 'auto' ? '自动' : params.size
  const resLabel = params.resolution.toUpperCase()
  const qualityLabel = {auto: '自动画质', low: '快速', medium: '均衡', high: '精细'}[params.quality]
  const fmtLabel = params.output_format.toUpperCase()
  const nLabel = params.n > 1 ? `${params.n} 张` : ''

  return (
    <>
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
        <DesignTools/>
        {editingId && <div className="revision">
          <button onClick={()=>{useStore.getState().clearInputImages();setPrompt('')}}>结束改图</button>
          <b>继续改图 · 第 {(parent?.history?.length || 0)+1} 轮</b>
          <details><summary>查看前序要求</summary>{[...(parent?.history || []),parent?.prompt].map((v,i)=><p key={i}>{i+1}. {v}</p>)}</details>
        </div>}
        <div className="prompt-box">
          <div className="composer-label"><b>画面描述</b><span>{prompt.length} 字</span></div>
          {/* 参考图 + 蒙版缩略 */}
          {(inputImages.length > 0 || maskImage) && (
            <div className="flex flex-wrap max-h-32 overflow-y-auto items-center gap-2 px-1 py-2">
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
              {maskImage && (
                <div className="relative">
                  <img src={maskImage.dataUrl} className="w-12 h-12 rounded-xl object-cover border-2 border-rose-300" alt="蒙版" />
                  <button
                    onClick={clearMaskImage}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-800/90 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                  >
                    <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              )}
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

          {/* 输入行 */}
          <div>
            <textarea
              id="prompt" aria-label="画面描述" ref={textareaRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  doSubmit()
                }
              }}
              rows={3}
              placeholder={editingId?"这次要修改哪里？":"写下主体、场景、光线和风格…"}
              className="min-w-0 flex-1 px-2 py-2.5 bg-transparent text-[15px] leading-relaxed resize-none outline-none placeholder:text-gray-500 dark:placeholder:text-gray-400 max-h-[132px] overflow-y-auto"
            />

          </div>
          {inputImages.length > 1 && <div className="choices mb-3">
            <button aria-pressed={settings.multiMode !== 'collage'} onClick={() => useStore.getState().setSettings({multiMode:'native'})}>独立多图 · {inputImages.length}</button>
            <button aria-pressed={settings.multiMode === 'collage'} onClick={() => useStore.getState().setSettings({multiMode:'collage'})}>兼容拼图</button>
          </div>}
          <div className="composer-tools">
            <button onClick={pickImage} disabled={atImageLimit} title="添加参考图"><ImagePlus size={17}/>参考图</button>
            {inputImages.length > 0 && getProviderConfig(settings)?.apiStyle !== 'grsai' &&
              <button onClick={() => useStore.getState().setShowMaskEditor(true)}><Brush size={15}/>遮罩</button>}
            <button title="生成参数" onClick={() => setShowParams(true)}>
              <SlidersHorizontal size={16}/>{ratioLabel} · {resLabel}
            </button>
          </div>
          <button className="primary generate" onClick={doSubmit} disabled={submitting || !!(settings.apiKey && !canSubmit)}>
            <WandSparkles size={18}/>{submitting ? '生成中…' : settings.apiKey ? (editingId?'生成修改版':'生成图片') : '连接模型开始创作'}
          </button>
          <div className="summary">{qualityLabel}　·　{fmtLabel}　·　{nLabel || '1 张'}</div>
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
            <ParamPanel compact />
            <button className="primary w-full mt-5" onClick={() => setShowParams(false)}>完成</button>
          </div>
        </div>
      )}
    </>
  )
}
