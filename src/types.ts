// ===== 供应商 =====

export interface ProviderConfig {
  /** 唯一标识（用户自定义时自动生成） */
  key: string
  label: string
  baseUrl: string
  model: string
  isAsync: boolean
  /**
   * 调用方式：
   * - openai（默认）：统一 OpenAI 兼容生图 /v1/images/generations + /v1/images/edits
   * - grsai：GRSAI 专属接口 /v1/api/generate（参数 model/prompt/images/aspectRatio/replyType）
   */
  apiStyle?: 'openai' | 'grsai' | 'gemini'
  /** 站点文档支持的模型清单（无 /v1/models 接口时作为内置列表兜底） */
  builtinModels?: string[]
  /** 能力声明，未填写时按接口类型采用保守默认值 */
  supportsCustomSize?: boolean
  supportsCustomRatio?: boolean
  supportedRatios?: string[]
  supportedResolutions?: Array<'1k' | '2k' | '4k'>
}

export interface ImageCapabilities {
  ratios: string[]
  supportsCustomSize: boolean
  supportsCustomRatio: boolean
  resolutions: Array<'1k' | '2k' | '4k'>
}

export function getImageCapabilities(settings: { provider: string; model: string; customProviders?: ProviderConfig[] }): ImageCapabilities {
  const provider = getProviderConfig(settings)
  const banana = isBanana3(settings.model)
  const native = provider?.apiStyle === 'gemini'
  const openai = (provider?.apiStyle ?? 'openai') === 'openai'
  const long = banana || (native && /banana[-_. ]?2[.]1|3[.]1-flash-image/i.test(settings.model))
  const standard = (native || banana) ? SUPPORTED_RATIOS.filter(r=>!['2:1','1:2','9:21'].includes(r)) : SUPPORTED_RATIOS
  const ratios = [...new Set(['auto',...(provider?.supportedRatios?.length ? provider.supportedRatios :
    [...standard,...(long ? Object.keys(BANANA_LONG) : [])])])].filter(r=>long || !BANANA_LONG[r])
  const fixed = native && /2[.]5-flash-image/i.test(settings.model)
  return {
    ratios,
    supportsCustomSize: !native && (provider?.supportsCustomSize ?? (openai && !banana)),
    supportsCustomRatio: !native && (provider?.supportsCustomRatio ?? (openai && !banana)),
    resolutions: fixed ? ['1k'] : provider?.supportedResolutions?.length ? provider.supportedResolutions : ['1k','2k','4k'],
  }
}

/** 默认供应商（可删除，但恢复出厂即还原）。model 留空：不预设默认模型，由用户拉取或手动输入 */
export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    key: 'grsai',
    label: 'GRSAI',
    baseUrl: 'https://grsaiapi.com',
    // 默认模型可通过模型列表或手动输入修改
    model: 'gpt-image-2',
    isAsync: false,
    apiStyle: 'grsai',
  },
  {
    key: 'pangyu',
    label: 'PangYu',
    baseUrl: 'https://api.pangyu.asia',
    // New API 类站点：/v1/models 返回的是分组名（group），调用时使用分组名
    model: '',
    isAsync: false,
  },
]

/**
 * 获取当前供应商的完整配置（默认项 + 用户自定义项合并）
 */
export function getProviderConfig(settings: { provider: string; customProviders?: ProviderConfig[] }): ProviderConfig | undefined {
  const all = getAllProviders(settings.customProviders)
  return all.find((p) => p.key === settings.provider)
}

/** 获取全部供应商列表（自定义项覆盖同名默认项） */
export function getAllProviders(customProviders?: ProviderConfig[]): ProviderConfig[] {
  const customs = customProviders || []
  const overridden = new Set(customs.map((c) => c.key))
  return [...DEFAULT_PROVIDERS.filter((d) => !overridden.has(d.key)), ...customs]
}

// ===== 设置 =====
export const MAX_CONCURRENCY = 8
export function concurrencyLimit(value:unknown):number {
  return typeof value==='number' && Number.isInteger(value) && value>=1 && value<=MAX_CONCURRENCY ? value : 2
}

export interface AppSettings {
  maxConcurrency: number
  accent?: 'orange' | 'blue' | 'jade'
  assistantProvider?: string
  assistantModel?: string
  /** 当前供应商 key */
  provider: string
  baseUrl: string
  apiKey: string
  /** 各供应商独立保存的 API Key（key → provider key） */
  providerKeys: Record<string, string>
  providerModels?: Record<string,string>
  multiMode?: "native" | "collage"
  /** 用户自定义/修改过的供应商 */
  customProviders: ProviderConfig[]
  model: string
  timeout: number
  /** 自更新检查的 GitHub 仓库（owner/repo，留空则跳过检查） */
  updateRepo: string
}

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'grsai',
  baseUrl: 'https://grsaiapi.com',
  apiKey: '',
  providerKeys: {},
  customProviders: [],
  model: 'gpt-image-2',
  timeout: 300,
  maxConcurrency: 2,
  updateRepo: 'mxl2498/huahai-ai-image',
}

// ===== 任务参数 =====
export interface PrintSpec { width:number; height:number; dpi:number }
export interface TaskParams {
  exclude?: string
  print?: PrintSpec
  size: string
  resolution: '1k' | '2k' | '4k'
  quality: 'auto' | 'low' | 'medium' | 'high'
  background: 'auto' | 'opaque' | 'transparent'
  output_format: 'png' | 'jpeg' | 'webp'
  output_compression: number | null
  moderation: 'auto' | 'low'
  n: number
}

export const DEFAULT_PARAMS: TaskParams = {
  size: 'auto',
  resolution: '1k',
  quality: 'auto',
  background: 'auto',
  output_format: 'png',
  output_compression: null,
  moderation: 'auto',
  n: 1,
}

// ===== 输入图片 =====
export type RegionMode = 'pair' | 'marked' | 'mask'
export interface RegionOptions {
  regionMode?: RegionMode
  lockOutside?: boolean
}

export interface InputImage {
  markedRegion?: boolean
  id: string
  dataUrl: string
  /** 上传后服务端返回的 URL */
  remoteUrl?: string
}

// ===== 图片库 =====
export interface PhotoLibraryImage {
  id: string
  /** 本地预览 dataUrl */
  dataUrl: string
  /** 服务端公开访问 URL（72 小时有效） */
  remoteUrl: string
  /** 上传时间戳 */
  uploadedAt: number
  /** 过期时间戳 */
  expiresAt: number
  /** 文件名 */
  filename: string
  /** 文件大小(bytes) */
  fileSize: number
}

// ===== 任务记录 =====
export type TaskStatus = 'submitted' | 'in_progress' | 'completed' | 'failed'

export const MAX_BATCH = 32

export interface TaskRecord {
  batchId?: string
  favorite?: boolean
  parentId?: string
  history?: string[]
  job?: RegionOptions & {
    model: string
    baseUrl: string
    mode: 'async' | 'grsai' | 'openai' | 'gemini'
    inputs: InputImage[]
    mask?: string
    collage: boolean
    timeout: number
  }
  uncertain?: boolean
  id: string
  remoteTaskId?: string
  prompt: string
  params: TaskParams
  inputImageIds: string[]
  inputRemoteUrls: string[]
  outputUrls: string[]
  status: TaskStatus
  error: string | null
  progress: number
  createdAt: number
  finishedAt: number | null
  elapsed: number | null
  /** 生成时使用的供应商 */
  provider?: string
  /** 多张参考图合成的拼图预览（DM-Fox 图生图） */
  compositeInputUrl?: string
  /** DM-Fox 等同步 API 返回的优化后提示词 */
  revisedPrompt?: string
  /** API 返回的 token 用量 */
  usage?: { input_tokens?: number; output_tokens?: number; images?: number }
}

// ===== 文件夹分组 =====
export interface Folder {
  id: string
  name: string
  taskIds: string[]
  createdAt: number
}

// ===== API 请求/响应 =====

export interface ImageGenerationResponse {
  code?: number
  data?: Array<{
    status: string
    task_id: string
  }>
  error?: {
    code: number
    message: string
    type: string
  }
}

export interface TaskQueryResponse {
  code?: number
  data?: {
    id: string
    status: string
    progress: number
    actual_time: number
    result?: {
      images: Array<{
        url: string[]
        expires_at: number
      }>
    }
    error?: {
      code: number
      message: string
      type: string
    }
    fail_reason?: string
  }
  error?: {
    code: number
    message: string
    type: string
  }
}

// ===== 同步 API 响应（OpenAI 兼容格式，用于 DM-Fox 等供应商）=====

export interface ImageResponseItem {
  b64_json?: string
  url?: string
  revised_prompt?: string
}

export interface SyncImageApiResponse {
  created?: number
  data: ImageResponseItem[]
  model?: string
  usage?: {
    input_tokens?: number
    output_tokens?: number
    images?: number
  }
  error?: {
    code: number
    message: string
    type: string
  }
}

/** 同步 API 生成结果（含额外元信息） */
export interface SyncGenerationResult {
  images: string[]
  revisedPrompt?: string
  usage?: SyncImageApiResponse['usage']
}

export interface UploadImageResponse {
  url: string
  filename: string
  content_type: string
  bytes: number
  created_at: number
  error?: {
    message: string
    type: string
  }
}

// ===== 余额查询 =====

export interface BalanceResponse {
  success: boolean
  message?: string
  remain_balance?: number
  used_balance?: number
  unlimited_quota?: boolean
  error?: {
    type: string
  }
}

// ===== 尺寸映射 =====
export const RESOLUTION_MAP: Record<string, Record<string, string | null>> = {
  '1:1':  { '1k': '1024x1024', '2k': '2048x2048', '4k': null },
  '3:2':  { '1k': '1536x1024', '2k': '2048x1360', '4k': null },
  '2:3':  { '1k': '1024x1536', '2k': '1360x2048', '4k': null },
  '4:3':  { '1k': '1024x768',  '2k': '2048x1536', '4k': null },
  '3:4':  { '1k': '768x1024',  '2k': '1536x2048', '4k': null },
  '5:4':  { '1k': '1280x1024', '2k': '2560x2048', '4k': null },
  '4:5':  { '1k': '1024x1280', '2k': '2048x2560', '4k': null },
  '16:9': { '1k': '1536x864',  '2k': '2048x1152', '4k': '3840x2160' },
  '9:16': { '1k': '864x1536',  '2k': '1152x2048', '4k': '2160x3840' },
  '2:1':  { '1k': '2048x1024', '2k': '2688x1344', '4k': '3840x1920' },
  '1:2':  { '1k': '1024x2048', '2k': '1344x2688', '4k': '1920x3840' },
  '21:9': { '1k': '2016x864',  '2k': '2688x1152', '4k': '3840x1648' },
  '9:21': { '1k': '864x2016',  '2k': '1152x2688', '4k': '1648x3840' },
}

export const SUPPORTED_RATIOS = [
  'auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5',
  '16:9', '9:16', '2:1', '1:2', '21:9', '9:21',
]

export function isBanana3(model: string) {
  return /banana[\s._-]*3(?!\d)/i.test(model)
}

// Nano Banana 3 pixel equivalents for adapters accepting only WxH.
export const BANANA_LONG: Record<string,Record<string,string>> = {
  '1:4': {'1k':'512x2048', '2k':'1024x4096', '4k':'2048x8192'},
  '4:1': {'1k':'2048x512', '2k':'4096x1024', '4k':'8192x2048'},
  '1:8': {'1k':'352x2816', '2k':'704x5632', '4k':'1408x11264'},
  '8:1': {'1k':'2816x352', '2k':'5632x704', '4k':'11264x1408'},
}
