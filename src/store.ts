import { Capacitor, registerPlugin } from '@capacitor/core'
import { explainError } from './lib/errors'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppSettings, TaskParams, InputImage, RegionOptions, TaskRecord, PhotoLibraryImage, Folder } from './types'
import { concurrencyLimit, MAX_BATCH, DEFAULT_SETTINGS, DEFAULT_PARAMS, getProviderConfig } from './types'
import { compatibleParams, sizeError } from './lib/size'
import { planEdit, editPrompt } from './lib/editPlan'
import { renderRegion } from './lib/region'
import { submitGeneration, submitGenerationSync, queryTask, uploadImage, fetchImageAsDataUrl, compressImage } from './lib/api'
import { hapticImpact, hapticNotification } from './lib/native'
import { notifyTaskComplete } from './lib/native'
import { saveTasks, loadTasks, clearTasks, clearAllIndexedDB, migrateFromLocalStorage, saveCacheMap, loadCacheMap } from './lib/imageStore'
import { saveThumbCache, loadThumbCache } from './lib/imageStore'
import { compositeImages } from './lib/composite'

/** 判断是否为网络/超时错误（可重试） */
function isNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true
  if (err instanceof DOMException && err.name === 'AbortError') return true
  const msg = err instanceof Error ? err.message : String(err)
  return /网络|network|fetch|abort|timeout|Failed|ECONNREFUSED|ENETUNREACH/i.test(msg)
}

// ===== 简单的内存 image cache =====
const imageCache = new Map<string, string>()

export function getCachedImage(id: string): string | undefined {
  return imageCache.get(id)
}

export function setCachedImage(id: string, dataUrl: string) {
  imageCache.set(id, dataUrl)
}

// ===== 远程图片缓存（APIMart URL → dataUrl，持久化到 IndexedDB） =====
const remoteImageCache = new Map<string, string>()
let _cacheVersion = 0

export function getCachedRemoteUrl(url: string): string | undefined {
  return remoteImageCache.get(url)
}

export function getCacheVersion(): number {
  return _cacheVersion
}

// ===== 缩略图缓存 =====
const thumbCache = new Map<string, string>()

/** 生成 JPEG 缩略图（最大 256px），结果缓存在内存中 */
export function getThumbnail(dataUrl: string): Promise<string> {
  if (thumbCache.has(dataUrl)) return Promise.resolve(thumbCache.get(dataUrl)!)

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const MAX = 320
      const scale = Math.min(MAX / img.naturalWidth, MAX / img.naturalHeight, 1)
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      const thumb = canvas.toDataURL('image/jpeg', 0.7)
      thumbCache.set(dataUrl, thumb)
      // 异步持久化到 IndexedDB
      saveThumbCache(Array.from(thumbCache.entries())).catch(() => {})
      resolve(thumb)
    }
    img.onerror = () => resolve(dataUrl) // fallback 原图
    img.src = dataUrl
  })
}

/** 从 IndexedDB 恢复缩略图缓存 */
export async function initThumbCache() {
  try {
    const entries = await loadThumbCache()
    for (const [key, thumb] of entries) {
      thumbCache.set(key, thumb)
    }
  } catch {
    /* ignore */
  }
}

export async function initRemoteImageCache() {
  const entries = await loadCacheMap()
  for (const [url, dataUrl] of entries) {
    remoteImageCache.set(url, dataUrl)
  }
}

/** 扫描所有任务，下载远程图片并缓存到 IndexedDB */
export async function cacheAllRemoteImages(
  onProgress?: (done: number, total: number) => void,
): Promise<{ cached: number; total: number }> {
  const { tasks, showToast } = useStore.getState()
  // 统计需要下载的图片总数
  const allUrls: string[] = []
  for (const task of tasks) {
    for (const url of task.outputUrls) {
      if (typeof url === 'string' && /^https?:\/\//i.test(url) && !remoteImageCache.has(url)) {
        allUrls.push(url)
      }
    }
  }
  if (allUrls.length === 0) return { cached: 0, total: 0 }

  onProgress?.(0, allUrls.length)
  let count = 0
  for (const url of allUrls) {
    try {
      // 用 Image + Canvas 绕过 CORS 限制（<img> 可跨域加载）
      const dataUrl = await imageToDataUrl(url)
      remoteImageCache.set(url, dataUrl)
      count++
    } catch {
      /* skip */
    }
    onProgress?.(count, allUrls.length)
  }
  if (count > 0) {
    await saveCacheMap(Array.from(remoteImageCache.entries()))
    _cacheVersion++
  }
  // 触发布局重绘（用当前最新 tasks 创建新引用）
  const currentTasks = useStore.getState().tasks
  useStore.getState().setTasks([...currentTasks])
  return { cached: count, total: allUrls.length }
}

/** 用 Image + Canvas 或 fetch + Blob 下载图片为 data URL */
function imageToDataUrl(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // 优先用 Image + Canvas（如果服务器有 CORS 头）
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        // Canvas 被污染，回退到 fetch 方式
        fetchAsDataUrl(url).then(resolve, reject)
      }
    }
    img.onerror = () => fetchAsDataUrl(url).then(resolve, reject)
    img.src = url
  })
}

/** fetch + Blob + FileReader 下载图片（需要服务器有 CORS 头） */
async function fetchAsDataUrl(url: string): Promise<string> {
  const resp = await fetch(url, { cache: 'no-store' })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  const blob = await resp.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/** 删除所有失败状态的任务，返回清理数量 */
export function clearFailedTasks(): number {
  const { tasks, setTasks, folders, setFolders, showToast } = useStore.getState()
  const failedIds = new Set(tasks.filter((t) => t.status === 'failed').map((t) => t.id))
  if (failedIds.size === 0) {
    showToast('没有需要清理的失败记录', 'info')
    return 0
  }
  const remaining = tasks.filter((t) => !failedIds.has(t.id))
  setTasks(remaining)
  saveTasks(remaining.slice(0, 1000)).catch(() => {})
  // 从所有文件夹中移除已删除任务的引用
  if (folders.some((f) => f.taskIds.some((id) => failedIds.has(id)))) {
    setFolders(folders.map((f) => ({ ...f, taskIds: f.taskIds.filter((id) => !failedIds.has(id)) })))
  }
  showToast(`已清理 ${failedIds.size} 条失败记录`, 'success')
  return failedIds.size
}

/** 获取所有缓存统计信息 */
export function getCacheStats() {
  const cacheEntries = Array.from(remoteImageCache.entries())
  let cacheBytes = 0
  for (const [, dataUrl] of cacheEntries) {
    cacheBytes += dataUrl.length * 2
  }
  const taskImages = useStore.getState().tasks
    .filter((t) => t.status === 'completed')
    .flatMap((t) => t.outputUrls.filter((u) => !/^https?:\/\//i.test(u)))
  let taskBytes = 0
  for (const dataUrl of taskImages) {
    taskBytes += dataUrl.length * 2
  }
  return {
    count: cacheEntries.length + taskImages.length,
    bytes: cacheBytes + taskBytes,
    urls: cacheEntries.map(([url]) => url),
    /** 缓存条目数（远程 URL → dataUrl） */
    cacheCount: cacheEntries.length,
    /** 任务输出 dataUrl 数 */
    taskCount: taskImages.length,
  }
}

/** 数据库图片条目（供图片浏览使用） */
export interface StoredImage {
  id: string
  dataUrl: string
  /** 来源：'cache' = 远程缓存, 'task' = 任务输出 */
  source: 'cache' | 'task'
  /** 来源标签 */
  label: string
  /** 仅 cache 可删除 */
  deletable: boolean
  /** cache 的原始 url 键 */
  cacheKey?: string
}

/** 获取所有数据库存储的图片 */
export function getAllStoredImages(): StoredImage[] {
  const result: StoredImage[] = []
  // 远程缓存图片
  for (const [url, dataUrl] of remoteImageCache) {
    result.push({
      id: `cache-${url.slice(-32)}`,
      dataUrl,
      source: 'cache',
      label: '缓存',
      deletable: true,
      cacheKey: url,
    })
  }
  // 任务输出 dataUrl
  const tasks = useStore.getState().tasks
  for (const t of tasks) {
    if (t.status !== 'completed') continue
    for (let i = 0; i < t.outputUrls.length; i++) {
      const u = t.outputUrls[i]
      if (/^https?:\/\//i.test(u)) continue // 远程 URL 不直接展示
      result.push({
        id: `${t.id}-${i}`,
        dataUrl: u,
        source: 'task',
        label: t.prompt.slice(0, 50) || '任务输出',
        deletable: false,
      })
    }
  }
  return result
}

/** 删除单条远程图片缓存 */
export function removeCachedImage(url: string) {
  remoteImageCache.delete(url)
  _cacheVersion++
  saveCacheMap(Array.from(remoteImageCache.entries())).catch(() => {})
  useStore.getState().setTasks([...useStore.getState().tasks])
}

/** 清理失效的缓存图片（远程 URL 已无法访问的） */
export async function pruneExpiredCache(): Promise<number> {
  let removed = 0
  for (const [url, dataUrl] of remoteImageCache) {
    // 跳过 data URL，只检查远程 URL
    if (!/^https?:\/\//i.test(url)) continue
    try {
      const resp = await fetch(url, { method: 'HEAD', cache: 'no-store' })
      if (!resp.ok) {
        remoteImageCache.delete(url)
        removed++
      }
    } catch {
      remoteImageCache.delete(url)
      removed++
    }
  }
  if (removed > 0) {
    await saveCacheMap(Array.from(remoteImageCache.entries()))
    _cacheVersion++
    const currentTasks = useStore.getState().tasks
    useStore.getState().setTasks([...currentTasks])
  }
  return removed
}

/** 清理重复的缓存图片（内容完全相同的 data URL） */
export async function dedupCache(): Promise<number> {
  const seen = new Map<string, string>() // dataUrl hash → first url
  let removed = 0
  for (const [url, dataUrl] of remoteImageCache) {
    // 用 dataUrl 的前 200 字符 + 长度作为指纹
    const fingerprint = `${dataUrl.slice(0, 200)}:${dataUrl.length}`
    if (seen.has(fingerprint)) {
      remoteImageCache.delete(url)
      removed++
    } else {
      seen.set(fingerprint, url)
    }
  }
  if (removed > 0) {
    await saveCacheMap(Array.from(remoteImageCache.entries()))
    _cacheVersion++
    const currentTasks = useStore.getState().tasks
    useStore.getState().setTasks([...currentTasks])
  }
  return removed
}

/** 清理已删除任务对应的远程图片缓存 */
export async function cleanupDeletedTaskCache(): Promise<number> {
  const { tasks } = useStore.getState()
  // 收集所有当前任务的 outputUrls
  const activeUrls = new Set<string>()
  for (const t of tasks) {
    for (const url of t.outputUrls) {
      if (typeof url === 'string') activeUrls.add(url)
    }
  }
  let removed = 0
  for (const [url] of remoteImageCache) {
    if (/^https?:\/\//i.test(url) && !activeUrls.has(url)) {
      remoteImageCache.delete(url)
      removed++
    }
  }
  if (removed > 0) {
    await saveCacheMap(Array.from(remoteImageCache.entries()))
    _cacheVersion++
    useStore.getState().setTasks([...useStore.getState().tasks])
  }
  return removed
}

// ===== 使用统计 =====

export interface TaskStats {
  total: number
  completed: number
  failed: number
  inProgress: number
  /** 按供应商分组的统计 */
  byProvider: Record<string, {
    total: number
    completed: number
    elapsedMs: number
    images: number
  }>
  totalImages: number
  totalElapsedMs: number
  /** 今日统计 */
  today: { total: number; completed: number }
  /** usage 汇总 */
  usage: { inputTokens: number; outputTokens: number; images: number }
}

export function getTaskStats(): TaskStats {
  const { tasks } = useStore.getState()
  const now = Date.now()
  const todayStart = new Date().setHours(0, 0, 0, 0)

  const stats: TaskStats = {
    total: tasks.length,
    completed: 0,
    failed: 0,
    inProgress: 0,
    byProvider: {},
    totalImages: 0,
    totalElapsedMs: 0,
    today: { total: 0, completed: 0 },
    usage: { inputTokens: 0, outputTokens: 0, images: 0 },
  }

  for (const t of tasks) {
    if (t.status === 'completed') stats.completed++
    else if (t.status === 'failed') stats.failed++
    else if (t.status === 'in_progress' || t.status === 'submitted') stats.inProgress++

    // 按供应商
    const prov = t.provider || 'unknown'
    if (!stats.byProvider[prov]) {
      stats.byProvider[prov] = { total: 0, completed: 0, elapsedMs: 0, images: 0 }
    }
    stats.byProvider[prov].total++
    if (t.status === 'completed') {
      stats.byProvider[prov].completed++
      if (t.elapsed != null) {
        stats.byProvider[prov].elapsedMs += t.elapsed
        stats.totalElapsedMs += t.elapsed
      }
      const n = t.outputUrls.length
      stats.byProvider[prov].images += n
      stats.totalImages += n
    }

    // 今日
    if (t.createdAt >= todayStart) {
      stats.today.total++
      if (t.status === 'completed') stats.today.completed++
    }

    // usage
    if (t.usage) {
      stats.usage.inputTokens += t.usage.input_tokens ?? 0
      stats.usage.outputTokens += t.usage.output_tokens ?? 0
      stats.usage.images += t.usage.images ?? 0
    }
  }

  return stats
}

// ===== Store 类型 =====

interface AppState {
  editorSource?: string
  editorInputId?: string
  editingId?: string
  // 设置
  settings: AppSettings
  setSettings: (s: Partial<AppSettings>) => void

  // 外观
  darkMode: boolean
  toggleDark: () => void

  // 输入
  prompt: string
  setPrompt: (p: string) => void
  inputImages: InputImage[]
  addInputImage: (img: InputImage) => void
  removeInputImage: (idx: number) => void
  clearInputImages: () => void
  setInputImages: (imgs: InputImage[]) => void

  // 遮罩图（局部重绘）
  maskImage: (InputImage & RegionOptions) | null
  setMaskImage: (img: (InputImage & RegionOptions) | null) => void
  clearMaskImage: () => void

  // 参数
  params: TaskParams
  setParams: (p: Partial<TaskParams>) => void

  // 任务列表
  tasks: TaskRecord[]
  setTasks: (t: TaskRecord[]) => void

  // 文件夹
  folders: Folder[]
  activeFolderId: string | null
  setFolders: (f: Folder[]) => void
  setActiveFolderId: (id: string | null) => void

  // 多选
  selectedTaskIds: Set<string>
  toggleTaskSelection: (id: string) => void
  selectAllTasks: (ids: string[]) => void
  clearSelection: () => void

  // 搜索和筛选
  searchQuery: string
  setSearchQuery: (q: string) => void
  filterStatus: 'all' | 'completed' | 'in_progress' | 'failed'
  setFilterStatus: (status: AppState['filterStatus']) => void

  // UI
  detailTaskId: string | null
  setDetailTaskId: (id: string | null) => void
  lightboxImageUrl: string | null
  lightboxImageList: string[]
  /** 当前查看的任务 ID（用于查看器内的详情/删除/重试操作） */
  lightboxTaskId: string | null
  setLightboxImageUrl: (url: string | null, list?: string[], taskId?: string | null) => void
  showSettings: boolean
  setShowSettings: (v: boolean) => void
  showFetchModal: boolean
  setShowFetchModal: (v: boolean) => void
  showStats: boolean
  setShowStats: (v: boolean) => void
  showDbManage: boolean
  setShowDbManage: (v: boolean) => void
  showMaskHelp: boolean
  setShowMaskHelp: (v: boolean) => void
  showMaskEditor: boolean
  setShowMaskEditor: (v: boolean) => void

  // Toast
  toast: { message: string; type: 'info' | 'success' | 'error'; action?: { label: string; onClick: () => void } } | null
  showToast: (message: string, type?: 'info' | 'success' | 'error', action?: { label: string; onClick: () => void }) => void

  // Confirm dialog
  confirmDialog: {
    title: string
    message: string
    action: () => void
    variant?: 'destructive' | 'primary'
  } | null
  setConfirmDialog: (d: AppState['confirmDialog']) => void

  // Photo library
  photoLibrary: PhotoLibraryImage[]
  setPhotoLibrary: (lib: PhotoLibraryImage[]) => void
  addPhotoLibraryImage: (img: PhotoLibraryImage) => void
  removePhotoLibraryImage: (id: string) => void
  showPhotoLibrary: boolean
  setShowPhotoLibrary: (v: boolean) => void
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Settings
      settings: { ...DEFAULT_SETTINGS },
      setSettings: (s) =>
        set((st) => {
          const next = { ...st.settings, ...s }
          next.maxConcurrency=concurrencyLimit(next.maxConcurrency)
          const old = st.settings
          const keys = { ...(s.providerKeys ?? old.providerKeys) }
          const models = { ...old.providerModels }
          if (next.provider !== old.provider) {
            if (!s.providerKeys) keys[old.provider] = old.apiKey
            models[old.provider] = old.model
            const cfg = getProviderConfig(next)
            next.baseUrl = s.baseUrl ?? cfg?.baseUrl ?? ''
            next.apiKey = s.apiKey ?? keys[next.provider] ?? ''
            next.model = s.model ?? models[next.provider] ?? cfg?.model ?? ''
          }
          if (next.baseUrl !== old.baseUrl && next.provider === old.provider && s.apiKey === undefined) next.apiKey = ''
          keys[next.provider] = next.apiKey
          models[next.provider] = next.model
          next.providerKeys = keys
          next.providerModels = models
          return {settings:next,params:compatibleParams(next,st.params)}
        }),

      // 外观
      darkMode: typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true,
      toggleDark: () => set((s) => ({ darkMode: !s.darkMode })),

      // Input
      prompt: '',
      setPrompt: (prompt) => set({ prompt }),
      inputImages: [],
      addInputImage: (img) =>
        set((s) => {
          if (s.inputImages.find((i) => i.id === img.id)) return s
          return { inputImages: [...s.inputImages, img] }
        }),
      removeInputImage: (idx) =>
        set((s) => ({
          ...(idx===0 ? {editingId:undefined,maskImage:null} : {}),
          inputImages: s.inputImages.filter((_, i) => i !== idx),
        })),
      clearInputImages: () =>
        set((s) => {
          for (const img of s.inputImages) imageCache.delete(img.id)
          return { inputImages: [], editingId:undefined,maskImage:null }
        }),
      setInputImages: (imgs) => set({ inputImages: imgs }),

      // Mask
      maskImage: null,
      setMaskImage: (maskImage) => set({ maskImage }),
      clearMaskImage: () => set((s) => {
        if (s.maskImage) imageCache.delete(s.maskImage.id)
        return { maskImage: null }
      }),

      // Params
      params: { ...DEFAULT_PARAMS },
      setParams: (p) => set((s) => ({ params: compatibleParams(s.settings,{
        ...s.params, ...(p.size ? {print:undefined} : {}), ...p
      }) })),

      // Tasks
      tasks: [],
      setTasks: (tasks) => set({ tasks }),

      // 文件夹
      folders: [],
      activeFolderId: null,
      setFolders: (folders) => set({ folders }),
      setActiveFolderId: (activeFolderId) => set({ activeFolderId }),

      // 多选
      selectedTaskIds: new Set(),
      toggleTaskSelection: (id) =>
        set((s) => {
          const next = new Set(s.selectedTaskIds)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return { selectedTaskIds: next }
        }),
      selectAllTasks: (ids) => set({ selectedTaskIds: new Set(ids) }),
      clearSelection: () => set({ selectedTaskIds: new Set() }),

      // 搜索和筛选
      searchQuery: '',
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      filterStatus: 'all',
      setFilterStatus: (filterStatus) => set({ filterStatus }),

      // UI
      detailTaskId: null,
      setDetailTaskId: (detailTaskId) => set({ detailTaskId }),
      lightboxImageUrl: null,
      lightboxImageList: [],
      lightboxTaskId: null,
      setLightboxImageUrl: (lightboxImageUrl, list, taskId) =>
        set({
          lightboxImageUrl,
          lightboxImageList: list ?? (lightboxImageUrl ? [lightboxImageUrl] : []),
          lightboxTaskId: lightboxImageUrl ? (taskId ?? null) : null,
        }),
      showSettings: false,
      setShowSettings: (showSettings) => set({ showSettings }),
      showFetchModal: false,
      setShowFetchModal: (showFetchModal) => set({ showFetchModal }),
      showStats: false,
      setShowStats: (showStats) => set({ showStats }),
      showDbManage: false,
      setShowDbManage: (showDbManage) => set({ showDbManage }),
      showMaskHelp: false,
      setShowMaskHelp: (showMaskHelp) => set({ showMaskHelp }),
      showMaskEditor: false,
      setShowMaskEditor: (showMaskEditor) => set({ showMaskEditor }),

      // Toast
      toast: null,
      showToast: (message, type = 'info', action) => {
        set({ toast: { message, type, action } })
        // 触觉反馈
        if (type === 'error') hapticNotification('error')
        else if (type === 'success') hapticImpact('light')
        setTimeout(() => {
          set((s) => (s.toast?.message === message ? { toast: null } : s))
        }, action ? 5000 : 3000)
      },

      // Confirm
      confirmDialog: null,
      setConfirmDialog: (confirmDialog) => set({ confirmDialog }),

      // Photo library
      photoLibrary: [],
      setPhotoLibrary: (photoLibrary) => set({ photoLibrary }),
      addPhotoLibraryImage: (img) =>
        set((s) => {
          if (s.photoLibrary.find((p) => p.id === img.id)) return s
          return { photoLibrary: [img, ...s.photoLibrary] }
        }),
      removePhotoLibraryImage: (id) =>
        set((s) => ({
          photoLibrary: s.photoLibrary.filter((p) => p.id !== id),
        })),
      showPhotoLibrary: false,
      setShowPhotoLibrary: (showPhotoLibrary) => set({ showPhotoLibrary }),
    }),
    {
      name: 'huahai-ai-image-store',
      partialize: (state) => ({
        settings: state.settings,
        params: state.params,
        photoLibrary: state.photoLibrary,
        folders: state.folders,
        darkMode: state.darkMode,
      }),
      merge: (persisted: any, current) => {
        const merged = { ...current, ...persisted }
        // 兼容旧版没有的字段
        if (!merged.settings.provider) merged.settings.provider = 'grsai'
        if (!merged.settings.providerKeys) merged.settings.providerKeys = {}
        if (!merged.settings.customProviders) merged.settings.customProviders = []
        if (!merged.settings.updateRepo) merged.settings.updateRepo = 'mxl2498/huahai-ai-image'
        // 从原版（apimart/dmfox）迁移过来的旧存储
        if (merged.settings.provider === 'apimart') merged.settings.provider = 'grsai'
        if (merged.settings.provider === 'dmfox') merged.settings.provider = 'pangyu'
        if (merged.settings.apimartApiKey != null) {
          merged.settings.providerKeys['grsai'] = merged.settings.apimartApiKey
          delete merged.settings.apimartApiKey
        }
        if (merged.settings.dmfoxApiKey != null) {
          merged.settings.providerKeys['pangyu'] = merged.settings.dmfoxApiKey
          delete merged.settings.dmfoxApiKey
        }
        // 从中间版本（grsaiApiKey/pangyuApiKey）迁移
        if (merged.settings.grsaiApiKey != null) {
          merged.settings.providerKeys['grsai'] = merged.settings.grsaiApiKey
          delete merged.settings.grsaiApiKey
        }
        if (merged.settings.pangyuApiKey != null) {
          merged.settings.providerKeys['pangyu'] = merged.settings.pangyuApiKey
          delete merged.settings.pangyuApiKey
        }
        // 模型名兼容修正：
        if (merged.settings.provider === 'grsai' && !merged.settings.model) {
          merged.settings.model = 'gpt-image-2'
        }
        merged.settings.maxConcurrency=concurrencyLimit(merged.settings.maxConcurrency)
        merged.params=compatibleParams(merged.settings,{...DEFAULT_PARAMS,...merged.params})
        return merged
      },
    },
  ),
)

// ===== Actions =====

let uid = 0
function genId(): string {
  return (
    Date.now().toString(36) +
    (++uid).toString(36) +
    Math.random().toString(36).slice(2, 6)
  )
}

/** 从 File 对象添加输入图片 */
export async function addImageFromFile(file: File): Promise<string> {
  if (useStore.getState().inputImages.length >= 16) throw new Error('最多添加 16 张参考图')
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  const img: InputImage = {
    id: crypto.randomUUID ? crypto.randomUUID() : genId(),
    dataUrl,
  }
  imageCache.set(img.id, dataUrl)
  useStore.getState().addInputImage(img)
  return img.id
}

/**
 * 上传图片到服务端并保存到图片库
 * 返回上传后的远程 URL，如果上传失败则抛出异常
 */
export async function uploadToLibrary(file: File): Promise<string> {
  const { settings, showToast } = useStore.getState()

  if (!settings.apiKey) {
    showToast('请先配置 API Key', 'error')
    throw new Error('API Key 未配置')
  }

  // 先读取本地预览
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  // 上传到服务端
  const remoteUrl = await uploadImage(settings, file, file.name)
  const now = Date.now()

  const libImg: PhotoLibraryImage = {
    id: crypto.randomUUID ? crypto.randomUUID() : genId(),
    dataUrl,
    remoteUrl,
    uploadedAt: now,
    expiresAt: now + 72 * 60 * 60 * 1000, // 72 小时
    filename: file.name,
    fileSize: file.size,
  }

  useStore.getState().addPhotoLibraryImage(libImg)
  return remoteUrl
}

/**
 * 从图片库中选择图片作为参考图
 */
export function addLibraryImageToInput(libImg: PhotoLibraryImage) {
  const { inputImages, addInputImage, showToast } = useStore.getState()

  if (inputImages.length >= 16) {
    showToast('参考图数量已达上限（16 张）', 'error')
    return
  }

  if (inputImages.find((i) => i.id === libImg.id)) {
    showToast('该图片已在参考图中', 'info')
    return
  }

  addInputImage({
    id: libImg.id,
    dataUrl: libImg.dataUrl,
    remoteUrl: libImg.remoteUrl,
  })

  showToast('已添加到参考图', 'success')
}

/**
 * 清理图片库中过期的图片
 */
export function clearExpiredPhotos() {
  const { photoLibrary, setPhotoLibrary } = useStore.getState()
  const now = Date.now()
  const valid = photoLibrary.filter((p) => p.expiresAt > now)
  if (valid.length !== photoLibrary.length) {
    setPhotoLibrary(valid)
  }
}

/** 提交新任务（自动根据供应商选择同步/异步模式） */
const running = new Set<string>()
// Raising the limit fills free slots now. Lowering it never cancels paid requests.
useStore.subscribe((state,previous)=>{
  if(state.settings.maxConcurrency>previous.settings.maxConcurrency)queueMicrotask(pump)
})
const snapshot = () => useStore.getState().tasks.slice(0,1000)
const taskById = (id: string) => useStore.getState().tasks.find(t => t.id === id)
const active = (t: TaskRecord) => t.status === 'submitted' || t.status === 'in_progress'
let initialized: Promise<void> | undefined
const service = registerPlugin<{ setActive(options: { active: boolean }): Promise<void> }>('GenerationService')
let serviceActive = false
function background(enabled: boolean) {
  if (!Capacitor.isNativePlatform() || serviceActive === enabled) return
  serviceActive = enabled
  service.setActive({active:enabled}).catch(() => {
    serviceActive = false
    if (enabled) useStore.getState().showToast('后台服务不可用，请保持应用打开', 'info')
  })
}

function patch(id: string, changes: Partial<TaskRecord>) {
  const { tasks, setTasks } = useStore.getState()
  setTasks(tasks.map(t => t.id === id ? {...t,...changes} : t))
}

async function persistQueue() {
  try { await saveTasks(snapshot()) }
  catch { throw new Error('任务保存失败，请检查设备可用空间') }
}

function jobSettings(t: TaskRecord) {
  const current = useStore.getState().settings
  const provider = t.provider || current.provider
  const cfg = getProviderConfig({provider,customProviders:current.customProviders})
  const baseUrl = provider === current.provider ? current.baseUrl : cfg?.baseUrl
  const apiKey = provider === current.provider ? current.apiKey : current.providerKeys[provider]
  const mode = cfg?.isAsync ? 'async' : cfg?.apiStyle || 'openai'
  if (!cfg || !baseUrl || (t.job && (t.job.baseUrl !== baseUrl || t.job.mode !== mode)))
    throw new Error('原供应商地址或接口类型已变化，请恢复原配置')
  if (!apiKey) throw new Error('请先配置原供应商的密钥')
  return {...current,provider,baseUrl,apiKey,model:t.job?.model || current.model,timeout:t.job?.timeout || current.timeout}
}

export async function submitTask() {
  await initStore()
  const { settings, prompt, params, inputImages, maskImage, tasks, setTasks, showToast, setShowSettings } = useStore.getState()
  const cfg = getProviderConfig(settings)
  if (!cfg || !settings.apiKey.trim() || !settings.model.trim()) {
    setShowSettings(true)
    return showToast('请先配置供应商、密钥和模型','error')
  }
  const invalid=sizeError(settings,params.size,params.resolution)
  if(invalid)return showToast(invalid,'error')
  if (!prompt.trim() && !inputImages.length) return showToast('请输入提示词或添加参考图','error')
  const count=params.n
  if(!Number.isInteger(count)||count<1||count>MAX_BATCH)return showToast('请输入 1–'+MAX_BATCH+' 的整数','error')
  if (tasks.slice(1000-count).some(active)) return showToast('队列已满，请等待任务完成','error')
  if ((maskImage || inputImages.some(img=>img.markedRegion)) && !prompt.trim()) return showToast('请描述标记区域要改成什么','info')
  if (maskImage?.regionMode === 'pair' && inputImages.length >= 16) return showToast('双图改图需为标注图留一个位置，请移除一张参考图','info')
  if (maskImage && !inputImages.length) return showToast('请先添加局部重绘底图','error')
  const job: NonNullable<TaskRecord['job']> = {
    model:settings.model, baseUrl:settings.baseUrl, timeout:settings.timeout,
    mode:cfg.isAsync ? 'async' : cfg.apiStyle || 'openai',
    inputs:inputImages.map(img => ({...img})), mask:maskImage?.dataUrl, collage:!maskImage && settings.multiMode === 'collage',
    regionMode:maskImage?.regionMode, lockOutside:maskImage?.lockOutside,
  }
  const parent=tasks.find(t=>t.id===useStore.getState().editingId)
  if (useStore.getState().editingId && !parent) return showToast('上一版已删除，请结束改图后重新开始','error')
  if (parent && !prompt.trim()) return showToast('请描述这次想修改的内容','info')
  const batchId=count>1?genId():undefined
  const batch=Array.from({length:count}, ():TaskRecord => ({
    batchId, parentId:parent?.id, history:parent ? [...(parent.history || []),parent.prompt].slice(-12) : [],
    id:genId(), provider:settings.provider, job, prompt:prompt.trim(), params:{...params,n:1},
    inputImageIds:inputImages.map(i => i.id), inputRemoteUrls:[], outputUrls:[],
    status:'submitted', error:null, progress:0, createdAt:Date.now(), finishedAt:null, elapsed:null,
  }))
  setTasks([...batch,...tasks])
  hapticImpact('medium')
  try {
    await persistQueue()
    showToast(navigator.onLine ? (count>1?count+' 张已排队，最多同时生成 '+settings.maxConcurrency+' 张':'已加入生成队列') : '已排队，联网后继续','info')
    pump()
  } catch (err) {
    for(const item of batch)patch(item.id,{status:'failed',error:explainError(err)})
    showToast(explainError(err),'error')
  }
}

const pause = (ms:number) => new Promise(resolve => setTimeout(resolve,ms))
async function run(t:TaskRecord) {
  const id = t.id
  const started = Date.now()
  let sent = false
  try {
    const settings = jobSettings(t)
    if(!t.remoteTaskId){
      const invalid=sizeError(settings,t.params.size,t.params.resolution)
      if(invalid)throw Error(invalid)
    }
    const plan = planEdit(t.job?.inputs || [], t.job?.mask, t.job?.mode === 'grsai' || t.job?.mode === 'gemini', t.job)
    const requestPrompt = editPrompt(plan, t.prompt, t.params.exclude, t.parentId ? t.history || [] : undefined)
    const cfg = getProviderConfig(settings)!
    const job = t.job
    if (!job && !t.remoteTaskId) throw new Error('旧任务未保存参考图，请复用配置并重新添加图片')
    const check = () => {
      const current = taskById(id)
      if (!current || !active(current)) throw new Error('任务已移除')
    }
    const save = async (remoteTaskId:string, progress?:number) => {
      check()
      const current = taskById(id)!
      patch(id,{remoteTaskId, progress:Number.isFinite(progress) ? Math.min(99,Math.max(0,Number(progress))) : current.progress})
      if (current.remoteTaskId !== remoteTaskId) await persistQueue()
    }
    let inputs:string[] = []
    let compositeInputUrl:string|undefined
    if (!t.remoteTaskId && job) {
      for (const img of plan.images) {
        check()
        if (img.annotate) inputs.push(await renderRegion(img.dataUrl,job.mask!))
        else inputs.push(job.mask ? img.dataUrl : await compressImage(img.dataUrl))
      }
      if (job.collage && inputs.length > 1) {
        compositeInputUrl = await compositeImages(inputs,job.mask ? 'png' : t.params.output_format)
        inputs = [compositeInputUrl]
      }
    }
    // Commit the in-flight marker before the only paid POST.
    const mark = async () => {
      check()
      patch(id,{status:'in_progress'})
      await persistQueue()
      check()
      sent = true
    }
    let result: Partial<TaskRecord> = {}
    if (cfg.isAsync) {
      let remote = t.remoteTaskId
      if (!remote) {
        const upload = async (url:string, name:string) => uploadImage(settings,await (await fetch(url)).blob(),name)
        const urls:string[] = []
        for (const [index,url] of inputs.entries()) urls.push(await upload(url,'input-'+index+'.png'))
        const mask = plan.mask ? await upload(plan.mask,'mask.png') : undefined
        patch(id,{inputRemoteUrls:urls})
        await mark()
        remote = await submitGeneration(settings,requestPrompt,t.params,urls,mask)
        await save(remote)
      } else patch(id,{status:'in_progress'})
      const deadline = Date.now() + (settings.timeout || 300)*1000
      while (Date.now() < deadline) {
        check()
        let data
        try { data = await queryTask(settings,remote) }
        catch (err) {
          if (!isNetworkError(err) && !/HTTP (429|5\d\d)/.test(String(err))) throw err
        }
        if (data?.status === 'failed') throw new Error(data.fail_reason || data.error?.message || '生成失败')
        if (data?.status === 'completed') {
          result.outputUrls = data.result?.images?.flatMap(img => img.url || []) || []
          if (!result.outputUrls.length) throw new Error('接口未返回图片')
          break
        }
        if (data) await save(remote,data.progress)
        await pause(3000)
      }
      if (!result.outputUrls) throw new Error('任务查询超时')
    } else {
      if (t.remoteTaskId && cfg.apiStyle !== 'grsai') throw new Error('此供应商不支持查询原任务')
      if (!t.remoteTaskId) await mark()
      else patch(id,{status:'in_progress'})
      const output = await submitGenerationSync(settings,requestPrompt,t.params,inputs,plan.mask,{id:t.remoteTaskId,save})
      result = {outputUrls:output.images,usage:output.usage,revisedPrompt:output.revisedPrompt}
    }
    check()
    if (job?.mask && plan.lockOutside) {
      const outputs:string[] = []
      for (const candidate of result.outputUrls!) {
        check()
        outputs.push(await renderRegion(job.inputs[0].dataUrl,job.mask,candidate))
      }
      result.outputUrls = outputs
      check()
    }
    patch(id,{...result,compositeInputUrl,status:'completed',progress:100,finishedAt:Date.now(),elapsed:Date.now()-started})
    const msg = '生成完成，共 '+result.outputUrls!.length+' 张图片'
    const siblings=t.batchId ? useStore.getState().tasks.filter(x=>x.batchId===t.batchId) : []
    if(!siblings.some(active)){
      const summary=siblings.length ? '本批已完成 '+siblings.filter(x=>x.status==='completed').length+' / '+siblings.length+' 个任务' : msg
      useStore.getState().showToast(summary,'success')
      if (document.hidden) notifyTaskComplete('花海 AI',summary,Date.now()%100000)
    }
  } catch (err) {
    if (!taskById(id)) return
    const uncertain = sent && !taskById(id)?.remoteTaskId && !/HTTP 4(?!08)/.test(String(err))
    const error = explainError(err) + (uncertain ? '。可能已计费，请先核实再重新生成。' : '')
    patch(id,{status:'failed',error,uncertain,finishedAt:Date.now(),elapsed:Date.now()-started})
    useStore.getState().showToast(error,'error')
  } finally {
    if (taskById(id)) await persistQueue().catch(e => useStore.getState().showToast(explainError(e),'error'))
  }
}

function pump() {
  if (navigator.onLine !== false) {
    const {tasks,settings}=useStore.getState()
    const concurrency=concurrencyLimit(settings.maxConcurrency)
    for (const t of [...tasks].reverse()) {
      if (running.size >= concurrency) break
      if (!active(t) || running.has(t.id) || (t.status === 'in_progress' && !t.remoteTaskId)) continue
      running.add(t.id)
      background(true)
      void run(t).finally(() => { running.delete(t.id); pump() })
    }
  }
  if (!running.size) background(false)
}

export async function retryTask(id:string) {
  const t = taskById(id)
  if (!t || active(t) || running.has(id)) return
  const state = useStore.getState()
  if (!t.job && !t.remoteTaskId) {
    reuseConfig(t)
    state.showToast('旧任务请在创作页确认参考图后重新生成','info')
    return
  }
  const enqueue = () => {
    if (!taskById(id) || running.has(id)) return
    patch(id,{status:'submitted',progress:0,error:null,finishedAt:null,elapsed:null,uncertain:false,outputUrls:[]})
    void persistQueue().then(pump).catch(err => patch(id,{status:'failed',error:explainError(err)}))
  }
  if (t.remoteTaskId && t.status === 'failed') enqueue()
  else state.setConfirmDialog({title:'重新生成',message:'将按原配置提交新的计费请求，请确认原任务的扣费情况。',action:() => {
    patch(id,{remoteTaskId:undefined})
    enqueue()
  }})
}

export function resumeInProgressTasks(_fromBackground = false) {
  if (initialized) void initialized.then(() => { if (running.size) background(true); pump() })
}

export function initStore() {
  if (!initialized) initialized = (async () => {
    await Promise.all([initRemoteImageCache(), initThumbCache()])
    const tasks = await restoreTasks()
    for (const t of tasks) {
      if (active(t) && !t.remoteTaskId && (t.status === 'in_progress' || !t.job)) {
        Object.assign(t,{status:'failed',uncertain:true,finishedAt:Date.now(),error:'上次请求中断，无法确认是否已计费。请核对供应商记录，未自动重发。'})
      }
    }
    useStore.getState().setTasks(tasks)
    clearExpiredPhotos()
    if (tasks.some(t => t.uncertain)) await persistQueue().catch(() => {})
    pump()
  })()
  return initialized
}


/** 从 IndexedDB 恢复任务（首次运行时从 localStorage 迁移） */
export async function restoreTasks(): Promise<TaskRecord[]> {
  try {
    const tasks = await loadTasks<TaskRecord>()
    if (tasks.length > 0) return tasks
    // 首次启动：从 localStorage 迁移
    const migrated = await migrateFromLocalStorage<TaskRecord>()
    if (migrated.length > 0) return migrated
  } catch {
    /* ignore */
  }
  return []
}

/** 复用任务配置 */
export async function editFrom(task:TaskRecord,url:string) {
  const dataUrl=url.startsWith('data:') ? url : await fetchImageAsDataUrl(url)
  useStore.setState({editingId:task.id,inputImages:[{id:genId(),dataUrl}],maskImage:null,
    prompt:'',params:compatibleParams(useStore.getState().settings,{...task.params,n:1}),lightboxImageUrl:null,detailTaskId:null})
}

export async function favorites(ids:string[],value:boolean) {
  const selected=new Set(ids)
  const {tasks,setTasks,showToast}=useStore.getState()
  setTasks(tasks.map(t=>selected.has(t.id)?{...t,favorite:value}:t))
  try { await persistQueue() }
  catch { showToast('收藏写入失败，请检查存储空间','error') }
}

export function reuseConfig(task: TaskRecord) {
  useStore.setState({editingId:taskById(task.parentId || "")?.id})
  const { setPrompt, setParams, showToast } = useStore.getState()
  if (task.job) {
    useStore.getState().setInputImages(task.job.inputs)
    useStore.getState().setMaskImage(task.job.mask ? {id:genId(),dataUrl:task.job.mask,regionMode:task.job.regionMode,lockOutside:task.job.lockOutside} : null)
  }
  setPrompt(task.prompt)
  setParams({exclude:"", ...task.params})
  showToast('已复用配置到输入框', 'success')
}

/** 删除任务 */
export function removeTask(taskId: string) {
  const { tasks, setTasks, folders, setFolders, showToast } = useStore.getState()
  const deleted = tasks.find((t) => t.id === taskId)
  if (deleted && active(deleted)) return showToast('请等待任务结束后再删除','info')
  const remaining = tasks.filter((t) => t.id !== taskId)
  setTasks(remaining)
  saveTasks(remaining.slice(0, 1000)).catch(() => {})
  // 保存被删除任务原本所在的文件夹
  const affectedFolders = folders.filter((f) => f.taskIds.includes(taskId))
  // 从所有文件夹中移除该任务引用
  if (affectedFolders.length > 0) {
    setFolders(folders.map((f) => ({ ...f, taskIds: f.taskIds.filter((id) => id !== taskId) })))
  }
  showToast('记录已删除', 'success', {
    label: '撤销',
    onClick: () => {
      if (!deleted) return
      const { tasks: cur, setTasks: setT, folders: curF, setFolders: setF } = useStore.getState()
      const restored = [...cur, deleted].sort((a, b) => b.createdAt - a.createdAt)
      setT(restored)
      saveTasks(restored.slice(0, 1000)).catch(() => {})
      if (affectedFolders.length > 0) {
        setF(curF.map((f) => {
          const orig = affectedFolders.find((af) => af.id === f.id)
          return orig ? { ...f, taskIds: [...f.taskIds, taskId] } : f
        }))
      }
    },
  })
}

/** 批量删除任务 */
export function removeTasks(taskIds: string[]) {
  if (!taskIds.length) return
  const idSet = new Set(taskIds)
  const { tasks, setTasks, folders, setFolders, clearSelection, showToast } = useStore.getState()
  if (tasks.some(t=>idSet.has(t.id) && active(t))) return showToast('请取消选择排队或生成中的任务','info')
  const deleted = tasks.filter((t) => idSet.has(t.id))
  const remaining = tasks.filter((t) => !idSet.has(t.id))
  setTasks(remaining)
  saveTasks(remaining.slice(0, 1000)).catch(() => {})
  // 保存被删除任务原本所在的文件夹
  const affectedFolders = folders.filter((f) => f.taskIds.some((id) => idSet.has(id))).map((f) => ({
    id: f.id,
    taskIds: f.taskIds.filter((id) => idSet.has(id)),
  }))
  if (affectedFolders.length > 0) {
    setFolders(folders.map((f) => ({ ...f, taskIds: f.taskIds.filter((id) => !idSet.has(id)) })))
  }
  clearSelection()
  showToast(`已删除 ${idSet.size} 条记录`, 'success', {
    label: '撤销',
    onClick: () => {
      const { tasks: cur, setTasks: setT, folders: curF, setFolders: setF } = useStore.getState()
      const restored = [...cur, ...deleted].sort((a, b) => b.createdAt - a.createdAt)
      setT(restored)
      saveTasks(restored.slice(0, 1000)).catch(() => {})
      if (affectedFolders.length > 0) {
        setF(curF.map((f) => {
          const orig = affectedFolders.find((af) => af.id === f.id)
          return orig ? { ...f, taskIds: [...new Set([...f.taskIds, ...orig.taskIds])] } : f
        }))
      }
    },
  })
}

/** 批量移动任务到文件夹 */
export function moveTasksToFolder(taskIds: string[], folderId: string) {
  if (!taskIds.length) return
  const idSet = new Set(taskIds)
  const { folders, setFolders, clearSelection, showToast } = useStore.getState()
  setFolders(
    folders.map((f) => {
      if (f.id === folderId) {
        // 添加（去重）
        const merged = [...new Set([...f.taskIds, ...idSet])]
        return { ...f, taskIds: merged }
      }
      // 从其他文件夹移除
      return { ...f, taskIds: f.taskIds.filter((id) => !idSet.has(id)) }
    }),
  )
  clearSelection()
  showToast(`已移动 ${idSet.size} 个任务到文件夹`, 'success')
}

/** 清空所有数据 */
export async function clearAllData() {
  if (useStore.getState().tasks.some(active)) return useStore.getState().showToast('请等待任务结束后再清空数据','info')
  // 清空 IndexedDB（任务、远程图片缓存、缩略图缓存全部删除）
  await clearAllIndexedDB().catch(() => {})
  // 清空 localStorage（Zustand 持久化：设置、图片库、文件夹）
  try { localStorage.removeItem('huahai-ai-image-store') } catch { /* ignore */ }
  try { localStorage.removeItem('huahai-ai-image-dark-mode') } catch { /* ignore */ }
  // 清空内存缓存
  imageCache.clear()
  remoteImageCache.clear()
  thumbCache.clear()
  const { setTasks, clearInputImages, setSettings, setParams, setPhotoLibrary, setFolders, clearSelection, setSearchQuery, setMaskImage, showToast } = useStore.getState()
  setTasks([])
  clearInputImages()
  setMaskImage(null)
  useStore.setState({settings:{...DEFAULT_SETTINGS},editingId:undefined})
  setParams({ exclude:"", ...DEFAULT_PARAMS })
  setPhotoLibrary([])
  setFolders([])
  clearSelection()
  setSearchQuery('')
  showToast('所有数据已清空', 'success')
}

/**
 * 图片放大（Upscale）：将已完成任务的输出图作为参考图，以更高分辨率重新生成
 * @param imageUrl 要放大的图片 URL
 * @param prompt 原始 prompt
 * @param currentParams 当前参数（用于推断更高分辨率）
 */
export async function upscaleImage(
  imageUrl: string,
  prompt: string,
  currentParams: TaskParams,
) {
  const { showToast, setPrompt, addInputImage, setParams, setShowPhotoLibrary } =
    useStore.getState()

  // 确定目标分辨率：1k→2k→4k
  const resolutionOrder: Array<'1k' | '2k' | '4k'> = ['1k', '2k', '4k']
  const currentIdx = resolutionOrder.indexOf(currentParams.resolution)
  const targetRes = currentIdx < 2 ? resolutionOrder[currentIdx + 1] : '4k'

  // 下载图片到本地
  let dataUrl: string
  try {
    const resp = await fetch(imageUrl)
    const blob = await resp.blob()
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  } catch {
    showToast('图片下载失败，无法放大', 'error')
    return
  }

  const imgId = crypto.randomUUID ? crypto.randomUUID() : genId()
  imageCache.set(imgId, dataUrl)

  addInputImage({ id: imgId, dataUrl })
  setPrompt(`高清放大: ${prompt}`)
  setParams({
    size: currentParams.size,
    resolution: targetRes,
    quality: 'high',
    n: 1,
  })

  showToast(`已设置放大为 ${targetRes.toUpperCase()}，检查参数后点击生成`, 'success')
}

/** 从服务端拉取远程任务（通过 task_id 查询）并存入本地 */
export async function fetchRemoteTask(remoteTaskId: string) {
  const { settings, setTasks, showToast } = useStore.getState()

  if (!settings.apiKey) {
    showToast('请先在设置中配置 API Key', 'error')
    useStore.getState().setShowSettings(true)
    return
  }

  if (!remoteTaskId.trim()) {
    showToast('请输入有效的 task_id', 'error')
    return
  }

  try {
    const cfg = getProviderConfig(settings)
    if (cfg?.apiStyle === 'grsai') {
      const id = remoteTaskId.trim()
      const tasks = useStore.getState().tasks
      const existing = tasks.find(t => t.remoteTaskId === id && t.provider === settings.provider)
      if (existing) {
        if (existing.status === 'failed') await retryTask(existing.id)
        else showToast('该任务已在作品中','info')
        return
      }
      setTasks([{id:genId(),remoteTaskId:id,provider:settings.provider,prompt:'远程找回',params:{...DEFAULT_PARAMS},
        job:{mode:'grsai',model:settings.model,baseUrl:settings.baseUrl,inputs:[],collage:false,timeout:settings.timeout},
        inputImageIds:[],inputRemoteUrls:[],outputUrls:[],status:'submitted',error:null,progress:0,
        createdAt:Date.now(),finishedAt:null,elapsed:null},...tasks])
      await persistQueue()
      pump()
      showToast('正在查询原任务','info')
      return
    }
    const data = await queryTask(settings, remoteTaskId.trim())
    if (!data) {
      showToast('未找到该任务或查询失败', 'error')
      return
    }

    const tasks = useStore.getState().tasks
    const existing = tasks.find((t) => t.remoteTaskId === remoteTaskId.trim() && t.provider === settings.provider)
    if (existing) {
      // 更新已有任务
      const updated = tasks.map((t) =>
        t.remoteTaskId === remoteTaskId.trim() && t.provider === settings.provider
          ? {
              ...t,
              status: mapRemoteStatus(data.status),
              progress: data.status === 'completed' ? 100 : (data.progress ?? 0),
              outputUrls: extractImageUrls(data),
              error: data.fail_reason || data.error?.message || null,
              finishedAt: data.status === 'completed' || data.status === 'failed' ? Date.now() : null,
              elapsed: data.actual_time != null ? data.actual_time * 1000 : null,
            }
          : t,
      )
      setTasks(updated)
      saveTasksToLocal(updated)
      showToast('任务状态已更新', 'success')
      return
    }

    // 创建新任务记录
    const newTask: TaskRecord = {
      id: genId(),
      provider:settings.provider,
      remoteTaskId: remoteTaskId.trim(),
      prompt: '(远程拉取的任务)',
      params: { ...DEFAULT_PARAMS },
      inputImageIds: [],
      inputRemoteUrls: [],
      outputUrls: extractImageUrls(data),
      status: mapRemoteStatus(data.status),
      error: data.fail_reason || data.error?.message || null,
      progress: data.status === 'completed' ? 100 : (data.progress ?? 0),
      createdAt: Date.now(),
      finishedAt: data.status === 'completed' || data.status === 'failed' ? Date.now() : null,
      elapsed: data.actual_time != null ? data.actual_time * 1000 : null,
    }

    const newTasks = [newTask, ...tasks]
    setTasks(newTasks)
    saveTasksToLocal(newTasks)

    showToast('任务已拉取', 'success')
  } catch (err) {
    showToast(`拉取失败：${explainError(err)}`, 'error')
  }
}

function mapRemoteStatus(remoteStatus: string): TaskRecord['status'] {
  switch (remoteStatus) {
    case 'completed':
      return 'completed'
    case 'failed':
      return 'failed'
    case 'submitted':
      return 'submitted'
    case 'in_progress':
      return 'in_progress'
    default:
      return 'in_progress'
  }
}

function extractImageUrls(data: NonNullable<import('./types').TaskQueryResponse['data']>): string[] {
  if (data.result?.images) {
    return data.result.images.flatMap((img) => img.url || [])
  }
  return []
}

function saveTasksToLocal(tasks: TaskRecord[]) {
  saveTasks(tasks.slice(0, 1000)).catch(() => {})
}
