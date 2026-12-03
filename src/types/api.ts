export type Algorithm = 'combined' | 'fingerprint' | 'bands'

export type PreviewCheckpoint = 'early' | 'late'

export type CandidateStatus = 'complete' | 'partial' | 'needsReview'

export type JobKind = 'analysis' | 'export'

export type JobStatus =
  | 'queued'
  | 'running'
  | 'cancelling'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface Selection {
  startUs?: number | null
  endUs?: number | null
}

export interface Interval {
  startUs: number
  endUs: number
  durationUs: number
}

export interface MediaStream {
  index: number
  type: string
  codec: string
  startUs: number | null
  durationUs: number | null
  sampleRate: number | null
  channels: number | null
  width: number | null
  height: number | null
  attachedPicture: boolean
  default: boolean
}

export interface MediaInfo {
  id: string
  name: string
  durationUs: number
  timestampOriginUs: number
  audioIndex: number
  videoIndex: number | null
  streams: MediaStream[]
  contentType: string
}

export interface AnalysisRequest {
  videoId: string
  sourceId: string
  videoRange?: Selection | null
  sourceRange?: Selection | null
  algorithm?: Algorithm
}

export interface Mix {
  videoId: string
  sourceId: string
  videoStartUs: number
  sourceRange?: Selection | null
  liveGain?: number
  sourceGain?: number
}

export interface PreviewRequest {
  mix: Mix
  checkpoint?: PreviewCheckpoint
  startUs?: number | null
  durationUs?: number
}

export interface ExportRequest {
  mix: Mix
  confirmed: boolean
}

export interface Candidate {
  id: string
  videoStartUs: number
  score: number
  sourceCoverage: Interval[]
  matchedUs: number
  sourceDurationUs: number
  tailMatched: boolean
  status: CandidateStatus
  earlyLateDifferenceUs: number | null
  algorithms: string[]
  fitsVideo: boolean
}

export interface AnalysisResult {
  settings: AnalysisRequest
  videoRange: Interval
  sourceRange: Interval
  candidates: Candidate[]
  selectedCandidateId: string | null
  diagnostic: string | null
}

export interface JobTicket {
  id: string
}

export interface JobView {
  id: string
  kind: JobKind
  status: JobStatus
  progress: number
  error: string | null
  analysis: AnalysisResult | null
  downloadUrl: string | null
}

export interface PreviewAudioResult {
  blobUrl: string
  videoStartUs: number
  videoEndUs: number
}
