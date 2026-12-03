<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, CheckCircle2, Download, Loader2, XCircle } from '@lucide/vue'
import { useAlignerStore } from '@/stores/aligner'
import { formatGainLabel, formatUs, isTerminalJobStatus } from '@/utils/time'

const store = useAlignerStore()

const job = computed(() => store.exportJob)
const isRunning = computed(() => job.value !== null && !isTerminalJobStatus(job.value.status))
const canSubmit = computed(
  () => store.canPreviewOrExport && store.exportConfirmed && !store.isExporting,
)
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Download class="h-4 w-4 text-emerald-600" />
        <h3 class="text-sm font-semibold text-slate-900">确认并导出成片</h3>
      </div>
      <span class="text-[11px] text-slate-500">保留完整录像画面与区间外现场原声</span>
    </div>

    <!-- Summary of what will be exported -->
    <div v-if="store.currentMix && store.insertionInterval" class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
      <div class="flex justify-between gap-2">
        <span class="text-slate-500">输出总时长 (整段保留)</span>
        <span class="tabular-nums font-medium text-slate-900">{{ formatUs(store.videoMedia?.durationUs) }}</span>
      </div>
      <div class="flex justify-between gap-2">
        <span class="text-slate-500">清晰曲目叠加区间 (录像)</span>
        <span class="tabular-nums font-medium text-emerald-700">
          {{ formatUs(store.insertionInterval.startUs) }} – {{ formatUs(store.insertionInterval.endUs) }}
        </span>
      </div>
      <div v-if="store.resolvedSourceRange" class="flex justify-between gap-2">
        <span class="text-slate-500">使用音源片段 (选区)</span>
        <span class="tabular-nums font-medium text-slate-800">
          {{ formatUs(store.resolvedSourceRange.startUs) }} – {{ formatUs(store.resolvedSourceRange.endUs) }}
        </span>
      </div>
      <div class="flex justify-between gap-2">
        <span class="text-slate-500">区间内混音增益</span>
        <span class="tabular-nums text-slate-700">
          现场 {{ formatGainLabel(store.effectiveLiveGain) }} / 音源 {{ formatGainLabel(store.effectiveSourceGain) }}
        </span>
      </div>
    </div>

    <!-- Explicit confirmation checkbox -->
    <label class="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
      <input
        v-model="store.exportConfirmed"
        type="checkbox"
        :disabled="!store.canPreviewOrExport || isRunning"
        class="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white accent-emerald-600"
      />
      <span>我已通过试听确认插入位置与双轨音量，开始导出整段视频 (`aligned.mp4`)。</span>
    </label>

    <!-- Action buttons -->
    <div class="mt-3 flex items-center gap-2">
      <button
        type="button"
        :disabled="!canSubmit"
        class="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        @click="store.startExport()"
      >
        <Loader2 v-if="isRunning" class="h-4 w-4 animate-spin" />
        <Download v-else class="h-4 w-4" />
        {{ isRunning ? '正在导出...' : '开始导出视频' }}
      </button>

      <button
        v-if="isRunning"
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
        @click="store.cancelExport()"
      >
        <XCircle class="h-3.5 w-3.5" />
        取消
      </button>
    </div>

    <!-- Export Progress -->
    <div v-if="job && isRunning" class="mt-3 space-y-1.5">
      <div class="flex items-center justify-between text-xs text-slate-600">
        <span>
          {{ job.status === 'queued' ? '排队中...' : job.status === 'cancelling' ? '正在取消...' : 'FFmpeg 混音与封装中...' }}
        </span>
        <span class="tabular-nums font-medium">{{ job.progress }}%</span>
      </div>
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          class="h-full rounded-full bg-emerald-600 transition-all duration-200"
          :style="{ width: `${job.progress}%` }"
        />
      </div>
    </div>

    <!-- Cancelled -->
    <div
      v-if="job?.status === 'cancelled'"
      class="mt-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600"
    >
      导出任务已取消，临时文件已清理。
    </div>

    <!-- Error -->
    <div
      v-if="store.exportError"
      class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
    >
      <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
      <span>{{ store.exportError }}</span>
    </div>

    <!-- Success + Download -->
    <div
      v-if="job?.status === 'succeeded' && job.downloadUrl"
      class="mt-3 space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 class="h-4 w-4" />
          <span>导出完成！</span>
        </div>
        <a
          :href="job.downloadUrl"
          download="aligned.mp4"
          class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
        >
          <Download class="h-3.5 w-3.5" />
          下载 aligned.mp4
        </a>
      </div>

      <video
        :src="job.downloadUrl"
        controls
        preload="metadata"
        class="w-full max-h-56 rounded-lg border border-slate-200 bg-black"
      />
    </div>
  </div>
</template>
