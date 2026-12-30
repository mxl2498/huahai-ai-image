import type { InputImage, RegionOptions } from '../types'

export function planEdit(inputs: InputImage[], mask: string | undefined, grsai: boolean, options?: RegionOptions) {
  // Old queued tasks and imported masks used native masking or a local GRSAI fallback.
  const mode = mask ? options?.regionMode ?? 'mask' : undefined
  const images = inputs.map((img,index)=>({
    dataUrl:img.dataUrl, label:index===0 && mode ? '原图' : '参考图',
    annotate:false, marked:!!img.markedRegion
  }))
  if (mode && images.length && (mode!=='mask' || grsai)) {
    const guide = {...images[0], label:'标注图', annotate:true, marked:true}
    if (mode==='pair') images.splice(1,0,guide)
    else images[0]=guide
  }
  return {
    mode, images, mask:mode==='mask' && !grsai ? mask : undefined,
    lockOutside:mode==='mask' || (!!mode && !!options?.lockOutside)
  }
}

export function editPrompt(plan:ReturnType<typeof planEdit>, prompt:string, exclude?:string, history?:string[]) {
  const lines:string[]=[]
  if (plan.mode==='pair') {
    lines.push('第一张图是干净的原图，第二张图仅用于标注修改位置。请以第一张图为底图，只修改第二张图红色标注指示的区域。不要保留标记，尽量保持其余构图、文字和细节不变。')
  } else {
    const marked=plan.images.flatMap((img,i)=>img.marked ? [i+1] : [])
    if (marked.length) lines.push('第'+marked.join('、')+'张参考图的半透明红色区域是编辑标记。只修改标记内的内容，去除标记，保持其余区域、文字、构图不变。')
  }
  if (history) {
    if (!plan.mode) lines.push('第一张图是上一版成品。保留未要求变更的构图、文字和主体，优先执行本轮要求。')
    lines.push('前序要求（仅作背景）：'+history.join('；').slice(-3000))
  }
  if (prompt.trim()) lines.push((history || plan.mode ? '本轮修改：' : '')+prompt.trim())
  if (exclude?.trim()) lines.push('请勿在画面中出现以下内容：'+exclude.trim())
  return lines.join('\n')
}
