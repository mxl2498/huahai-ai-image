import { useRef, useEffect, useState, useCallback } from 'react'
import { useStore, submitTask, addImageFromFile } from '../store'
import { isNative } from '../lib/platform'
import ParamPanel from './ParamPanel'

export default function CreatePanel() {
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
  const composer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = composer.current
    if (!panel) return
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--composer-height', (panel.offsetHeight + 16) + 'px')
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [showParams, setShowParams] = useState(false)
  const [submitting, setSubmitting] = useState(false)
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
  const qualityLabel = params.quality === 'auto' ? '自动画质' : params.quality.toUpperCase()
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

      {/* 底部固定输入栏 */}
      <div
        ref={composer} className="fixed bottom-0 left-0 right-0 z-30 px-3"
        style={{ paddingBottom: 'calc(0.75rem + var(--safe-bottom))' }}
      >
        <div className="max-w-3xl mx-auto bg-white/90 dark:bg-gray-900/90 backdrop-blur-2xl border border-gray-100 dark:border-gray-800 rounded-3xl shadow-[0_8px_40px_rgba(0,0,0,0.12)] p-3">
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
          <div className="flex items-end gap-2">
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
              rows={1}
              placeholder="描述你想要的画面…"
              className="min-w-0 flex-1 px-2 py-2.5 bg-transparent text-[15px] leading-relaxed resize-none outline-none placeholder:text-gray-500 dark:placeholder:text-gray-400 max-h-[132px] overflow-y-auto"
            />

            {/* 生成按钮 */}
            <button
              onClick={doSubmit}
              disabled={submitting || !!(settings.apiKey && !canSubmit)}
              className="flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-[#cb451a] text-white text-sm font-semibold shadow-lg shadow-orange-500/25 hover:opacity-90 active:scale-[0.97] transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none flex-shrink-0"
            >
              {submitting ? (
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                </svg>
              )}
              <span className="inline">{settings.apiKey ? '生成' : '去设置'}</span>
            </button>
          </div>

          {/* 工具行 */}
          <div className="flex items-center gap-1.5 px-1 pt-2">
            {/* 添加图片 */}
            <button
              onClick={pickImage}
              className={`p-2 rounded-xl transition-colors ${
                atImageLimit
                  ? 'text-gray-300 cursor-not-allowed'
                  : 'text-gray-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-gray-800'
              }`}
              title="添加参考图" style={{ minWidth: 44, minHeight: 44 }}
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>

            {/* 参数摘要 */}
            <button
              onClick={() => setShowParams((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                showParams
                  ? 'bg-orange-50 text-orange-600 dark:bg-gray-800 dark:text-orange-400'
                  : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
              title="生成参数" style={{ minHeight: 44, flexWrap: "wrap" }}
            >
              <span className="tabular-nums">{ratioLabel}</span>
              <span className="opacity-30">·</span>
              <span>{resLabel}</span>
              <span className="opacity-30">·</span>
              <span>{qualityLabel}</span>
              <span className="opacity-30">·</span>
              <span>{fmtLabel}</span>
              {nLabel && (<><span className="opacity-30">·</span><span>{nLabel}</span></>)}
              <svg
                className="w-3 h-3 transition-transform duration-200"
                style={{ transform: showParams ? 'rotate(180deg)' : '' }}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <div className="flex-1" />
            <span className="text-[10px] text-gray-300 dark:text-gray-600 hidden sm:block">Ctrl+Enter 生成</span>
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
                className="p-1 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <ParamPanel compact />
          </div>
        </div>
      )}
    </>
  )
}
