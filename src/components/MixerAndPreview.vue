<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  AlertTriangle,
  Crosshair,
  Loader2,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Volume2,
  VolumeX,
} from '@lucide/vue'
import { useAlignerStore } from '@/stores/aligner'
import { formatGainLabel, formatUs, parseTimeToUs } from '@/utils/time'

const props = defineProps<{
  playheadUs: number
  isPreviewPlaying: boolean
}>()

const emit = defineEmits<{
  (e: 'play-preview'): void
  (e: 'stop-preview'): void
}>()

const store = useAlignerStore()

const offsetMsInput = ref('0')
const manualStartInput = ref('00:00.000')

watch(
  () => store.offsetDeltaUs,
  (val) => {
    offsetMsInput.value = String(Math.round(val / 1000))
  },
  { immediate: true },
)

watch(
  () => store.manualVideoStartUs,
  (val) => {
    manualStartInput.value = formatUs(val)
  },
  { immediate: true },
)

const liveGainInput = computed({
  get: () => Number(store.liveGain.toFixed(2)),
  set: (v: number) => {
    if (Number.isFinite(v)) store.setLiveGain(v)
  },
})

const sourceGainInput = computed({
  get: () => Number(store.sourceGain.toFixed(2)),
  set: (v: number) => {
    if (Number.isFinite(v)) store.setSourceGain(v)
  },
})

function commitOffsetMs() {
  const n = Number(offsetMsInput.value)
  if (!Number.isFinite(n)) {
    offsetMsInput.value = String(Math.round(store.offsetDeltaUs / 1000))
    return
  }
  store.setOffsetDeltaMs(n)
}

function commitManualStart() {
  const parsed = parseTimeToUs(manualStartInput.value)
  if (parsed === null) {
    manualStartInput.value = formatUs(store.manualVideoStartUs)
    return
  }
  store.setManualVideoStartUs(parsed)
}
</script>

<template>
  <div class="space-y-4">
    <!-- Placement & Fine-tuning -->
    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Crosshair class="h-4 w-4 text-emerald-600" />
          <h3 class="text-sm font-semibold text-slate-900">落点微调与位置确认</h3>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-lg border px-2.5 py-1 text-xs transition"
            :class="
              store.manualMode
                ? 'border-cyan-300 bg-cyan-50 font-medium text-cyan-700'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            "
            @click="store.enableManualMode()"
          >
            {{ store.manualMode ? '手动落点模式' : '切换手动落点' }}
          </button>
          <button
            v-if="store.videoMedia"
            type="button"
            class="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition hover:bg-slate-100"
            @click="store.setManualVideoStartUs(props.playheadUs)"
          >
            以当前播放点为落点
          </button>
        </div>
      </div>

      <!-- Manual start time input when in manual mode -->
      <div v-if="store.manualMode" class="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
        <span class="text-xs text-slate-600">手动落点 (录像时间):</span>
        <input
          v-model="manualStartInput"
          type="text"
          class="w-32 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs tabular-nums text-slate-900 focus:border-cyan-500 focus:outline-none"
          @blur="commitManualStart"
          @keydown.enter="commitManualStart"
        />
        <span class="text-[11px] text-slate-400">支持 MM:SS.mmm 或秒数</span>
      </div>

      <!-- Effective placement summary -->
      <div v-if="store.insertionInterval" class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div class="text-[11px] text-slate-500">最终插入区间 (录像时间线)</div>
          <div class="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
            {{ formatUs(store.insertionInterval.startUs) }} – {{ formatUs(store.insertionInterval.endUs) }}
          </div>
        </div>
        <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div class="text-[11px] text-slate-500">叠加音源选区 (源时间线)</div>
          <div class="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
            {{ formatUs(store.resolvedSourceRange?.startUs) }} – {{ formatUs(store.resolvedSourceRange?.endUs) }}
          </div>
        </div>
      </div>

      <div
        v-else
        class="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500"
      >
        请先运行分析并选择候选，或点击「切换手动落点」指定插入位置。
      </div>

      <!-- Fits video warning -->
      <div
        v-if="store.insertionInterval && !store.fitsVideo"
        class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
      >
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
        <span>
          所选音源片段无法完整放入当前落点（超出录像时长 {{ formatUs(store.videoMedia?.durationUs) }}），请向前微调落点或缩短音源选区。
        </span>
      </div>

      <!-- Offset fine-tune buttons -->
      <div v-if="store.baseVideoStartUs !== null" class="mt-3 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs text-slate-500">毫秒微调 (修改偏移无需重跑分析)</span>
          <div class="flex items-center gap-1.5">
            <input
              v-model="offsetMsInput"
              type="number"
              step="1"
              class="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs tabular-nums text-slate-900 focus:border-cyan-500 focus:outline-none"
              @blur="commitOffsetMs"
              @keydown.enter="commitOffsetMs"
            />
            <span class="text-xs text-slate-500">ms</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
              @click="store.resetOffset()"
            >
              <RotateCcw class="h-3 w-3" />
              归零
            </button>
          </div>
        </div>

        <div class="grid grid-cols-6 gap-1.5">
          <button
            v-for="delta in [-100, -10, -1, 1, 10, 100]"
            :key="delta"
            type="button"
            class="rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-xs font-medium tabular-nums text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
            @click="store.nudgeOffsetMs(delta)"
          >
            {{ delta > 0 ? `+${delta}` : delta }}ms
          </button>
        </div>
      </div>
    </div>

    <!-- Dual-track Gain Mixer -->
    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Sliders class="h-4 w-4 text-cyan-600" />
          <h3 class="text-sm font-semibold text-slate-900">双轨音量增益</h3>
        </div>
        <span class="text-[11px] text-slate-500">仅在插入区间生效，区间外保留现场原声</span>
      </div>

      <div class="mt-3 space-y-3.5">
        <!-- Live track -->
        <div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-md border transition"
                :class="
                  store.liveMuted
                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                "
                :title="store.liveMuted ? '取消静音现场原声' : '静音现场原声'"
                @click="store.toggleLiveMute()"
              >
                <VolumeX v-if="store.liveMuted" class="h-3.5 w-3.5" />
                <Volume2 v-else class="h-3.5 w-3.5" />
              </button>
              <span class="text-xs font-medium text-slate-800">现场原声 (Live)</span>
            </div>
            <span class="tabular-nums text-xs text-slate-600">
              {{ formatGainLabel(store.effectiveLiveGain) }}
            </span>
          </div>

          <div class="mt-2.5 flex items-center gap-3">
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              :value="Math.min(4, store.liveGain)"
              class="h-1.5 flex-1 cursor-pointer accent-cyan-600"
              @input="store.setLiveGain(Number(($event.target as HTMLInputElement).value))"
            />
            <input
              v-model.number="liveGainInput"
              type="number"
              min="0"
              max="16"
              step="0.05"
              class="w-18 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs tabular-nums text-slate-900 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <!-- Source track -->
        <div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-md border transition"
                :class="
                  store.sourceMuted
                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                "
                :title="store.sourceMuted ? '取消静音清晰曲目' : '静音清晰曲目'"
                @click="store.toggleSourceMute()"
              >
                <VolumeX v-if="store.sourceMuted" class="h-3.5 w-3.5" />
                <Volume2 v-else class="h-3.5 w-3.5" />
              </button>
              <span class="text-xs font-medium text-slate-800">清晰曲目 (Source)</span>
            </div>
            <span class="tabular-nums text-xs text-slate-600">
              {{ formatGainLabel(store.effectiveSourceGain) }}
            </span>
          </div>

          <div class="mt-2.5 flex items-center gap-3">
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              :value="Math.min(4, store.sourceGain)"
              class="h-1.5 flex-1 cursor-pointer accent-emerald-600"
              @input="store.setSourceGain(Number(($event.target as HTMLInputElement).value))"
            />
            <input
              v-model.number="sourceGainInput"
              type="number"
              min="0"
              max="16"
              step="0.05"
              class="w-18 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Preview Deck -->
    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Play class="h-4 w-4 text-amber-600" />
          <h3 class="text-sm font-semibold text-slate-900">混音试听 (音画同步)</h3>
        </div>

        <div class="flex items-center gap-1.5 text-xs">
          <span class="text-slate-500">试听时长:</span>
          <select
            :value="store.previewDurationUs"
            class="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
            @change="store.previewDurationUs = Number(($event.target as HTMLSelectElement).value)"
          >
            <option :value="5_000_000">5 秒</option>
            <option :value="8_000_000">8 秒</option>
            <option :value="15_000_000">15 秒</option>
            <option :value="30_000_000">30 秒</option>
          </select>
        </div>
      </div>

      <!-- Preview Volume Control -->
      <div class="mt-3 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <button
          type="button"
          class="flex h-6 w-6 shrink-0 items-center justify-center rounded border transition"
          :class="
            store.previewVolume === 0
              ? 'border-rose-200 bg-rose-50 text-rose-600'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          "
          :title="store.previewVolume === 0 ? '恢复试听音量' : '静音试听'"
          @click="store.setPreviewVolume(store.previewVolume === 0 ? 1 : 0)"
        >
          <VolumeX v-if="store.previewVolume === 0" class="h-3.5 w-3.5" />
          <Volume2 v-else class="h-3.5 w-3.5" />
        </button>
        <span class="shrink-0 text-xs font-medium text-slate-700">试听播放音量</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="store.previewVolume"
          class="h-1.5 flex-1 cursor-pointer accent-amber-600"
          @input="store.setPreviewVolume(Number(($event.target as HTMLInputElement).value))"
        />
        <span class="w-10 text-right text-xs font-medium tabular-nums text-slate-700">
          {{ Math.round(store.previewVolume * 100) }}%
        </span>
      </div>

      <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          :disabled="!store.canPreviewOrExport || store.previewLoading"
          class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
          @click="store.requestPreview({ checkpoint: 'early' })"
        >
          <Loader2 v-if="store.previewLoading" class="h-3.5 w-3.5 animate-spin" />
          <Play v-else class="h-3.5 w-3.5" />
          前段检查点 (Early)
        </button>

        <button
          type="button"
          :disabled="!store.canPreviewOrExport || store.previewLoading"
          class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
          @click="store.requestPreview({ checkpoint: 'late' })"
        >
          <Loader2 v-if="store.previewLoading" class="h-3.5 w-3.5 animate-spin" />
          <Play v-else class="h-3.5 w-3.5" />
          后段检查点 (Late)
        </button>

        <button
          type="button"
          :disabled="!store.canPreviewOrExport || store.previewLoading"
          class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          @click="store.requestPreview({ startUs: props.playheadUs })"
        >
          从当前位置试听
        </button>
      </div>

      <!-- Preview error -->
      <div
        v-if="store.previewError"
        class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
      >
        <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
        <span>{{ store.previewError }}</span>
      </div>

      <!-- Active preview status -->
      <div
        v-if="store.previewAudioUrl && store.previewWindowStartUs !== null && store.previewWindowEndUs !== null"
        class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs"
      >
        <div class="text-amber-800">
          <span>试听窗口: </span>
          <strong class="tabular-nums">
            {{ formatUs(store.previewWindowStartUs) }} – {{ formatUs(store.previewWindowEndUs) }}
          </strong>
        </div>
        <div class="flex items-center gap-2">
          <button
            v-if="!isPreviewPlaying"
            type="button"
            class="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
            @click="emit('play-preview')"
          >
            <Play class="h-3 w-3" />
            重播试听
          </button>
          <button
            v-else
            type="button"
            class="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            @click="emit('stop-preview')"
          >
            <Square class="h-3 w-3" />
            停止试听
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
