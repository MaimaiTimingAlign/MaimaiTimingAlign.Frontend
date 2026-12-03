<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RotateCcw, Scissors } from '@lucide/vue'
import { clampUs, formatUs, parseTimeToUs } from '@/utils/time'

const props = defineProps<{
  label: string
  hint: string
  durationUs: number
  startUs: number | null
  endUs: number | null
  accent: 'cyan' | 'emerald'
  currentPlayheadUs?: number | null
}>()

const emit = defineEmits<{
  (e: 'update:range', startUs: number | null, endUs: number | null): void
}>()

const effectiveStart = computed(() => props.startUs ?? 0)
const effectiveEnd = computed(() => props.endUs ?? props.durationUs)

const startInput = ref(formatUs(effectiveStart.value))
const endInput = ref(formatUs(effectiveEnd.value))
const inputError = ref<string | null>(null)

watch(
  [effectiveStart, effectiveEnd],
  ([s, e]) => {
    startInput.value = formatUs(s)
    endInput.value = formatUs(e)
    inputError.value = null
  },
  { immediate: true },
)

const leftPercent = computed(() => {
  if (props.durationUs <= 0) return 0
  return (effectiveStart.value / props.durationUs) * 100
})

const widthPercent = computed(() => {
  if (props.durationUs <= 0) return 100
  return Math.max(0, ((effectiveEnd.value - effectiveStart.value) / props.durationUs) * 100)
})

const isValid = computed(() => {
  return (
    effectiveStart.value >= 0 &&
    effectiveEnd.value <= props.durationUs &&
    effectiveEnd.value > effectiveStart.value
  )
})

function commitStartInput() {
  const parsed = parseTimeToUs(startInput.value)
  if (parsed === null) {
    inputError.value = '时间格式无效，请使用 MM:SS.mmm 或秒数'
    startInput.value = formatUs(effectiveStart.value)
    return
  }
  const clamped = clampUs(parsed, 0, Math.max(0, effectiveEnd.value - 1_000))
  inputError.value = null
  emit('update:range', clamped, props.endUs)
}

function commitEndInput() {
  const parsed = parseTimeToUs(endInput.value)
  if (parsed === null) {
    inputError.value = '时间格式无效，请使用 MM:SS.mmm 或秒数'
    endInput.value = formatUs(effectiveEnd.value)
    return
  }
  const clamped = clampUs(parsed, Math.min(props.durationUs, effectiveStart.value + 1_000), props.durationUs)
  inputError.value = null
  emit('update:range', props.startUs, clamped === props.durationUs ? null : clamped)
}

function onSliderStart(e: Event) {
  const val = Number((e.target as HTMLInputElement).value)
  const clamped = Math.min(val, effectiveEnd.value - 100_000)
  emit('update:range', Math.max(0, clamped), props.endUs)
}

function onSliderEnd(e: Event) {
  const val = Number((e.target as HTMLInputElement).value)
  const clamped = Math.max(val, effectiveStart.value + 100_000)
  emit('update:range', props.startUs, clamped >= props.durationUs ? null : clamped)
}

function setStartFromPlayhead() {
  if (props.currentPlayheadUs === null || props.currentPlayheadUs === undefined) return
  const clamped = clampUs(props.currentPlayheadUs, 0, Math.max(0, effectiveEnd.value - 1_000))
  emit('update:range', clamped, props.endUs)
}

function setEndFromPlayhead() {
  if (props.currentPlayheadUs === null || props.currentPlayheadUs === undefined) return
  const clamped = clampUs(
    props.currentPlayheadUs,
    Math.min(props.durationUs, effectiveStart.value + 1_000),
    props.durationUs,
  )
  emit('update:range', props.startUs, clamped >= props.durationUs ? null : clamped)
}

function resetFull() {
  emit('update:range', 0, null)
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Scissors
          class="h-3.5 w-3.5"
          :class="accent === 'cyan' ? 'text-cyan-600' : 'text-emerald-600'"
        />
        <span class="text-xs font-semibold text-slate-900">{{ label }}</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="tabular-nums text-[11px] text-slate-500">
          选区时长 {{ formatUs(effectiveEnd - effectiveStart) }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 transition hover:bg-slate-100"
          @click="resetFull"
        >
          <RotateCcw class="h-3 w-3" />
          整段
        </button>
      </div>
    </div>

    <p class="mt-1 text-[11px] text-slate-500">{{ hint }}</p>

    <!-- Visual range bar + dual range inputs -->
    <div class="relative mt-3 h-7 flex items-center">
      <div class="relative h-2 w-full rounded-full bg-slate-200 overflow-hidden">
        <div
          class="absolute top-0 bottom-0 rounded-full transition-all duration-75"
          :class="accent === 'cyan' ? 'bg-cyan-500/80' : 'bg-emerald-500/80'"
          :style="{ left: `${leftPercent}%`, width: `${widthPercent}%` }"
        />
      </div>
      <input
        type="range"
        :min="0"
        :max="durationUs"
        :step="100000"
        :value="effectiveStart"
        aria-label="选区起点"
        class="range-thumb pointer-events-none absolute inset-0 w-full appearance-none bg-transparent"
        @input="onSliderStart"
      />
      <input
        type="range"
        :min="0"
        :max="durationUs"
        :step="100000"
        :value="effectiveEnd"
        aria-label="选区终点"
        class="range-thumb pointer-events-none absolute inset-0 w-full appearance-none bg-transparent"
        @input="onSliderEnd"
      />
    </div>

    <!-- Time inputs -->
    <div class="mt-2 grid grid-cols-2 gap-2.5">
      <div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 mb-1">
          <span>起点 (包含)</span>
          <button
            v-if="currentPlayheadUs !== null && currentPlayheadUs !== undefined"
            type="button"
            class="font-medium text-cyan-600 hover:text-cyan-700"
            @click="setStartFromPlayhead"
          >
            设为当前点
          </button>
        </div>
        <input
          v-model="startInput"
          type="text"
          class="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          @blur="commitStartInput"
          @keydown.enter="commitStartInput"
        />
      </div>

      <div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 mb-1">
          <span>终点 (不含)</span>
          <button
            v-if="currentPlayheadUs !== null && currentPlayheadUs !== undefined"
            type="button"
            class="font-medium text-cyan-600 hover:text-cyan-700"
            @click="setEndFromPlayhead"
          >
            设为当前点
          </button>
        </div>
        <input
          v-model="endInput"
          type="text"
          class="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          @blur="commitEndInput"
          @keydown.enter="commitEndInput"
        />
      </div>
    </div>

    <p v-if="inputError || !isValid" class="mt-1.5 text-[11px] text-rose-600">
      {{ inputError || '选区必须满足 0 ≤ 起点 < 终点 ≤ 素材时长' }}
    </p>
  </div>
</template>

<style scoped>
.range-thumb::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  pointer-events: auto;
  width: 14px;
  height: 14px;
  border-radius: 9999px;
  background: #ffffff;
  border: 2px solid #0f172a;
  cursor: ew-resize;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
}

.range-thumb::-moz-range-thumb {
  pointer-events: auto;
  width: 14px;
  height: 14px;
  border-radius: 9999px;
  background: #ffffff;
  border: 2px solid #0f172a;
  cursor: ew-resize;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
}
</style>
