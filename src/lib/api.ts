import type { AppSettings, ImageGenerationResponse, TaskQueryResponse, TaskParams, UploadImageResponse } from '../types'
import { RESOLUTION_MAP, getProviderConfig, isBanana3 } from '../types'
import { requestPixels, sizeError } from './size'

export function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '')
}

/**
 * 上传图片到当前供应商服务器，返回可公开访问的 URL
 * 使用当前供应商的 baseUrl 与 apiKey
 */
export async function uploadImage(
  settings: AppSettings,
  file: Blob | File,
  filename: string,
): Promise<string> {
  const formData = new FormData()
  formData.append('file', file, filename)

  const uploadBaseUrl = normalizeBaseUrl(settings.baseUrl)
  const uploadKey = settings.apiKey

  console.log('[uploadImage]', { url: `${uploadBaseUrl}/v1/uploads/images`, fileSize: file.size, fileType: file.type, filename })

  const response = await fetch(`${uploadBaseUrl}/v1/uploads/images`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${uploadKey}`,
    },
    body: formData,
  })

  if (!response.ok) {
    let errorMsg = `上传失败：HTTP ${response.status}`
    try {
      const errJson = await response.json()
      if (errJson.error?.message) errorMsg = `HTTP ${response.status} ${errJson.error.message}`
    } catch {
      /* ignore */
    }
    throw new Error(errorMsg)
  }

  const payload = (await response.json()) as UploadImageResponse
  if (!payload.url) {
    throw new Error(payload.error?.message || '上传返回异常')
  }
  return payload.url
}

/**
 * 提交图像生成任务（异步模式）
 * 返回 task_id
 */
export async function submitGeneration(
  settings: AppSettings,
  prompt: string,
  params: TaskParams,
  imageUrls: string[],
  maskUrl?: string,
): Promise<string> {
  const invalid=sizeError(settings,params.size,params.resolution)
  if(invalid)throw Error(invalid)
  const body: Record<string, unknown> = {
    model: settings.model,
    prompt: prompt.trim(),
    size: requestPixels(settings,params.size,params.resolution),
    quality: params.quality,
    output_format: params.output_format,
    moderation: params.moderation,
    background: params.background,
  }

  // resolution 字段
  if (params.resolution) {
    body.resolution = params.resolution
  }

  // output_compression
  if (params.output_format !== 'png' && params.output_compression != null) {
    body.output_compression = params.output_compression
  }

  // n
  if (params.n > 1) {
    body.n = params.n
  }

  // 参考图
  if (imageUrls.length > 0) {
    body.image_urls = imageUrls
  }

  // 遮罩图
  if (maskUrl) {
    body.mask_url = maskUrl
  }

  const response = await submitOnce(`${normalizeBaseUrl(settings.baseUrl)}/v1/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  }, (settings.timeout || 300) * 1000)

  if (!response.ok) {
    let errorMsg = `HTTP ${response.status}`
    let errorBody = ''
    try {
      const errJson = await response.json()
      if (errJson.error?.message) {
        errorMsg = `HTTP ${response.status} ${errJson.error.message}`
      } else {
        errorBody = JSON.stringify(errJson)
      }
    } catch {
      try { errorBody = await response.text() } catch { /* ignore */ }
    }
    if (!errorMsg.startsWith('HTTP') && errorBody) {
      const clean = errorBody.trim()
      if (clean.length > 0 && clean.length < 200) errorMsg = `HTTP ${response.status} ${clean}`
    }
    console.error('[submitGeneration] error', { status: response.status, statusText: response.statusText, errorMsg })
    throw new Error(errorMsg)
  }

  const payload = (await response.json()) as ImageGenerationResponse

  if (payload.error) {
    throw new Error(payload.error.message)
  }

  const taskId = payload.data?.[0]?.task_id
  if (!taskId) {
    throw new Error('接口未返回 task_id')
  }

  return taskId
}

/**
 * 查询任务状态
 */
export async function queryTask(
  settings: AppSettings,
  taskId: string,
): Promise<TaskQueryResponse['data']> {
  const response = await fetch(
    `${normalizeBaseUrl(settings.baseUrl)}/v1/tasks/${encodeURIComponent(taskId)}?language=zh`,
    {
      method: 'GET',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        'Cache-Control': 'no-store',
      },
    },
  )

  if (!response.ok) {
    let errorMsg = `HTTP ${response.status}`
    try {
      const errJson = await response.json()
      if (errJson.error?.message) errorMsg = `HTTP ${response.status} ${errJson.error.message}`
    } catch {
      /* ignore */
    }
    throw new Error(errorMsg)
  }

  const payload = (await response.json()) as TaskQueryResponse

  if (payload.error) {
    throw new Error(payload.error.message)
  }

  return payload.data
}

/**
 * 批量查询任务状态（多个 task_id 并发查询）
 */
export async function batchQueryTasks(
  settings: AppSettings,
  taskIds: string[],
): Promise<Map<string, NonNullable<TaskQueryResponse['data']>>> {
  const results = new Map<string, NonNullable<TaskQueryResponse['data']>>()

  // 并发查询，每批最多 5 个
  const batchSize = 5
  for (let i = 0; i < taskIds.length; i += batchSize) {
    const batch = taskIds.slice(i, i + batchSize)
    const promises = batch.map(async (taskId) => {
      try {
        const data = await queryTask(settings, taskId)
        if (data) results.set(taskId, data)
      } catch {
        // 单个失败不影响其他
      }
    })
    await Promise.all(promises)
  }

  return results
}

/**
 * data URL 转 Blob（纯前端解析，无需网络请求）
 */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',', 2)
  if (!header || !base64) throw new Error('无效的 data URL 格式')
  const mime = header.match(/:(.*?);/)?.[1] || 'image/png'
  const binary = atob(base64)
  const array = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i)
  }
  return new Blob([array], { type: mime })
}

/** 最大上传尺寸（长边），超过则压缩 */
const MAX_UPLOAD_DIM = 2048

/**
 * 压缩图片：超过 maxDim 时等比缩小，导出为 JPEG 以减小体积
 * 返回 data URL（可能与输入相同，如果不需要压缩）
 */
export async function compressImage(
  dataUrl: string,
  maxDim: number = MAX_UPLOAD_DIM,
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img
      // 不需要压缩
      if (w <= maxDim && h <= maxDim) {
        resolve(dataUrl)
        return
      }
      const scale = maxDim / Math.max(w, h)
      const cw = Math.round(w * scale)
      const ch = Math.round(h * scale)
      const canvas = document.createElement('canvas')
      canvas.width = cw
      canvas.height = ch
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, cw, ch)
      resolve(canvas.toDataURL('image/jpeg', 0.9))
    }
    img.onerror = () => resolve(dataUrl) // 解析失败则原样返回
    img.src = dataUrl
  })
}

/**
 * 解析同步 API 响应（适用于 generations / edits 返回的 OpenAI 兼容格式）
 */
async function parseSyncResponse(
  response: Response,
  mime: string,
  url: string,
): Promise<import('../types').SyncGenerationResult> {
  if (!response.ok) {
    let errorMsg = `[${url}] HTTP ${response.status}`
    let errorBody = ''
    try {
      errorBody = await response.text()
      console.error('[parseSyncResponse] HTTP error', { status: response.status, statusText: response.statusText, body: errorBody.slice(0, 500) })
      // 尝试解析 JSON 错误消息
      try {
        const errJson = JSON.parse(errorBody)
        if (errJson.error?.message) errorMsg = `HTTP ${response.status} ${errJson.error.message}`
      } catch {
        // 非 JSON 响应（如 DM-Fox 的纯文本错误）→ 直接用响应体作为错误信息
        const clean = errorBody.trim()
        if (clean && clean.length > 0 && clean.length < 200) {
          errorMsg = `HTTP ${response.status} ${clean}`
        }
      }
    } catch {
      /* 无法读取响应体 */
    }
    throw new Error(errorMsg)
  }

  const payload = (await response.json()) as import('../types').SyncImageApiResponse

  if (payload.error) {
    throw new Error(payload.error.message)
  }

  const data = payload.data
  if (!Array.isArray(data) || !data.length) {
    throw new Error('接口未返回图片数据')
  }

  const images: string[] = []
  let revisedPrompt: string | undefined

  for (const item of data) {
    if (!revisedPrompt && item.revised_prompt) {
      revisedPrompt = item.revised_prompt
    }

    if (item.b64_json) {
      const actual = item.b64_json.startsWith('iVBOR') ? 'image/png' :
        item.b64_json.startsWith('/9j/') ? 'image/jpeg' : item.b64_json.startsWith('UklG') ? 'image/webp' : mime
      const prefix = item.b64_json.startsWith('data:') ? '' : `data:${actual};base64,`
      images.push(`${prefix}${item.b64_json}`)
      continue
    }
    if (item.url && /^https?:\/\//i.test(item.url)) {
      images.push(await fetchImageAsDataUrl(item.url))
    }
  }

  if (!images.length) {
    throw new Error('接口未返回可用图片数据')
  }

  return { images, revisedPrompt, usage: payload.usage }
}

// 服务端可能已接受计费请求，即使客户端没有收到响应也不能自动重发。
async function submitOnce(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err) {
    const reason = controller.signal.aborted ? '请求超时' : '连接中断'
    throw new Error(reason + '，请先在供应商平台确认是否已生成，再决定是否重试。')
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 同步图像生成（统一入口）
 *
 * - apiStyle=grsai：走 GRSAI 专属接口 POST /v1/api/generate
 * - apiStyle=openai（默认）：OpenAI 兼容
 *   - 文生图：POST /v1/images/generations（JSON body）
 *   - 图生图：POST /v1/images/edits（multipart/form-data，独立参考图 + 可选遮罩）
 */
export async function submitGenerationSync(
  settings: AppSettings,
  prompt: string,
  params: TaskParams,
  /** 输入图片的 base64 data URL 列表（按选择顺序提交） */
  inputImageDataUrls?: string[],
  /** 遮罩图 data URL（仅 edits 模式有效） */
  maskDataUrl?: string,
  tracking?: Tracking,
): Promise<import('../types').SyncGenerationResult> {
  const invalid=sizeError(settings,params.size,params.resolution)
  if(invalid && !tracking?.id)throw Error(invalid)
  if(getProviderConfig(settings)?.apiStyle==='gemini'){
    if(maskDataUrl)throw Error('Gemini 原生接口请使用标注图改图')
    return generateGemini(settings,prompt,params,inputImageDataUrls || [])
  }
  // GRSAI 专属接口
  const cfg = getProviderConfig({ provider: settings.provider, customProviders: settings.customProviders })
  if (cfg?.apiStyle === 'grsai') {
    return generateGrsai(settings, prompt, params, inputImageDataUrls, tracking)
  }

  const mimeMap: Record<string, string> = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
  }
  const mime = mimeMap[params.output_format] || 'image/png'

  const resolvedSize = requestPixels(settings,params.size,params.resolution)

  const hasInput = inputImageDataUrls && inputImageDataUrls.length > 0

  const timeoutMs = (settings.timeout || 300) * 1000

  // Capacitor 环境下没有 Vite proxy，需要直连
  const isCapacitor = !!(window as any).Capacitor?.isNativePlatform?.()
  // Vite dev proxy 仅开发环境可用；生产构建 / Capacitor 直连 API
  const syncUrl = (endpoint: string) =>
    `${normalizeBaseUrl(settings.baseUrl)}/v1/${endpoint}`

  if (hasInput) {
    // 路径 A — 图生图：POST /v1/images/edits（multipart/form-data）
    const apiUrl = syncUrl('images/edits')
    const formData = new FormData()
    inputImageDataUrls.forEach((url, index) => {
      const blob = dataUrlToBlob(url)
      const ext = blob.type.split('/')[1] || 'png'
      formData.append(inputImageDataUrls.length > 1 ? 'image[]' : 'image', blob, `input-${index+1}.${ext}`)
    })
    formData.append('prompt', prompt.trim())
    formData.append('model', settings.model)
    formData.append('n', String(params.n || 1))
    formData.append('size', resolvedSize)
    if (params.output_format && params.output_format !== 'png') formData.append('output_format',params.output_format)
    if (params.quality && params.quality !== 'auto') {
      formData.append('quality', params.quality)
    }
    if (maskDataUrl) {
      formData.append('mask', dataUrlToBlob(maskDataUrl), 'mask.png')
    }

    try {
      return parseSyncResponse(
        await submitOnce(apiUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${settings.apiKey}` },
          body: formData,
        }, timeoutMs),
        mime,
        apiUrl,
      )
    } catch (err) {
      throw new Error(`[POST ${apiUrl}] ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // 路径 B — 文生图：POST /v1/images/generations（JSON body）
  const apiUrl = syncUrl('images/generations')
  const reqBody = JSON.stringify({
    model: settings.model,
    prompt: prompt.trim(),
    size: resolvedSize,
    ...(params.output_format && params.output_format !== 'png' ? {output_format:params.output_format} : {}),
    quality: params.quality,
    n: params.n || 1,
  })
  console.log('[submitGenerationSync:generations]', { apiUrl, timeoutMs, isCapacitor: isCapacitor })

  try {
    return parseSyncResponse(
      await submitOnce(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: reqBody,
      }, timeoutMs),
      mime,
      apiUrl,
    )
  } catch (err) {
    throw new Error(`[POST ${apiUrl}] ${err instanceof Error ? err.message : String(err)}`)
  }
}

/**
 * 查询用户余额
 */
export async function queryBalance(settings: AppSettings): Promise<import('../types').BalanceResponse> {
  const response = await fetch(`${normalizeBaseUrl(settings.baseUrl)}/v1/user/balance`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      'Cache-Control': 'no-store',
    },
  })

  if (!response.ok) {
    let errorMsg = `HTTP ${response.status}`
    try {
      const errJson = await response.json()
      if (errJson.error?.message) errorMsg = `HTTP ${response.status} ${errJson.error.message}`
    } catch {
      /* ignore */
    }
    throw new Error(errorMsg)
  }

  return (await response.json()) as import('../types').BalanceResponse
}

/**
 * 将远程图片 URL 转为 data URL（用于本地预览）
 */
export async function fetchImageAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(90000) })
  if (!response.ok) {
    throw new Error(`图片下载失败：HTTP ${response.status}`)
  }
  const blob = await response.blob()
  if (!blob.size || /^(text\/|application\/(?:json|xml|.*\+json))/i.test(blob.type)) {
    throw new Error('下载内容为空或不是图片')
  }
  return blobToDataUrl(blob)
}

// ===== 模型列表 =====

export interface ModelsResult {
  /** 展示用（含 id 与可选 name） */
  models: { id: string; label: string }[]
  /** 原始 id 列表 */
  raw: string[]
}

/**
 * 从服务器拉取可用模型列表（OpenAI 兼容 /v1/models）
 * 兼容多种返回格式：{data:[...]}、{models:[...]}、纯数组
 */
export async function fetchModels(settings: AppSettings): Promise<ModelsResult> {
  const base = normalizeBaseUrl(settings.baseUrl)
  if(getProviderConfig(settings)?.apiStyle==='gemini'){
    const raw:string[]=[]
    let token=''
    const seen=new Set<string>()
    do {
      seen.add(token)
      const url=geminiBase(base)+'/models?pageSize=100'+(token?'&pageToken='+encodeURIComponent(token):'')
      const response=await fetch(url,{headers:{'x-goog-api-key':settings.apiKey},signal:AbortSignal.timeout(20000)})
      if(!response.ok)throw Error('HTTP '+response.status)
      const page=await response.json()
      for(const m of page.models || []){
        if(typeof m.name==='string' && (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')))
          raw.push(m.name.replace(/^models\//,''))
      }
      token=page.nextPageToken || ''
    }while(token && raw.length<1000 && !seen.has(token) && seen.size<20)
    if(!raw.length)throw Error('未获取到可用模型')
    return {raw,models:raw.map(id=>({id,label:id}))}
  }
  const response = await fetch(`${base}/v1/models`, {
    signal: AbortSignal.timeout(20000),
    method: 'GET',
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      'Cache-Control': 'no-store',
    },
  })

  if (!response.ok) {
    let errorMsg = `获取模型列表失败：HTTP ${response.status}`
    try {
      const errJson = await response.json()
      if (errJson.error?.message) errorMsg = `HTTP ${response.status} ${errJson.error.message}`
    } catch {
      /* ignore */
    }
    throw new Error(errorMsg)
  }

  const payload: any = await response.json()
  const raw: string[] = []
  const models: { id: string; label: string }[] = []

  let list: any[] | null = null
  if (Array.isArray(payload?.data)) list = payload.data
  else if (Array.isArray(payload?.models)) list = payload.models
  else if (Array.isArray(payload)) list = payload

  if (list) {
    for (const m of list) {
      const id = typeof m === 'string' ? m : m?.id
      if (!id) continue
      raw.push(String(id))
      const name = typeof m === 'string' ? undefined : m?.name
      models.push({ id: String(id), label: name ? `${name} (${id})` : String(id) })
    }
  }

  if (models.length === 0) {
    throw new Error('未获取到模型列表（接口返回格式不兼容）')
  }
  return { models, raw }
}

// ===== GRSAI 专属接口 =====

interface GrsaiResult {
  id?: string
  status?: string
  results?: Array<{ url?: string }>
  progress?: number
  error?: string
}

/**
 * GRSAI 图片生成：POST /v1/api/generate
 * 参数：model / prompt / images[]（base64 或 url）/ aspectRatio（比例或像素值）/ replyType（json|stream|async）
 * replyType=json 同步返回最终结果；若返回 running 则轮询 /v1/api/result?id= 查询
 */
interface Tracking {
  id?: string
  save: (id: string, progress?: number) => Promise<void>
}

export async function generateGrsai(
  settings: AppSettings,
  prompt: string,
  params: TaskParams,
  inputImageDataUrls?: string[],
  tracking?: Tracking,
): Promise<import('../types').SyncGenerationResult> {
  const base = normalizeBaseUrl(settings.baseUrl)

  // Banana 3 专属接口优先传比例和清晰度，其他 GRSAI 模型沿用像素兼容格式。
  const banana3 = isBanana3(settings.model)
  const tier = (params.resolution as '1k' | '2k' | '4k') || '1k'
  const aspectRatio = params.size === 'auto'
    ? (banana3 ? 'auto' : RESOLUTION_MAP['1:1']?.[tier] || 'auto')
    : params.size

  const body: Record<string, unknown> = {
    model: settings.model,
    prompt: prompt.trim(),
    images: inputImageDataUrls || [],
    aspectRatio,
    ...(banana3 ? {imageSize:tier.toUpperCase()} : {}),
    replyType: tracking ? 'async' : 'json',
  }

  let j: GrsaiResult
  if (tracking?.id) {
    j = { status: 'running', id: tracking.id }
  } else {
    const res = await submitOnce(`${base}/v1/api/generate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, (settings.timeout || 300) * 1000)
    if (!res.ok) {
      const error = await res.json().catch(() => null)
      throw new Error('HTTP ' + res.status + ' ' + (error?.error?.message || error?.message || ''))
    }
    j = await res.json()
    if (j.id && tracking) await tracking.save(j.id)
  }

  // 异步（running）：轮询查询接口
  if (j.id && !['succeeded','failed','violation'].includes(j.status || '') && !j.results?.length) {
    const deadline = Date.now() + (settings.timeout || 300) * 1000
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000))
      const q = await fetch(`${base}/v1/api/result?id=${encodeURIComponent(j.id!)}`, {
        headers: { Authorization: `Bearer ${settings.apiKey}` },
        signal: AbortSignal.timeout(Math.max(1,Math.min(30000,deadline-Date.now()))),
      }).catch(() => null)
      if (!q || q.status === 429 || q.status >= 500) continue
      if (!q.ok) throw new Error(`查询任务 ${j.id} 失败（HTTP ${q.status}）`)
      const qj = (await q.json().catch(() => null)) as GrsaiResult | null
      if (!qj) continue
      if (qj.status === 'succeeded') { j = qj; break }
      if (qj.status === 'failed' || qj.status === 'violation') {
        throw new Error(qj.error || '生成失败')
      }
      if (qj.progress != null) await tracking?.save(j.id!, Number(qj.progress))
    }
    if (j.status !== 'succeeded') throw new Error(`任务超时（${settings.timeout}秒）`)
  }

  if (j.status === 'violation' || j.status === 'failed') {
    throw new Error(j.error || '生成失败')
  }

  const urls = (j.results || []).map((r) => r?.url).filter(Boolean) as string[]
  if (!urls.length) throw new Error('接口未返回图片')

  // 下载图片转 dataURL
  const images: string[] = []
  for (const url of urls) {
    try {
      images.push(await fetchImageAsDataUrl(url))
    } catch { /* skip */ }
  }
  if (!images.length) throw new Error('图片下载失败')
  return { images }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}


function geminiBase(url:string){
  const root=normalizeBaseUrl(url)
  return /\/v1(beta)?$/.test(root)?root:root+'/v1beta'
}

async function geminiContent(settings:AppSettings,prompt:string,inputs:string[],generationConfig:object){
  const model=settings.model.replace(/^models\//,'')
  const parts:unknown[]=inputs.map(url=>{
    const match=/^data:(image\/[\w.+-]+);base64,(.+)$/.exec(url)
    if(!match)throw Error('Gemini 参考图需为本地图片')
    return {inlineData:{mimeType:match[1],data:match[2]}}
  })
  if(prompt.trim())parts.push({text:prompt.trim()})
  const url=geminiBase(settings.baseUrl)+'/models/'+encodeURIComponent(model)+':generateContent'
  const response=await submitOnce(url,{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':settings.apiKey},
    body:JSON.stringify({contents:[{role:'user',parts}],generationConfig})
  },(settings.timeout||300)*1000)
  const data=await response.json().catch(()=>null)
  if(!response.ok)throw Error('HTTP '+response.status+' '+(data?.error?.message||''))
  return data
}

export async function geminiText(settings:AppSettings,prompt:string,inputs:string[]){
  const data=await geminiContent(settings,prompt,inputs,{responseModalities:['TEXT']})
  const parts: {thought?:boolean;text?:string}[]=data?.candidates?.[0]?.content?.parts || []
  const text=parts.filter(p=>!p.thought && p.text).map(p=>p.text).join('').trim()
  if(!text)throw Error('Gemini 未返回文本，请检查助手模型')
  return text
}

async function generateGemini(settings:AppSettings,prompt:string,params:TaskParams,inputs:string[]){
  const imageConfig={
    ...(params.size!=='auto'?{aspectRatio:params.size}:{}),
    ...(/2[.]5-flash-image/i.test(settings.model)?{}:{imageSize:params.resolution.toUpperCase()})
  }
  const data=await geminiContent(settings,prompt,inputs,{responseModalities:['TEXT','IMAGE'],imageConfig})
  const images:string[]=[]
  for(const candidate of data?.candidates || []){
    for(const part of candidate.content?.parts || []){
      if(part.thought)continue
      const blob=part.inlineData || part.inline_data
      const mime=blob?.mimeType || blob?.mime_type || 'image/png'
      if(blob?.data && /^image\//.test(mime))images.push('data:'+mime+';base64,'+blob.data)
    }
  }
  if(!images.length)throw Error('Gemini 未返回图片，请核对模型是否支持生图或调整提示词')
  return {images}
}
