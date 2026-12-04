<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, CheckCircle2, HelpCircle } from '@lucide/vue'
import type { Candidate, Interval } from '@/types/api'
import { formatSignedMs, formatUs } from '@/utils/time'

const props = defineProps<{
  candidate: Candidate
  index: number
  selected: boolean
  sourceRange: Interval
}>()

const emit = defineEmits<{
  (e: 'select'): void
}>()

const coveragePct = computed(() => {
  if (props.candidate.sourceDurationUs <= 0) return 0
  return Math.min(100, Math.round((props.candidate.matchedUs / props.candidate.sourceDurationUs) * 100))
})

const statusMeta = computed(() => {
  switch (props.candidate.status) {
    case 'complete':
      return {
        label: '完整匹配',
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        icon: CheckCircle2,
      }
    case 'partial':
      return {
        label: '部分匹配',
        cls: 'border-amber-200 bg-amber-50 text-amber-700',
        icon: HelpCircle,
      }
    case 'needsReview':
      return {
        label: '待确认',
        cls: 'border-rose-200 bg-rose-50 text-rose-700',
        icon: AlertTriangle,
      }
  }
})

const algorithmLabels = computed(() =>
  props.candidate.algorithms.map((a) => {
    if (a === 'fingerprint') return '峰值指纹'
    if (a === 'bands') return '分频带'
    if (a === 'rhythm') return '按键节奏'
    return a
  }),
)

function segLeft(seg: Interval): number {
  const total = props.sourceRange.durationUs
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, ((seg.startUs - props.sourceRange.startUs) / total) * 100))
}

function segWidth(seg: Interval): number {
  const total = props.sourceRange.durationUs
  if (total <= 0) return 0
  return Math.max(0.8, Math.min(100, (seg.durationUs / total) * 100))
}
</script>

<template>
  <button type="button" class="w-full rounded-xl border p-3 text-left transition" :class="selected
    ? 'border-emerald-500 bg-emerald-50/60 shadow-[0_0_0_1px_rgba(16,185,129,0.2)]'
    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-slate-50'
    " @click="emit('select')">
    <div class="flex items-start justify-between gap-2">
      <div class="flex items-center gap-2">
        <span
          class="inline-flex h-5 min-w-5 items-center justify-center rounded px-1.5 text-[11px] font-bold tabular-nums"
          :class="selected ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'">
          #{{ index + 1 }}
        </span>
        <div>
          <div class="text-sm font-semibold tabular-nums text-slate-900">
            {{ formatUs(Math.max(0, candidate.videoStartUs)) }}
          </div>
          <div class="text-[11px] text-slate-500 tabular-nums">
            排序分 {{ candidate.score.toFixed(2) }}
          </div>
        </div>
      </div>

      <span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
        :class="statusMeta.cls">
        <component :is="statusMeta.icon" class="h-3 w-3" />
        {{ statusMeta.label }}
      </span>
    </div>

    <!-- Source coverage mini bar -->
    <div class="mt-2.5">
      <div class="mb-1 flex items-center justify-between text-[11px] text-slate-500">
        <span>音源匹配情况</span>
        <span class="tabular-nums text-slate-700">
          {{ coveragePct }}% ({{ formatUs(candidate.matchedUs, false) }} / {{ formatUs(candidate.sourceDurationUs,
            false) }})
        </span>
      </div>
      <div class="relative h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div v-for="(seg, idx) in candidate.sourceCoverage" :key="idx"
          class="absolute top-0 bottom-0 rounded-full bg-emerald-500"
          :style="{ left: `${segLeft(seg)}%`, width: `${segWidth(seg)}%` }" />
      </div>
    </div>

    <!-- Diagnostics & tags -->
    <div class="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
      <span class="rounded border px-1.5 py-0.5" :class="candidate.tailMatched
        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
        : 'border-slate-200 bg-white text-slate-500'
        ">
        {{ candidate.tailMatched ? '结尾有匹配' : '结尾无匹配' }}
      </span>

      <span class="rounded border border-slate-200 bg-white px-1.5 py-0.5 tabular-nums text-slate-600">
        前后差: {{ formatSignedMs(candidate.earlyLateDifferenceUs) }}
      </span>

      <span v-for="algo in algorithmLabels" :key="algo"
        class="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-500">
        {{ algo }}
      </span>
    </div>

    <p v-if="candidate.videoStartUs < 0" class="mt-2 text-xs text-slate-600">
      录像从音源中途开始，跳过选区开头 {{ formatUs(-candidate.videoStartUs) }}。
    </p>
    <div v-if="!candidate.fitsVideo"
      class="mt-2 flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
      <AlertTriangle class="h-3.5 w-3.5 shrink-0 text-rose-500" />
      <span>音源选区从此落点放入会超出录像末尾，请调整落点或音源选区。</span>
    </div>
  </button>
</template>
