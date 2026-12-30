import { fetchImageAsDataUrl } from './api'

async function decode(url:string) {
  const image = new Image()
  image.src = url.startsWith('data:') ? url : await fetchImageAsDataUrl(url)
  await image.decode()
  return image
}

// Mask alpha is protection: opaque pixels must come from the original.
// Without a candidate, produce a temporary guide only for the model.
export async function renderRegion(source:string, maskUrl:string, candidate?:string) {
  const base = await decode(source)
  const mask = await decode(maskUrl)
  const w = base.naturalWidth, h = base.naturalHeight
  if (!w || !h || mask.naturalWidth !== w || mask.naturalHeight !== h)
    throw new Error('选区与底图尺寸不一致，请重新圈选')
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建局部重绘画布')
    if (candidate !== undefined) {
      const generated = await decode(candidate)
      ctx.drawImage(generated,0,0,w,h)
    } else {
      drawOutline(ctx,mask,Math.max(2,Math.round(Math.min(w,h)/220)))
      ctx.globalCompositeOperation='destination-over'
      ctx.fillStyle='rgba(255,50,30,0.18)'
      ctx.fillRect(0,0,w,h)
    }
    ctx.globalCompositeOperation = 'destination-out'
    ctx.drawImage(mask,0,0)
    ctx.globalCompositeOperation = 'destination-over'
    ctx.drawImage(base,0,0)
    const png = canvas.toDataURL('image/png')
    if (png === 'data:,') throw new Error('图片尺寸超出设备处理能力')
    return png
  } finally {
    canvas.width = canvas.height = 0
  }
}

// Draw the inner boundary on an empty transparent surface, including erased holes.
export function drawOutline(ctx: CanvasRenderingContext2D, mask: HTMLImageElement, stroke: number) {
  const {width:w,height:h}=ctx.canvas
  ctx.save()
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4
    ctx.drawImage(mask,Math.round(stroke*Math.cos(angle)),Math.round(stroke*Math.sin(angle)),w,h)
  }
  ctx.globalCompositeOperation='source-in'
  ctx.fillStyle='#f32618'
  ctx.fillRect(0,0,w,h)
  ctx.restore()
}
