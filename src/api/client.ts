import type {
  AnalysisRequest,
  ExportRequest,
  JobTicket,
  JobView,
  MediaInfo,
  PreviewAudioResult,
  PreviewRequest,
} from '@/types/api'

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, message: string, detail = '') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let bodyText = ''
  try {
    bodyText = (await res.text()).trim()
  } catch {
    bodyText = ''
  }

  switch (res.status) {
    case 400:
      return new ApiError(400, bodyText || '请求参数格式或类型有误', bodyText)
    case 404:
      return new ApiError(404, bodyText || '请求的资源或任务不存在', bodyText)
    case 413:
      return new ApiError(413, '文件体积超过服务端上限', bodyText)
    case 415:
      return new ApiError(415, '请求媒体类型不受支持', bodyText)
    case 422:
      return new ApiError(422, bodyText || '媒体或选区参数无法处理', bodyText)
    case 429:
      return new ApiError(429, '分析与导出队列已满，请稍后再试', bodyText)
    default:
      return new ApiError(
        res.status,
        bodyText || `请求失败 (HTTP ${res.status})`,
        bodyText,
      )
  }
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    throw await parseErrorResponse(res)
  }
  return (await res.json()) as T
}

export function mediaFileUrl(id: string): string {
  return `/api/media/${encodeURIComponent(id)}/file`
}

export function exportFileUrl(id: string): string {
  return `/api/exports/${encodeURIComponent(id)}/file`
}

/**
 * Upload raw bytes to `POST /api/media?name=...` using XHR for upload progress reporting.
 */
export function uploadMedia(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
  operationId?: string,
): Promise<MediaInfo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const url = `/api/media?name=${encodeURIComponent(file.name)}`
    xhr.open('POST', url)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    if (operationId) xhr.setRequestHeader('X-Operation-Id', operationId)

    if (signal) {
      if (signal.aborted) {
        reject(new ApiError(0, '上传已取消'))
        return
      }
      signal.addEventListener(
        'abort',
        () => {
          xhr.abort()
          reject(new ApiError(0, '上传已取消'))
        },
        { once: true },
      )
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100))
        onProgress(pct)
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as MediaInfo
          resolve(parsed)
        } catch {
          reject(new ApiError(xhr.status, '服务端返回的媒体信息无法解析'))
        }
        return
      }

      const detail = (xhr.responseText || '').trim()
      if (xhr.status === 413) {
        reject(new ApiError(413, '文件体积超过服务端上限', detail))
      } else if (xhr.status === 415) {
        reject(new ApiError(415, '上传 Content-Type 必须为 application/octet-stream', detail))
      } else if (xhr.status === 422) {
        reject(new ApiError(422, detail || '无法识别或解码该媒体文件', detail))
      } else {
        reject(new ApiError(xhr.status, detail || `上传失败 (HTTP ${xhr.status})`, detail))
      }
    }

    xhr.onerror = () => {
      reject(new ApiError(0, '网络错误，请检查后端服务是否已启动 (http://localhost:5236)'))
    }

    xhr.send(file)
  })
}

export function getMediaInfo(id: string): Promise<MediaInfo> {
  return requestJson<MediaInfo>(`/api/media/${encodeURIComponent(id)}`)
}

export function submitAnalysis(payload: AnalysisRequest, operationId?: string): Promise<JobTicket> {
  return requestJson<JobTicket>('/api/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(operationId ? { 'X-Operation-Id': operationId } : {}) },
    body: JSON.stringify(payload),
  })
}

export function getJob(id: string): Promise<JobView> {
  return requestJson<JobView>(`/api/jobs/${encodeURIComponent(id)}`)
}

export function cancelJob(id: string): Promise<JobView> {
  return requestJson<JobView>(`/api/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function generatePreview(
  payload: PreviewRequest,
  signal?: AbortSignal,
): Promise<PreviewAudioResult> {
  const res = await fetch('/api/previews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  if (!res.ok) {
    throw await parseErrorResponse(res)
  }

  const startHeader = res.headers.get('X-Video-Start-Us')
  const endHeader = res.headers.get('X-Video-End-Us')
  const videoStartUs = startHeader ? Number(startHeader) : 0
  const videoEndUs = endHeader ? Number(endHeader) : 0

  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)

  return {
    blobUrl,
    videoStartUs: Number.isFinite(videoStartUs) ? videoStartUs : 0,
    videoEndUs: Number.isFinite(videoEndUs) ? videoEndUs : 0,
  }
}

export function submitExport(payload: ExportRequest, operationId?: string): Promise<JobTicket> {
  return requestJson<JobTicket>('/api/exports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(operationId ? { 'X-Operation-Id': operationId } : {}) },
    body: JSON.stringify(payload),
  })
}
