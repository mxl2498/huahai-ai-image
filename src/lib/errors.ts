export function explainError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const code = msg.match(/HTTP\s*(\d{3})/i)?.[1]
  const labels: Record<string,string> = {
    400:'参数不兼容，请检查模型、尺寸和参考图。多图可改用拼图模式',
    401:'密钥无效或已过期，请检查当前供应商的 API Key',
    402:'账户余额不足，请检查供应商额度',
    403:'无权使用此模型或接口，请检查账户权限',
    404:'接口或模型不存在，请核对地址、模型名及任务编号',
    408:'请求超时，请先到供应商平台核对任务',
    413:'图片过大，请压缩或减少参考图',
    415:'图片类型不支持，请换用 PNG 或 JPEG',
    422:'参数格式不兼容，请检查尺寸、张数或改用拼图模式',
    429:'请求频率或额度受限，请稍后再试',
  }
  if (/quota|insufficient|余额不足/i.test(msg)) return '额度不足，请检查供应商账户余额'
  if (/violation|safety|content_policy|moderation/i.test(msg)) return '内容审核未通过，请调整提示词或参考图'
  if(code==='400'||code==='422'){
    if(/aspect.?ratio|宽高比|比例/i.test(msg))return '当前模型不支持此比例，请切换画面比例'
    if(/image.?size|\bsize\b|pixels|dimension|分辨率|尺寸/i.test(msg))return '当前接口不接受此尺寸，请调整宽高或分辨率'
  }
  if (code) return (labels[code] || (code.startsWith('5') ? '供应商服务暂时异常，请先核对任务记录' : '供应商请求失败，请检查配置')) + '（HTTP ' + code + '）'
  if (/timeout|abort|超时/i.test(msg)) return '请求超时，请先检查供应商任务记录'
  if (/network|fetch|连接中断|offline|socket/i.test(msg)) return '网络连接中断，请检查网络并核对供应商任务记录'
  if (/invalid.*key|unauthorized/i.test(msg)) return labels['401']
  if (/model/i.test(msg)) return labels['404']
  if (err instanceof SyntaxError) return '接口响应格式异常，请检查供应商地址'
  return /[\u4e00-\u9fff]/.test(msg) ? msg.replace(/sk-[\w-]+/g,'***').slice(0,180) : '供应商未返回有效结果，请检查模型、参数和任务记录'
}
