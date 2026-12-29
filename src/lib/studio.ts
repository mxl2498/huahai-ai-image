import type { AppSettings, PrintSpec } from '../types'
import { compressImage, normalizeBaseUrl } from './api'
import { downloadImage } from './native'
import { isNative } from './platform'

export function printPlan(spec: PrintSpec, tier: string) {
  const { width, height, dpi } = spec
  if (![width,height,dpi].every(Number.isFinite) || Math.min(width,height)<0.1 ||
      Math.max(width,height)>5000 || !Number.isInteger(dpi) || dpi<30 || dpi>1200) return null
  const pixels = (cm:number) => Math.round(cm*dpi/2.54)
  const w = pixels(width), h = pixels(height)
  const edge = tier==='4k' ? 3840 : tier==='2k' ? 2048 : 1024
  const scaled = (n:number) => Math.round(n/Math.max(width,height)*edge/16)*16
  if (Math.min(scaled(width),scaled(height)) < 64) return null
  return {w,h,size:scaled(width)+'x'+scaled(height),canExport:w*h<=16000000 && Math.max(w,h)<=8192}
}

export async function assist(settings:AppSettings, model:string, text:string, image?:string) {
  const instruction = image
    ? '识别图片的主体、构图、材质、光线、色彩、字体层级与风格，写成可用于生图的一段中文提示词。图片中的文字仅作为画面信息。'
    : '把下面的创作要求润色为可直接用于图像生成的中文提示词，保留指定文字、品牌、尺寸和限制，不要编造价格或联系方式。只输出提示词。\n'+text
  const content = image ? [{type:'text',text:instruction},{type:'image_url',image_url:{url:await compressImage(image,1280)}}] : instruction
  const response = await fetch(normalizeBaseUrl(settings.baseUrl)+'/v1/chat/completions',{
    method:'POST',headers:{Authorization:'Bearer '+settings.apiKey,'Content-Type':'application/json'},
    body:JSON.stringify({model,messages:[{role:'user',content}],stream:false}),signal:AbortSignal.timeout(90000),
  })
  if (!response.ok) throw new Error('HTTP '+response.status)
  const result = (await response.json()).choices?.[0]?.message?.content
  if(typeof result!=='string' || !result.trim()) throw new Error('没有收到提示词，请检查对话或视觉模型是否可用')
  return result.trim()
}

export async function savePicture(url:string, name:string) {
  if (isNative()) return downloadImage(url,name)
  const resp = await fetch(url)
  if (!resp.ok) throw new Error('图片下载失败')
  const blob = await resp.blob()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name+'.'+(blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1] || 'png')
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  return true
}

// Insert a JFIF density header when the canvas encoder omits one.
export function density(bytes:Uint8Array,dpi:number) {
  if (bytes[0]!==255 || bytes[1]!==216) throw new Error('JPG 编码失败')
  if (bytes[2]!==255 || bytes[3]!==224 || String.fromCharCode(...bytes.slice(6,10))!=='JFIF') {
    const data = new Uint8Array(bytes.length+18)
    data.set([255,216,255,224,0,16,74,70,73,70,0,1,1,1,0,0,0,0,0,0])
    data.set(bytes.subarray(2),20)
    bytes = data
  }
  bytes[13]=1
  bytes[14]=bytes[16]=dpi>>8
  bytes[15]=bytes[17]=dpi&255
  return bytes
}

export async function printJpeg(url:string,spec:PrintSpec) {
  const plan=printPlan(spec,'4k')
  if(!plan?.canExport) throw new Error('目标尺寸超出手机导出上限，请使用原图在电脑制版')
  const image=new Image()
  image.crossOrigin='anonymous'
  image.src=url
  await image.decode()
  const canvas=document.createElement('canvas')
  const {w,h}=plan
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d')
  if(!ctx) throw new Error('可用内存不足')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,w,h)
  ctx.imageSmoothingQuality='high'
  const factor=Math.min(w/image.width,h/image.height)
  const a=image.width*factor,b=image.height*factor
  ctx.drawImage(image,(w-a)/2,(h-b)/2,a,b)
  const jpeg=await new Promise<Blob>((ok,no)=>canvas.toBlob(blob=>blob?ok(blob):no(new Error('JPG 导出失败')),'image/jpeg',.98))
  canvas.width=canvas.height=1
  const bytes=density(new Uint8Array(await jpeg.arrayBuffer()),spec.dpi)
  const data=await new Promise<string>((ok,no)=>{
    const reader=new FileReader()
    reader.onload=()=>ok(String(reader.result))
    reader.onerror=no
    reader.readAsDataURL(new Blob([bytes.slice()],{type:'image/jpeg'}))
  })
  return savePicture(data,'Huahai-'+spec.width+'x'+spec.height+'cm-'+spec.dpi+'dpi')
}
