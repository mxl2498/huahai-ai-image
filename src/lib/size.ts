import { MAX_BATCH, RESOLUTION_MAP, BANANA_LONG, getImageCapabilities, getProviderConfig, isBanana3, type AppSettings, type TaskParams, type PrintSpec } from '../types'

const SIZE_PATTERN = /^\s*(\d+)\s*[xX×]\s*(\d+)\s*$/
const RATIO_ONLY_PATTERN = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/
const RATIO_PATTERN = /^\s*(\d+(?:\.\d+)?)\s*[:xX×]\s*(\d+(?:\.\d+)?)\s*$/

export type SizeTier = '1K' | '2K' | '4K'

function roundToMultiple(value: number, multiple: number) {
  return Math.max(multiple, Math.round(value / multiple) * multiple)
}

export function normalizeImageSize(size: string) {
  const trimmed = size.trim()
  const match = trimmed.match(SIZE_PATTERN)
  if (!match) return trimmed

  const width = roundToMultiple(Number(match[1]), 16)
  const height = roundToMultiple(Number(match[2]), 16)
  return `${width}x${height}`
}

export function parseRatio(ratio: string) {
  const match = ratio.match(RATIO_PATTERN)
  if (!match) return null

  const width = Number(match[1])
  const height = Number(match[2])
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }

  return { width, height }
}

export function formatImageRatio(width: number, height: number) {
  const roundedWidth = Math.round(width)
  const roundedHeight = Math.round(height)
  if (
    !Number.isFinite(roundedWidth) ||
    !Number.isFinite(roundedHeight) ||
    roundedWidth <= 0 ||
    roundedHeight <= 0
  ) {
    return ''
  }

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  const divisor = gcd(roundedWidth, roundedHeight)
  const simplifiedWidth = roundedWidth / divisor
  const simplifiedHeight = roundedHeight / divisor
  const simplified = `${simplifiedWidth}:${simplifiedHeight}`
  const commonRatios = [
    [1, 1], [4, 3], [3, 4], [3, 2], [2, 3],
    [16, 9], [9, 16], [21, 9], [9, 21],
  ]

  for (const [commonWidth, commonHeight] of commonRatios) {
    if (simplifiedWidth === commonWidth && simplifiedHeight === commonHeight) {
      return simplified
    }
  }

  const actualRatio = roundedWidth / roundedHeight
  const nearest = commonRatios
    .map(([commonWidth, commonHeight]) => ({
      label: `${commonWidth}:${commonHeight}`,
      delta: Math.abs(actualRatio - commonWidth / commonHeight) / (commonWidth / commonHeight),
    }))
    .sort((a, b) => a.delta - b.delta)[0]

  return nearest && nearest.delta <= 0.01 ? `≈${nearest.label}` : simplified
}

export function calculateImageSize(tier: SizeTier, ratio: string) {
  const parsed = parseRatio(ratio)
  if (!parsed) return null

  const { width: ratioWidth, height: ratioHeight } = parsed
  if (ratioWidth === ratioHeight) {
    const side = tier === '1K' ? 1024 : tier === '2K' ? 2048 : 3840
    return `${side}x${side}`
  }

  if (tier === '1K') {
    const shortSide = 1024
    const width = ratioWidth > ratioHeight
      ? roundToMultiple((shortSide * ratioWidth) / ratioHeight, 16)
      : shortSide
    const height = ratioWidth > ratioHeight
      ? shortSide
      : roundToMultiple((shortSide * ratioHeight) / ratioWidth, 16)
    return `${width}x${height}`
  }

  if (tier === '2K') {
    const shortSide = 2048
    const width = ratioWidth > ratioHeight
      ? roundToMultiple((shortSide * ratioWidth) / ratioHeight, 16)
      : shortSide
    const height = ratioWidth > ratioHeight
      ? shortSide
      : roundToMultiple((shortSide * ratioHeight) / ratioWidth, 16)
    return `${width}x${height}`
  }

  if (tier === '4K') {
    const shortSide = 3840
    const width = ratioWidth > ratioHeight
      ? roundToMultiple((shortSide * ratioWidth) / ratioHeight, 16)
      : shortSide
    const height = ratioWidth > ratioHeight
      ? shortSide
      : roundToMultiple((shortSide * ratioHeight) / ratioWidth, 16)
    return `${width}x${height}`
  }

  return null
}

/**
 * 将比例字符串（如 "16:9"）按分辨率档位转为像素尺寸（如 "2048x1152"）。
 * 如果 size 已是 WxH 像素格式，直接返回。
 * 如果无法转换（如 auto、未知比例），返回 null。
 */
export function ratioToPixels(size: string, resolution: string): string | null {
  // 已经是 WxH 格式
  if (SIZE_PATTERN.test(size)) return size

  // 比例格式
  const ratioMatch = size.match(RATIO_ONLY_PATTERN)
  if (!ratioMatch) return null

  const ratio = size.trim()
  const tier = resolution as '1k' | '2k' | '4k'
  const resolved = RESOLUTION_MAP[ratio]?.[tier]
  if (resolved) return resolved

  // 4k 不支持此比例时降级到 2k
  if (tier === '4k') {
    const fallback = RESOLUTION_MAP[ratio]?.['2k']
    if (fallback) return fallback
  }

  return calculateImageSize(tier.toUpperCase() as SizeTier, ratio) || null
}


type Tier = TaskParams['resolution']
export function exactRatio(w:number,h:number) {
  // Thousandths of a centimetre avoid floating-point noise in decimal orders.
  const a=Math.round(w*1000), b=Math.round(h*1000)
  let x=a,y=b
  while(y) [x,y]=[y,x%y]
  return (a/x)+':'+(b/x)
}

function limits(settings:AppSettings){
  const gpt=/gpt[- ]?image[- ]?2/i.test(settings.model)
  return gpt ? {step:16,min:655360,max:8294400,edge:3840,ratio:3}
    : {step:1,min:64*64,max:7680*7680,edge:7680,ratio:8}
}

function pixelError(w:number,h:number,settings:AppSettings){
  const {step,min,max,edge,ratio}=limits(settings)
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<64||Math.max(w,h)>edge)return '宽高各需在 64–'+edge+' 像素之间'
  if(w%step||h%step)return '宽高都应为 '+step+' 的倍数'
  if(Math.max(w/h,h/w)>ratio)return '宽高比超出 1:'+ratio+' 至 '+ratio+':1 的范围'
  if(w*h<min||w*h>max)return '总像素需在 '+min+' 至 '+max+' 之间'
  return ''
}

export function requestPixels(settings:AppSettings,size:string,tier:Tier){
  if(SIZE_PATTERN.test(size))return size.replace(/\s/g,'').replace(/[X×]/,'x')
  if(isBanana3(settings.model) && BANANA_LONG[size])return BANANA_LONG[size][tier]
  const pair=parseRatio(size==='auto'?'1:1':size)
  if(!pair)throw Error('比例必须是两个正数')
  const preset=RESOLUTION_MAP[size==='auto'?'1:1':size]?.[tier]
  if(preset)return preset
  const {width:w,height:h}=pair
  const {min,max,edge}=limits(settings)
  const target=tier==='4k'?3840:tier==='2k'?2048:1024
  const scale=Math.min(edge/Math.max(w,h),Math.sqrt(max/(w*h)),Math.max(target/Math.max(w,h),Math.sqrt(min/(w*h))))
  // Keep the ratio exact whenever a 16-pixel grid permits it.
  const [rw,rh]=exactRatio(w,h).split(':').map(Number)
  const exactUnits=Math.max(Math.ceil(Math.sqrt(min/(256*rw*rh))),Math.floor(Math.min(w*scale/(16*rw),h*scale/(16*rh))+1e-8))
  if(Number.isFinite(exactUnits) && exactUnits>0 && Math.max(rw,rh)*16*exactUnits<=Math.max(w,h)*scale*1.05 && Math.max(rw,rh)*16*exactUnits>=Math.max(w,h)*scale*.97 &&
      !pixelError(rw*16*exactUnits,rh*16*exactUnits,settings))
    return rw*16*exactUnits+'x'+rh*16*exactUnits
  const side=(v:number)=>Math.max(64,Math.round(v*scale/16)*16)
  let a=side(w),b=side(h)
  if(a*b<min){if(a>b)b+=16;else a+=16}
  if(a*b>max){if(a>b)a-=16;else b-=16}
  return a+'x'+b
}

export function sizeError(settings:AppSettings,size:string,tier:Tier){
  const caps=getImageCapabilities(settings)
  if(!caps.resolutions.includes(tier))return '当前模型不支持这个分辨率'
  if(size==='auto')return ''
  const pixels=size.match(SIZE_PATTERN)
  if(pixels)return caps.supportsCustomSize ? pixelError(+pixels[1],+pixels[2],settings) : '当前模型不支持自定义像素尺寸'
  const ratio=parseRatio(size)
  if(!ratio || !RATIO_ONLY_PATTERN.test(size) || Math.max(ratio.width,ratio.height)>10000000 || Math.min(ratio.width,ratio.height)<0.001)return '请输入有效的正数比例'
  if(caps.ratios.includes(size))return ''
  if(!caps.supportsCustomRatio || BANANA_LONG[size])return '当前模型不支持该比例'
  const bound=limits(settings).ratio
  const r=ratio.width/ratio.height
  if(!(r>=1/bound && r<=bound))return '宽高比需在 1:'+bound+' 至 '+bound+':1 之间'
  if(getProviderConfig(settings)?.apiStyle==='grsai')return ''
  const [w,h]=requestPixels(settings,size,tier).split('x').map(Number)
  return pixelError(w,h,settings)
}

export function matchPrint(settings:AppSettings,spec:PrintSpec,tier:Tier){
  const ratio=exactRatio(spec.width,spec.height)
  const caps=getImageCapabilities(settings)
  const target=spec.width/spec.height
  const distance=(s:string)=>{
    const p=parseRatio(s)
    return p ? Math.abs(Math.log((p.width/p.height)/target)) : Infinity
  }
  const nearest=caps.ratios.filter(r=>r!=='auto').sort((a,b)=>distance(a)-distance(b))[0]
  let size=nearest
  const bound=limits(settings).ratio
  const candidate=target>bound ? bound+':1' : target<1/bound ? '1:'+bound : ratio
  if(!sizeError(settings,ratio,tier))size=ratio
  else if(!sizeError(settings,candidate,tier) && distance(candidate)<distance(nearest))size=candidate
  else if(caps.supportsCustomSize){
    const px=requestPixels(settings,candidate,tier)
    if(!sizeError(settings,px,tier) && distance(px)<distance(nearest))size=px
  }
  if(!size)return null
  const protocol=getProviderConfig(settings)?.apiStyle
  const request=protocol==='grsai'||protocol==='gemini'?size:requestPixels(settings,size,tier)
  return {size,ratio,request,approximate:distance(request)>0.000001}
}

export function compatibleParams(settings:AppSettings,params:TaskParams):TaskParams {
  const caps=getImageCapabilities(settings)
  const resolution=caps.resolutions.includes(params.resolution)?params.resolution:caps.resolutions[0]
  const size=params.print ? matchPrint(settings,params.print,resolution)?.size ?? 'auto'
    : sizeError(settings,params.size,resolution)?'auto':params.size
  return {...params,size,resolution,n:Number.isInteger(params.n) && params.n>0 && params.n<=MAX_BATCH ? params.n : 1}
}
