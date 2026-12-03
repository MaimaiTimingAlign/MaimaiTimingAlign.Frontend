<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  Download,
  FolderInput,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from '@lucide/vue'
import { mediaFileUrl } from '@/api/client'
import CandidateCard from '@/components/CandidateCard.vue'
import ExportPanel from '@/components/ExportPanel.vue'
import MediaDropzone from '@/components/MediaDropzone.vue'
import MediaPrecisionBar from '@/components/MediaPrecisionBar.vue'
import MixerAndPreview from '@/components/MixerAndPreview.vue'
import RangeSelector from '@/components/RangeSelector.vue'
import TimelineBar from '@/components/TimelineBar.vue'
import { useAlignerStore } from '@/stores/aligner'
import type { Algorithm, Candidate } from '@/types/api'
import { formatUs, isTerminalJobStatus, secondsToUs, usToSeconds } from '@/utils/time'

type WorkflowStep = 'import' | 'align' | 'export'
type AlignTab = 'range' | 'tune'

const store = useAlignerStore()

const currentStep = ref<WorkflowStep>('import')
const alignTab = ref<AlignTab>('range')
const hasAutoEnteredAlign = ref(false)

const videoEl = ref<HTMLVideoElement | null>(null)
const sourceMediaEl = ref<HTMLMediaElement | null>(null)
const previewAudioEl = ref<HTMLAudioElement | null>(null)

const videoPlayheadUs = ref(0)
const sourcePlayheadUs = ref(0)
const isPreviewPlaying = ref(false)

const hasBothMedia = computed(
  () => store.videoMedia !== null && store.sourceMedia !== null,
)

const videoFileSrc = computed(() =>
  store.videoMedia ? mediaFileUrl(store.videoMedia.id) : '',
)
const sourceFileSrc = computed(() =>
  store.sourceMedia ? mediaFileUrl(store.sourceMedia.id) : '',
)
const sourceHasVideo = computed(
  () => store.sourceMedia !== null && store.sourceMedia.videoIndex !== null,
)

const algorithms: { value: Algorithm; label: string; desc: string }[] = [
  { value: 'combined', label: '综合模式 (推荐)', desc: '合并峰值指纹与分频带证据' },
  { value: 'fingerprint', label: '频谱峰值指纹', desc: '抗人声与敲击噪声能力强' },
  { value: 'bands', label: '分频带匹配', desc: '短窗口频带相关性匹配' },
]

const analysisRunning = computed(
  () => store.analysisJob !== null && !isTerminalJobStatus(store.analysisJob.status),
)

const steps = computed<
  {
    id: WorkflowStep
    index: number
    label: string
    enabled: boolean
    completed: boolean
  }[]
>(() => [
  {
    id: 'import',
    index: 1,
    label: '导入素材',
    enabled: true,
    completed: hasBothMedia.value && currentStep.value !== 'import',
  },
  {
    id: 'align',
    index: 2,
    label: '选区·对齐·试听',
    enabled: hasBothMedia.value,
    completed: currentStep.value === 'export' && store.canPreviewOrExport,
  },
  {
    id: 'export',
    index: 3,
    label: '导出成片',
    enabled: store.canPreviewOrExport,
    completed: store.exportJob?.status === 'succeeded',
  },
])

function goToStep(step: WorkflowStep) {
  const target = steps.value.find((s) => s.id === step)
  if (!target || !target.enabled) return
  if (step !== 'align') {
    stopPreviewPlayback()
  }
  currentStep.value = step
}

function onVideoTimeUpdate() {
  if (!videoEl.value) return
  videoPlayheadUs.value = secondsToUs(videoEl.value.currentTime)
}

function onSourceTimeUpdate() {
  if (!sourceMediaEl.value) return
  sourcePlayheadUs.value = secondsToUs(sourceMediaEl.value.currentTime)
}

function seekVideo(us: number) {
  if (!videoEl.value) return
  stopPreviewPlayback()
  videoEl.value.currentTime = usToSeconds(us)
  videoPlayheadUs.value = us
}

function seekSource(us: number) {
  if (!sourceMediaEl.value) return
  sourceMediaEl.value.currentTime = usToSeconds(us)
  sourcePlayheadUs.value = us
}

function selectCandidateAndSeek(id: string) {
  store.selectCandidate(id)
  const cand = store.candidates.find((c: Candidate) => c.id === id)
  if (cand && videoEl.value) {
    stopPreviewPlayback()
    videoEl.value.currentTime = usToSeconds(cand.videoStartUs)
    videoPlayheadUs.value = cand.videoStartUs
  }
}

async function startPreviewPlayback() {
  const v = videoEl.value
  const a = previewAudioEl.value
  if (!v || !a || store.previewWindowStartUs === null) return

  v.pause()
  a.pause()
  v.muted = true
  a.volume = store.previewVolume
  v.currentTime = usToSeconds(store.previewWindowStartUs)
  a.currentTime = 0
  videoPlayheadUs.value = store.previewWindowStartUs
  isPreviewPlaying.value = true

  try {
    await Promise.all([v.play(), a.play()])
  } catch {
    // Autoplay might be blocked if not triggered by user gesture
  }
}

function stopPreviewPlayback() {
  if (previewAudioEl.value) {
    previewAudioEl.value.pause()
    previewAudioEl.value.currentTime = 0
  }
  if (videoEl.value) {
    if (isPreviewPlaying.value) {
      videoEl.value.pause()
    }
    videoEl.value.muted = false
  }
  isPreviewPlaying.value = false
}

function onPreviewEnded() {
  stopPreviewPlayback()
}

// Auto-advance from Step 1 to Step 2 when both media files are imported for the first time
watch(hasBothMedia, (ready) => {
  if (ready && !hasAutoEnteredAlign.value && currentStep.value === 'import') {
    hasAutoEnteredAlign.value = true
    currentStep.value = 'align'
    alignTab.value = 'range'
  }
})

// Auto-switch to candidate & mixer tab when analysis succeeds
watch(
  () => store.analysisJob?.status,
  (status, prevStatus) => {
    if (status === 'succeeded' && prevStatus !== 'succeeded') {
      alignTab.value = 'tune'
    }
  },
)

// Keep preview audio volume synced in real time
watch(
  () => store.previewVolume,
  (vol) => {
    if (previewAudioEl.value) {
      previewAudioEl.value.volume = vol
    }
  },
  { immediate: true },
)

// Automatically play synced preview when a new preview WAV is generated
watch(
  () => store.previewGenerationCount,
  (count) => {
    if (count > 0 && store.previewAudioUrl) {
      if (previewAudioEl.value) {
        previewAudioEl.value.volume = store.previewVolume
      }
      window.setTimeout(() => {
        void startPreviewPlayback()
      }, 40)
    }
  },
)
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-900">
    <!-- Top Header -->
    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div class="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div class="flex items-center gap-2.5">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-600 to-emerald-600 text-white shadow-xs">
            <AudioLines class="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 class="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              Maimai Timing Align
            </h1>
            <p class="text-[11px] text-slate-500">街机手元录像与内录音源对齐工作台</p>
          </div>
        </div>

        <!-- Stepper Navigation -->
        <nav class="flex flex-wrap items-center gap-1.5 text-xs">
          <template v-for="(step, idx) in steps" :key="step.id">
            <span v-if="idx > 0" class="text-slate-300">→</span>
            <button
              type="button"
              :disabled="!step.enabled"
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition"
              :class="[
                currentStep === step.id
                  ? 'border-cyan-500 bg-cyan-50 text-cyan-800 shadow-xs'
                  : step.completed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300'
                    : step.enabled
                      ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400',
              ]"
              @click="goToStep(step.id)"
            >
              <Check v-if="step.completed && currentStep !== step.id" class="h-3.5 w-3.5 text-emerald-600" />
              <span v-else class="tabular-nums">{{ step.index }}.</span>
              <span>{{ step.label }}</span>
            </button>
          </template>
        </nav>

        <!-- Compact Media Summary & Replace Button (shown after Step 1) -->
        <div
          v-if="hasBothMedia && currentStep !== 'import'"
          class="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 xl:flex"
        >
          <span class="max-w-36 truncate" :title="store.videoMedia?.name">
            录像: <strong class="font-medium text-slate-800">{{ store.videoMedia?.name }}</strong>
          </span>
          <span class="text-slate-300">|</span>
          <span class="max-w-36 truncate" :title="store.sourceMedia?.name">
            音源: <strong class="font-medium text-slate-800">{{ store.sourceMedia?.name }}</strong>
          </span>
          <button
            type="button"
            class="ml-1 inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
            @click="goToStep('import')"
          >
            <FolderInput class="h-3 w-3" />
            更换素材
          </button>
        </div>
      </div>
    </header>

    <!-- Main Workspace -->
    <main class="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
      <!-- STEP 1: Import Media (Focused View) -->
      <section v-show="currentStep === 'import'" class="mx-auto max-w-4xl space-y-5 py-4">
        <div class="text-center">
          <h2 class="text-lg font-bold text-slate-900">第一步：导入手元录像与内录音源</h2>
          <p class="mt-1 text-xs text-slate-500">
            上传完成后将自动进入对齐工作台，导入面板会在后续步骤中自动隐藏以保持界面精简。
          </p>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <MediaDropzone
            kind="video"
            :media="store.videoMedia"
            :uploading="store.videoUploading"
            :progress="store.videoUploadProgress"
            :error="store.videoError"
            @select-file="store.uploadVideoFile"
          />

          <MediaDropzone
            kind="source"
            :media="store.sourceMedia"
            :uploading="store.sourceUploading"
            :progress="store.sourceUploadProgress"
            :error="store.sourceError"
            @select-file="store.uploadSourceFile"
          />
        </div>

        <div class="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div class="text-xs text-slate-600">
            <span v-if="hasBothMedia" class="font-medium text-emerald-700">
              两项素材均已就绪，可以开始选区与对齐。
            </span>
            <span v-else>
              请先导入「街机手元录像」与「同版内录视频 / 音源」。
            </span>
          </div>

          <button
            type="button"
            :disabled="!hasBothMedia"
            class="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            @click="goToStep('align')"
          >
            进入对齐工作台
            <ArrowRight class="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      <!-- STEP 2: Selection, Alignment, Audition & Fine-tuning -->
      <section v-show="currentStep === 'align'" class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <!-- Left Column: Quick-switchable Iterative Controls -->
        <div class="space-y-4 lg:col-span-5">
          <!-- Sub-flow Switcher -->
          <div class="rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
            <div class="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                class="flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition"
                :class="
                  alignTab === 'range'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                "
                @click="alignTab = 'range'"
              >
                <Sparkles class="h-3.5 w-3.5" />
                <span>2.1 选区与生成插入点</span>
              </button>

              <button
                type="button"
                class="flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition"
                :class="
                  alignTab === 'tune'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                "
                @click="alignTab = 'tune'"
              >
                <SlidersHorizontal class="h-3.5 w-3.5" />
                <span>2.2 选点·调音·试听</span>
                <span
                  v-if="store.candidates.length > 0"
                  class="rounded-full px-1.5 py-0.5 text-[10px] tabular-nums"
                  :class="
                    alignTab === 'tune'
                      ? 'bg-white/20 text-white'
                      : 'bg-cyan-100 text-cyan-800'
                  "
                >
                  {{ store.candidates.length }}
                </span>
              </button>
            </div>
          </div>

          <!-- Sub-tab 2.1: Range Selection & Analysis -->
          <div v-show="alignTab === 'range'" class="space-y-4">
            <!-- Source Media Player (Video or Audio) & Range Selector -->
            <div v-if="store.sourceMedia" class="space-y-2.5">
              <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <div class="p-3">
                  <div class="mb-1.5 flex items-center justify-between text-xs text-slate-500">
                    <span>{{ sourceHasVideo ? '内录视频预览 (用于定位裁剪起止点)' : '音源试听 (用于定位裁剪起止点)' }}</span>
                    <span class="tabular-nums text-[11px] text-slate-400">
                      当前: {{ formatUs(sourcePlayheadUs) }}
                    </span>
                  </div>
                  <video
                    v-if="sourceHasVideo"
                    ref="sourceMediaEl"
                    :src="sourceFileSrc"
                    controls
                    preload="metadata"
                    class="w-full max-h-52 rounded-lg border border-slate-200 bg-black"
                    @timeupdate="onSourceTimeUpdate"
                    @seeked="onSourceTimeUpdate"
                  />
                  <audio
                    v-else
                    ref="sourceMediaEl"
                    :src="sourceFileSrc"
                    controls
                    preload="metadata"
                    class="h-9 w-full"
                    @timeupdate="onSourceTimeUpdate"
                    @seeked="onSourceTimeUpdate"
                  />
                </div>
                <MediaPrecisionBar
                  :playhead-us="sourcePlayheadUs"
                  :duration-us="store.sourceMedia.durationUs"
                  :has-video="sourceHasVideo"
                  @seek="seekSource"
                />
              </div>

              <RangeSelector
                label="内录源匹配与叠加选区 (sourceRange)"
                hint="同时决定参与匹配的片段与最终叠加进录像的曲目音频范围。"
                :duration-us="store.sourceMedia.durationUs"
                :start-us="store.sourceRangeStartUs"
                :end-us="store.sourceRangeEndUs"
                accent="emerald"
                :current-playhead-us="sourcePlayheadUs"
                @update:range="store.setSourceRange"
              />
            </div>

            <!-- Algorithm & Analyze Action -->
            <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <Sparkles class="h-4 w-4 text-cyan-600" />
                  <h3 class="text-sm font-semibold text-slate-900">对齐算法与分析</h3>
                </div>
                <button
                  type="button"
                  class="text-[11px] font-medium text-cyan-700 hover:underline"
                  @click="alignTab = 'tune'"
                >
                  直接进入试听/手动模式 →
                </button>
              </div>

              <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  v-for="algo in algorithms"
                  :key="algo.value"
                  type="button"
                  class="rounded-lg border p-2.5 text-left transition"
                  :class="
                    store.algorithm === algo.value
                      ? 'border-cyan-500 bg-cyan-50 text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  "
                  @click="store.setAlgorithm(algo.value)"
                >
                  <div class="text-xs font-semibold">{{ algo.label }}</div>
                  <div class="mt-0.5 text-[11px] opacity-80">{{ algo.desc }}</div>
                </button>
              </div>

              <div class="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  :disabled="!store.canAnalyze"
                  class="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  @click="store.startAnalysis()"
                >
                  <Loader2 v-if="analysisRunning" class="h-4 w-4 animate-spin" />
                  <Sparkles v-else class="h-4 w-4" />
                  {{ analysisRunning ? '正在分析...' : '开始自动对齐分析' }}
                </button>

                <button
                  v-if="analysisRunning"
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  @click="store.cancelAnalysis()"
                >
                  <XCircle class="h-3.5 w-3.5" />
                  取消
                </button>
              </div>

              <!-- Analysis progress -->
              <div v-if="store.analysisJob && analysisRunning" class="mt-3 space-y-1.5">
                <div class="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    {{
                      store.analysisJob.status === 'queued'
                        ? '排队中...'
                        : store.analysisJob.status === 'cancelling'
                          ? '正在取消...'
                          : '正在解码并计算对齐候选...'
                    }}
                  </span>
                  <span class="tabular-nums font-medium">{{ store.analysisJob.progress }}%</span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    class="h-full rounded-full bg-cyan-600 transition-all duration-200"
                    :style="{ width: `${store.analysisJob.progress}%` }"
                  />
                </div>
              </div>

              <!-- Analysis cancelled -->
              <div
                v-if="store.analysisJob?.status === 'cancelled'"
                class="mt-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600"
              >
                分析任务已取消。
              </div>

              <!-- Analysis error -->
              <div
                v-if="store.analysisError"
                class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                <span>{{ store.analysisError }}</span>
              </div>
            </div>
          </div>

          <!-- Sub-tab 2.2: Candidates, Fine-tuning, Volume Mixer & Preview -->
          <div v-show="alignTab === 'tune'" class="space-y-4">
            <!-- Quick navigation helper -->
            <div class="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xs">
              <button
                type="button"
                class="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-cyan-700"
                @click="alignTab = 'range'"
              >
                <ArrowLeft class="h-3.5 w-3.5" />
                重新调整选区 / 重跑分析
              </button>
              <button
                type="button"
                :disabled="!store.canPreviewOrExport"
                class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                @click="goToStep('export')"
              >
                确认并去导出
                <ArrowRight class="h-3.5 w-3.5" />
              </button>
            </div>

            <!-- Analysis Candidates -->
            <div
              v-if="store.analysisResult"
              class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-slate-900">
                  候选插入位置 ({{ store.candidates.length }})
                </h3>
                <span class="text-[11px] text-slate-500">点击即可跳转并试听</span>
              </div>

              <div
                v-if="store.analysisResult.diagnostic"
                class="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
              >
                <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{{ store.analysisResult.diagnostic }}</span>
              </div>

              <div
                v-if="store.candidates.length > 0"
                class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                <CandidateCard
                  v-for="(cand, idx) in store.candidates"
                  :key="cand.id"
                  :candidate="cand"
                  :index="idx"
                  :selected="!store.manualMode && store.selectedCandidateId === cand.id"
                  :source-range="store.analysisResult.sourceRange"
                  @select="selectCandidateAndSeek(cand.id)"
                />
              </div>

              <div
                v-else
                class="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-600"
              >
                未找到可信候选。你可以返回「选区与生成插入点」调整范围，或直接在下方使用「手动落点模式」。
              </div>
            </div>

            <!-- Fine-tuning, Dual-track Mixer & Synced Preview -->
            <MixerAndPreview
              :playhead-us="videoPlayheadUs"
              :is-preview-playing="isPreviewPlaying"
              @play-preview="startPreviewPlayback"
              @stop-preview="stopPreviewPlayback"
            />
          </div>
        </div>

        <!-- Right Column: Sticky Video Monitor & Timeline -->
        <div class="space-y-4 lg:col-span-7 lg:sticky lg:top-20 lg:self-start">
          <!-- Video Monitor -->
          <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div class="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-xs">
              <span class="font-semibold text-slate-900">录像监视器</span>
              <span
                v-if="isPreviewPlaying"
                class="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
              >
                混音试听同步播放中 (原视频已静音)
              </span>
              <span v-else class="text-[11px] text-slate-500">
                {{ store.videoMedia ? '原始录像画面' : '等待导入录像' }}
              </span>
            </div>

            <div class="relative flex aspect-video items-center justify-center bg-slate-900">
              <video
                v-if="store.videoMedia"
                ref="videoEl"
                :src="videoFileSrc"
                controls
                preload="metadata"
                class="h-full w-full"
                @timeupdate="onVideoTimeUpdate"
                @seeked="onVideoTimeUpdate"
              />
              <div v-else class="px-6 text-center text-xs text-slate-400">
                上传街机手元录像后，可在此预览画面、点击时间线跳转，并与混音试听同步播放
              </div>
            </div>

            <!-- Precision Time & Frame-by-Frame Bar -->
            <MediaPrecisionBar
              v-if="store.videoMedia"
              :playhead-us="videoPlayheadUs"
              :duration-us="store.videoMedia.durationUs"
              :has-video="true"
              @seek="seekVideo"
            />

            <!-- Hidden synced preview audio element -->
            <audio
              v-if="store.previewAudioUrl"
              ref="previewAudioEl"
              :src="store.previewAudioUrl"
              class="hidden"
              @ended="onPreviewEnded"
            />
          </div>

          <!-- Full Video Timeline -->
          <TimelineBar
            v-if="store.videoMedia"
            :video-duration-us="store.videoMedia.durationUs"
            :video-range="store.resolvedVideoRange"
            :source-duration-us="store.resolvedSourceRange?.durationUs ?? null"
            :candidates="store.candidates"
            :selected-candidate-id="store.manualMode ? null : store.selectedCandidateId"
            :insertion-interval="store.insertionInterval"
            :fits-video="store.fitsVideo"
            :playhead-us="videoPlayheadUs"
            :preview-start-us="store.previewWindowStartUs"
            :preview-end-us="store.previewWindowEndUs"
            @seek="seekVideo"
            @select-candidate="selectCandidateAndSeek"
          />

          <!-- Video Search Range (Always under Timeline) -->
          <RangeSelector
            v-if="store.videoMedia"
            label="录像搜索选区 (videoRange)"
            hint="仅限制算法在录像哪段范围内搜索，不会裁切最终导出视频。"
            :duration-us="store.videoMedia.durationUs"
            :start-us="store.videoRangeStartUs"
            :end-us="store.videoRangeEndUs"
            accent="cyan"
            :current-playhead-us="videoPlayheadUs"
            @update:range="store.setVideoRange"
          />

          <!-- Step 2 -> Step 3 Footer Action -->
          <div
            v-if="store.canPreviewOrExport"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs"
          >
            <div class="text-emerald-900">
              <span class="font-semibold">已就绪：</span>
              <span class="tabular-nums">
                插入区间 {{ formatUs(store.insertionInterval?.startUs) }} – {{ formatUs(store.insertionInterval?.endUs) }}
              </span>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white transition hover:bg-emerald-500"
              @click="goToStep('export')"
            >
              <Download class="h-3.5 w-3.5" />
              试听满意，前往导出成片
              <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <!-- STEP 3: Export Panel (Focused View) -->
      <section v-show="currentStep === 'export'" class="mx-auto max-w-3xl space-y-4 py-2">
        <div class="flex items-center justify-between">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            @click="goToStep('align')"
          >
            <ArrowLeft class="h-3.5 w-3.5" />
            返回试听微调
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs transition hover:bg-slate-50"
            @click="goToStep('import')"
          >
            <FolderInput class="h-3.5 w-3.5" />
            更换素材
          </button>
        </div>

        <ExportPanel />
      </section>
    </main>
  </div>
</template>
