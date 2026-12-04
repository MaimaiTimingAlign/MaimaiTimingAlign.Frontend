import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  ApiError,
  cancelJob,
  generatePreview,
  getJob,
  submitAnalysis,
  submitExport,
  uploadMedia,
} from '@/api/client'
import type {
  Algorithm,
  AnalysisResult,
  Candidate,
  Interval,
  JobView,
  MediaInfo,
  Mix,
  PreviewCheckpoint,
  Selection,
} from '@/types/api'
import { clampUs, isTerminalJobStatus } from '@/utils/time'

const PREVIEW_CONTEXT_US = 2_000_000
const MAX_PREVIEW_DURATION_US = 30_000_000

export const useAlignerStore = defineStore('aligner', () => {
  const operationId = crypto.randomUUID()
  // --- Media ---
  const videoMedia = ref<MediaInfo | null>(null)
  const videoUploading = ref(false)
  const videoUploadProgress = ref(0)
  const videoError = ref<string | null>(null)
  let videoUploadAbort: AbortController | null = null

  const sourceMedia = ref<MediaInfo | null>(null)
  const sourceUploading = ref(false)
  const sourceUploadProgress = ref(0)
  const sourceError = ref<string | null>(null)
  let sourceUploadAbort: AbortController | null = null

  // --- Ranges & Algorithm ---
  const videoRangeStartUs = ref<number | null>(null)
  const videoRangeEndUs = ref<number | null>(null)
  const sourceRangeStartUs = ref<number | null>(null)
  const sourceRangeEndUs = ref<number | null>(null)
  const algorithm = ref<Algorithm>('combined')

  // --- Analysis Job & Results ---
  const analysisJob = ref<JobView | null>(null)
  const analysisResult = ref<AnalysisResult | null>(null)
  const analysisError = ref<string | null>(null)
  const isAnalyzing = ref(false)
  let analysisPollTimer: number | null = null

  // --- Candidate & Placement ---
  const selectedCandidateId = ref<string | null>(null)
  const manualMode = ref(false)
  const manualVideoStartUs = ref(0)
  const offsetDeltaUs = ref(0)

  // --- Mixer ---
  const liveGain = ref(1)
  const sourceGain = ref(1)
  const liveMuted = ref(false)
  const sourceMuted = ref(false)

  // --- Preview ---
  const previewLoading = ref(false)
  const previewError = ref<string | null>(null)
  const previewAudioUrl = ref<string | null>(null)
  const previewVolume = ref(1.0)
  const previewWindowStartUs = ref<number | null>(null)
  const previewWindowEndUs = ref<number | null>(null)
  const previewDurationUs = ref(8_000_000)
  const previewGenerationCount = ref(0)
  let previewAbort: AbortController | null = null

  // --- Export ---
  const exportConfirmed = ref(false)
  const exportJob = ref<JobView | null>(null)
  const exportError = ref<string | null>(null)
  const isExporting = ref(false)
  let exportPollTimer: number | null = null

  // --- Computed Ranges ---
  const resolvedVideoRange = computed<Interval | null>(() => {
    if (!videoMedia.value) return null
    const startUs = videoRangeStartUs.value ?? 0
    const endUs = videoRangeEndUs.value ?? videoMedia.value.durationUs
    return {
      startUs,
      endUs,
      durationUs: endUs - startUs,
    }
  })

  const resolvedSourceRange = computed<Interval | null>(() => {
    if (!sourceMedia.value) return null
    const startUs = sourceRangeStartUs.value ?? 0
    const endUs = sourceRangeEndUs.value ?? sourceMedia.value.durationUs
    return {
      startUs,
      endUs,
      durationUs: endUs - startUs,
    }
  })

  const videoRangeValid = computed(() => {
    if (!videoMedia.value || !resolvedVideoRange.value) return false
    const { startUs, endUs } = resolvedVideoRange.value
    return startUs >= 0 && endUs <= videoMedia.value.durationUs && endUs > startUs
  })

  const sourceRangeValid = computed(() => {
    if (!sourceMedia.value || !resolvedSourceRange.value) return false
    const { startUs, endUs } = resolvedSourceRange.value
    return startUs >= 0 && endUs <= sourceMedia.value.durationUs && endUs > startUs
  })

  const canAnalyze = computed(() => {
    return (
      videoMedia.value !== null &&
      sourceMedia.value !== null &&
      videoRangeValid.value &&
      sourceRangeValid.value &&
      !isAnalyzing.value &&
      !videoUploading.value &&
      !sourceUploading.value
    )
  })

  // --- Computed Candidates & Placement ---
  const candidates = computed<Candidate[]>(() => analysisResult.value?.candidates ?? [])

  const selectedCandidate = computed<Candidate | null>(() => {
    if (!selectedCandidateId.value) return null
    return candidates.value.find((c) => c.id === selectedCandidateId.value) ?? null
  })

  const baseVideoStartUs = computed<number | null>(() => {
    if (manualMode.value) {
      return manualVideoStartUs.value
    }
    if (selectedCandidate.value) {
      return selectedCandidate.value.videoStartUs
    }
    return null
  })

  const effectiveVideoStartUs = computed<number | null>(() => {
    if (baseVideoStartUs.value === null) return null
    return baseVideoStartUs.value + offsetDeltaUs.value
  })

  const audibleSourceRange = computed<Interval | null>(() => {
    const source = resolvedSourceRange.value
    if (!source || effectiveVideoStartUs.value === null) return null
    const skippedUs = Math.min(source.durationUs, Math.max(0, -effectiveVideoStartUs.value))
    return { startUs: source.startUs + skippedUs, endUs: source.endUs, durationUs: source.durationUs - skippedUs }
  })

  const insertionInterval = computed<Interval | null>(() => {
    if (effectiveVideoStartUs.value === null || !audibleSourceRange.value) return null
    const startUs = Math.max(0, effectiveVideoStartUs.value)
    const durationUs = audibleSourceRange.value.durationUs
    return {
      startUs,
      endUs: startUs + durationUs,
      durationUs,
    }
  })

  const fitsVideo = computed(() => {
    if (!videoMedia.value || !insertionInterval.value) return false
    return (
      insertionInterval.value.durationUs > 0 &&
      insertionInterval.value.endUs <= videoMedia.value.durationUs
    )
  })

  const effectiveLiveGain = computed(() => (liveMuted.value ? 0 : liveGain.value))
  const effectiveSourceGain = computed(() => (sourceMuted.value ? 0 : sourceGain.value))

  const currentMix = computed<Mix | null>(() => {
    if (
      !videoMedia.value ||
      !sourceMedia.value ||
      effectiveVideoStartUs.value === null ||
      !resolvedSourceRange.value
    ) {
      return null
    }
    const sourceSelection: Selection = {
      startUs: resolvedSourceRange.value.startUs,
      endUs: resolvedSourceRange.value.endUs,
    }
    return {
      videoId: videoMedia.value.id,
      sourceId: sourceMedia.value.id,
      videoStartUs: effectiveVideoStartUs.value,
      sourceRange: sourceSelection,
      liveGain: effectiveLiveGain.value,
      sourceGain: effectiveSourceGain.value,
    }
  })

  const canPreviewOrExport = computed(() => {
    return (
      currentMix.value !== null &&
      sourceRangeValid.value &&
      fitsVideo.value
    )
  })

  // --- Helpers ---
  function clearPreview() {
    if (previewAbort) {
      previewAbort.abort()
      previewAbort = null
    }
    if (previewAudioUrl.value) {
      URL.revokeObjectURL(previewAudioUrl.value)
      previewAudioUrl.value = null
    }
    previewWindowStartUs.value = null
    previewWindowEndUs.value = null
    previewError.value = null
    previewLoading.value = false
  }

  function clearExport() {
    stopExportPolling()
    exportJob.value = null
    exportError.value = null
    isExporting.value = false
    exportConfirmed.value = false
  }

  function invalidateAnalysis() {
    stopAnalysisPolling()
    analysisJob.value = null
    analysisResult.value = null
    analysisError.value = null
    isAnalyzing.value = false
    selectedCandidateId.value = null
    offsetDeltaUs.value = 0
    clearPreview()
    clearExport()
  }

  function markMixChanged() {
    exportConfirmed.value = false
  }

  function stopAnalysisPolling() {
    if (analysisPollTimer !== null) {
      window.clearTimeout(analysisPollTimer)
      analysisPollTimer = null
    }
  }

  function stopExportPolling() {
    if (exportPollTimer !== null) {
      window.clearTimeout(exportPollTimer)
      exportPollTimer = null
    }
  }

  // --- Actions: Media Upload ---
  async function uploadVideoFile(file: File) {
    if (videoUploadAbort) {
      videoUploadAbort.abort()
    }
    const controller = new AbortController()
    videoUploadAbort = controller

    videoUploading.value = true
    videoUploadProgress.value = 0
    videoError.value = null

    try {
      const info = await uploadMedia(
        file,
        (pct) => {
          videoUploadProgress.value = pct
        },
        controller.signal,
        operationId,
      )
      if (info.videoIndex === null) {
        videoError.value = '该文件不包含可解码的视频流（封面图片不算视频流），请上传手元录像。'
        return
      }
      videoMedia.value = info
      videoRangeStartUs.value = 0
      videoRangeEndUs.value = info.durationUs
      manualVideoStartUs.value = 0
      invalidateAnalysis()
    } catch (err) {
      if (err instanceof ApiError && err.message === '上传已取消') return
      videoError.value = err instanceof Error ? err.message : '上传录像失败'
    } finally {
      if (videoUploadAbort === controller) {
        videoUploading.value = false
        videoUploadAbort = null
      }
    }
  }

  async function uploadSourceFile(file: File) {
    if (sourceUploadAbort) {
      sourceUploadAbort.abort()
    }
    const controller = new AbortController()
    sourceUploadAbort = controller

    sourceUploading.value = true
    sourceUploadProgress.value = 0
    sourceError.value = null

    try {
      const info = await uploadMedia(
        file,
        (pct) => {
          sourceUploadProgress.value = pct
        },
        controller.signal,
        operationId,
      )
      sourceMedia.value = info
      sourceRangeStartUs.value = 0
      sourceRangeEndUs.value = info.durationUs
      invalidateAnalysis()
    } catch (err) {
      if (err instanceof ApiError && err.message === '上传已取消') return
      sourceError.value = err instanceof Error ? err.message : '上传音源失败'
    } finally {
      if (sourceUploadAbort === controller) {
        sourceUploading.value = false
        sourceUploadAbort = null
      }
    }
  }

  // --- Actions: Selections ---
  function setVideoRange(startUs: number | null, endUs: number | null) {
    videoRangeStartUs.value = startUs
    videoRangeEndUs.value = endUs
    invalidateAnalysis()
  }

  function setSourceRange(startUs: number | null, endUs: number | null) {
    sourceRangeStartUs.value = startUs
    sourceRangeEndUs.value = endUs
    invalidateAnalysis()
  }

  function setAlgorithm(algo: Algorithm) {
    if (algorithm.value === algo) return
    algorithm.value = algo
    invalidateAnalysis()
  }

  // --- Actions: Analysis ---
  async function startAnalysis() {
    if (!videoMedia.value || !sourceMedia.value || !canAnalyze.value) return

    invalidateAnalysis()
    isAnalyzing.value = true
    analysisError.value = null

    try {
      const ticket = await submitAnalysis({
        videoId: videoMedia.value.id,
        sourceId: sourceMedia.value.id,
        videoRange: {
          startUs: videoRangeStartUs.value,
          endUs: videoRangeEndUs.value,
        },
        sourceRange: {
          startUs: sourceRangeStartUs.value,
          endUs: sourceRangeEndUs.value,
        },
        algorithm: algorithm.value,
      }, operationId)

      analysisJob.value = {
        id: ticket.id,
        kind: 'analysis',
        status: 'queued',
        progress: 0,
        error: null,
        analysis: null,
        downloadUrl: null,
      }

      await pollAnalysisJob(ticket.id)
    } catch (err) {
      analysisError.value = err instanceof Error ? err.message : '提交分析失败'
      isAnalyzing.value = false
    }
  }

  async function pollAnalysisJob(jobId: string) {
    stopAnalysisPolling()
    try {
      const job = await getJob(jobId)
      analysisJob.value = job

      if (isTerminalJobStatus(job.status)) {
        isAnalyzing.value = false
        if (job.status === 'succeeded' && job.analysis) {
          analysisResult.value = job.analysis
          selectedCandidateId.value = job.analysis.selectedCandidateId
          manualMode.value = job.analysis.candidates.length === 0
          offsetDeltaUs.value = 0
        } else if (job.status === 'failed') {
          analysisError.value = job.error || '分析任务失败'
        }
        return
      }

      analysisPollTimer = window.setTimeout(() => {
        void pollAnalysisJob(jobId)
      }, 400)
    } catch (err) {
      analysisError.value = err instanceof Error ? err.message : '查询分析状态失败'
      isAnalyzing.value = false
    }
  }

  async function cancelAnalysis() {
    if (!analysisJob.value || isTerminalJobStatus(analysisJob.value.status)) return
    try {
      const job = await cancelJob(analysisJob.value.id)
      analysisJob.value = job
      if (isTerminalJobStatus(job.status)) {
        stopAnalysisPolling()
        isAnalyzing.value = false
      }
    } catch (err) {
      analysisError.value = err instanceof Error ? err.message : '取消分析失败'
    }
  }

  // --- Actions: Candidate & Offset ---
  function selectCandidate(id: string) {
    manualMode.value = false
    selectedCandidateId.value = id
    offsetDeltaUs.value = 0
    markMixChanged()
  }

  function enableManualMode(startUs?: number) {
    const aligned = startUs ?? effectiveVideoStartUs.value ?? manualVideoStartUs.value
    manualMode.value = true
    manualVideoStartUs.value = clampUs(aligned, 0, videoMedia.value?.durationUs ?? 0)
    offsetDeltaUs.value = Math.min(0, aligned)
    markMixChanged()
  }

  function setManualVideoStartUs(startUs: number) {
    if (!videoMedia.value) return
    manualMode.value = true
    manualVideoStartUs.value = clampUs(startUs, 0, videoMedia.value.durationUs)
    offsetDeltaUs.value = 0
    markMixChanged()
  }

  function nudgeOffsetMs(deltaMs: number) {
    offsetDeltaUs.value += Math.round(deltaMs * 1_000)
    markMixChanged()
  }

  function setOffsetDeltaMs(ms: number) {
    offsetDeltaUs.value = Math.round(ms * 1_000)
    markMixChanged()
  }

  function resetOffset() {
    offsetDeltaUs.value = 0
    markMixChanged()
  }

  // --- Actions: Mixer ---
  function setLiveGain(val: number) {
    liveGain.value = Math.max(0, Math.min(16, val))
    if (liveGain.value > 0 && liveMuted.value) {
      liveMuted.value = false
    }
    markMixChanged()
  }

  function setSourceGain(val: number) {
    sourceGain.value = Math.max(0, Math.min(16, val))
    if (sourceGain.value > 0 && sourceMuted.value) {
      sourceMuted.value = false
    }
    markMixChanged()
  }

  function toggleLiveMute() {
    liveMuted.value = !liveMuted.value
    markMixChanged()
  }

  function toggleSourceMute() {
    sourceMuted.value = !sourceMuted.value
    markMixChanged()
  }

  // --- Actions: Preview ---
  async function requestPreview(options: {
    checkpoint?: PreviewCheckpoint
    startUs?: number | null
  }) {
    const insert = insertionInterval.value
    if (!currentMix.value || !canPreviewOrExport.value || !insert || !videoMedia.value) return

    let startUs = options.startUs
    let durationUs = previewDurationUs.value
    if (startUs == null) {
      const mixedUs = Math.min(durationUs, insert.durationUs)
      if (options.checkpoint === 'late') {
        const endUs = Math.min(videoMedia.value.durationUs, insert.endUs + PREVIEW_CONTEXT_US)
        startUs = Math.max(insert.endUs - mixedUs, endUs - MAX_PREVIEW_DURATION_US)
        durationUs = endUs - startUs
      } else {
        startUs = Math.max(0, insert.startUs - PREVIEW_CONTEXT_US)
        durationUs = Math.min(MAX_PREVIEW_DURATION_US, insert.startUs - startUs + mixedUs)
      }
    }

    if (previewAbort) {
      previewAbort.abort()
    }
    const controller = new AbortController()
    previewAbort = controller

    previewLoading.value = true
    previewError.value = null

    try {
      const result = await generatePreview(
        {
          mix: currentMix.value,
          checkpoint: options.checkpoint ?? 'early',
          startUs,
          durationUs,
        },
        controller.signal,
      )

      if (previewAudioUrl.value) {
        URL.revokeObjectURL(previewAudioUrl.value)
      }
      previewAudioUrl.value = result.blobUrl
      previewWindowStartUs.value = result.videoStartUs
      previewWindowEndUs.value = result.videoEndUs
      previewGenerationCount.value += 1
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      previewError.value = err instanceof Error ? err.message : '生成试听失败'
    } finally {
      if (previewAbort === controller) {
        previewLoading.value = false
        previewAbort = null
      }
    }
  }

  // --- Actions: Export ---
  async function startExport() {
    if (!currentMix.value || !canPreviewOrExport.value || !exportConfirmed.value || isExporting.value) {
      return
    }

    stopExportPolling()
    isExporting.value = true
    exportError.value = null
    exportJob.value = null

    try {
      const ticket = await submitExport({
        mix: currentMix.value,
        confirmed: true,
      }, operationId)

      exportJob.value = {
        id: ticket.id,
        kind: 'export',
        status: 'queued',
        progress: 0,
        error: null,
        analysis: null,
        downloadUrl: null,
      }

      await pollExportJob(ticket.id)
    } catch (err) {
      exportError.value = err instanceof Error ? err.message : '提交导出失败'
      isExporting.value = false
    }
  }

  async function pollExportJob(jobId: string) {
    stopExportPolling()
    try {
      const job = await getJob(jobId)
      exportJob.value = job

      if (isTerminalJobStatus(job.status)) {
        isExporting.value = false
        if (job.status === 'failed') {
          exportError.value = job.error || '导出任务失败'
        }
        return
      }

      exportPollTimer = window.setTimeout(() => {
        void pollExportJob(jobId)
      }, 500)
    } catch (err) {
      exportError.value = err instanceof Error ? err.message : '查询导出状态失败'
      isExporting.value = false
    }
  }

  async function cancelExport() {
    if (!exportJob.value || isTerminalJobStatus(exportJob.value.status)) return
    try {
      const job = await cancelJob(exportJob.value.id)
      exportJob.value = job
      if (isTerminalJobStatus(job.status)) {
        stopExportPolling()
        isExporting.value = false
      }
    } catch (err) {
      exportError.value = err instanceof Error ? err.message : '取消导出失败'
    }
  }

  function setPreviewVolume(val: number) {
    previewVolume.value = Math.max(0, Math.min(1, val))
  }

  return {
    // State
    videoMedia,
    videoUploading,
    videoUploadProgress,
    videoError,
    sourceMedia,
    sourceUploading,
    sourceUploadProgress,
    sourceError,
    videoRangeStartUs,
    videoRangeEndUs,
    sourceRangeStartUs,
    sourceRangeEndUs,
    algorithm,
    analysisJob,
    analysisResult,
    analysisError,
    isAnalyzing,
    selectedCandidateId,
    manualMode,
    manualVideoStartUs,
    offsetDeltaUs,
    liveGain,
    sourceGain,
    liveMuted,
    sourceMuted,
    previewLoading,
    previewError,
    previewAudioUrl,
    previewVolume,
    previewWindowStartUs,
    previewWindowEndUs,
    previewDurationUs,
    previewGenerationCount,
    exportConfirmed,
    exportJob,
    exportError,
    isExporting,

    // Computed
    resolvedVideoRange,
    resolvedSourceRange,
    audibleSourceRange,
    videoRangeValid,
    sourceRangeValid,
    canAnalyze,
    candidates,
    selectedCandidate,
    baseVideoStartUs,
    effectiveVideoStartUs,
    insertionInterval,
    fitsVideo,
    effectiveLiveGain,
    effectiveSourceGain,
    currentMix,
    canPreviewOrExport,

    // Actions
    uploadVideoFile,
    uploadSourceFile,
    setVideoRange,
    setSourceRange,
    setAlgorithm,
    startAnalysis,
    cancelAnalysis,
    selectCandidate,
    enableManualMode,
    setManualVideoStartUs,
    nudgeOffsetMs,
    setOffsetDeltaMs,
    resetOffset,
    setLiveGain,
    setSourceGain,
    toggleLiveMute,
    toggleSourceMute,
    setPreviewVolume,
    requestPreview,
    startExport,
    cancelExport,
  }
})
