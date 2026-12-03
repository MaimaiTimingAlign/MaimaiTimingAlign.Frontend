<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Candidate, Interval } from '@/types/api'
import { formatUs } from '@/utils/time'

const props = defineProps<{
  videoDurationUs: number
  videoRange: Interval | null
  sourceDurationUs: number | null
  candidates: Candidate[]
  selectedCandidateId: string | null
  insertionInterval: Interval | null
  fitsVideo: boolean
  playheadUs: number
  previewStartUs: number | null
  previewEndUs: number | null
}>()

const emit = defineEmits<{
  (e: 'seek', us: number): void
  (e: 'select-candidate', id: string): void
}>()

const trackRef = ref<HTMLDivElement | null>(null)

function pct(us: number): number {
  if (props.videoDurationUs <= 0) return 0
  return Math.max(0, Math.min(100, (us / props.videoDurationUs) * 100))
}

function widthPct(startUs: number, endUs: number): number {
  if (props.videoDurationUs <= 0) return 0
  const s = Math.max(0, startUs)
  const e = Math.min(props.videoDurationUs, endUs)
  return Math.max(0, ((e - s) / props.videoDurationUs) * 100)
}

const ticks = computed(() => {
  if (props.videoDurationUs <= 0) return []
  const count = 5
  const items: { label: string; left: number }[] = []
  for (let i = 0; i <= count; i++) {
    const us = Math.round((props.videoDurationUs * i) / count)
    items.push({ label: formatUs(us, false), left: (i / count) * 100 })
  }
  return items
})

function onTrackClick(e: MouseEvent) {
  const el = trackRef.value
  if (!el || props.videoDurationUs <= 0) return
  const rect = el.getBoundingClientRect()
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  emit('seek', Math.round(ratio * props.videoDurationUs))
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex items-center gap-3">
        <span class="font-semibold text-slate-900">完整录像时间线</span>
        <span class="tabular-nums text-slate-500">
          当前播放: <strong class="text-slate-900">{{ formatUs(playheadUs) }}</strong> / {{ formatUs(videoDurationUs) }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-sm bg-cyan-500/25 border border-cyan-500/70" />
          搜索选区
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-sm bg-emerald-500/40 border border-emerald-600" />
          插入区间
        </span>
        <span v-if="previewStartUs !== null" class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-sm bg-amber-500" />
          试听窗口
        </span>
      </div>
    </div>

    <!-- Track -->
    <div
      ref="trackRef"
      class="relative mt-3 h-14 cursor-pointer select-none overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
      @click="onTrackClick"
    >
      <!-- Search range band -->
      <div
        v-if="videoRange"
        class="absolute top-0 bottom-0 border-x border-cyan-500/50 bg-cyan-500/12"
        :style="{
          left: `${pct(videoRange.startUs)}%`,
          width: `${widthPct(videoRange.startUs, videoRange.endUs)}%`,
        }"
      />

      <!-- Unselected candidates -->
      <template v-for="(cand, idx) in candidates" :key="cand.id">
        <button
          v-if="cand.id !== selectedCandidateId && sourceDurationUs"
          type="button"
          class="absolute top-1.5 h-4 rounded border border-slate-400/70 bg-white/80 px-1 text-[10px] leading-none text-slate-700 hover:border-slate-600 hover:bg-white"
          :style="{
            left: `${pct(cand.videoStartUs)}%`,
            width: `${Math.max(1.2, widthPct(cand.videoStartUs, cand.videoStartUs + sourceDurationUs))}%`,
          }"
          :title="`候选 #${idx + 1} (${formatUs(cand.videoStartUs)})`"
          @click.stop="emit('select-candidate', cand.id)"
        >
          <span class="truncate block">#{{ idx + 1 }}</span>
        </button>
      </template>

      <!-- Active insertion span -->
      <div
        v-if="insertionInterval"
        class="absolute top-6 bottom-2 rounded border transition-all duration-100"
        :class="
          fitsVideo
            ? 'border-emerald-600 bg-emerald-500/30'
            : 'border-rose-600 bg-rose-500/30'
        "
        :style="{
          left: `${pct(insertionInterval.startUs)}%`,
          width: `${Math.max(0.8, widthPct(insertionInterval.startUs, insertionInterval.endUs))}%`,
        }"
        :title="`插入区间: ${formatUs(insertionInterval.startUs)} – ${formatUs(insertionInterval.endUs)}`"
      />

      <!-- Preview window highlight -->
      <div
        v-if="previewStartUs !== null && previewEndUs !== null"
        class="absolute bottom-0 h-1.5 rounded-t bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.6)]"
        :style="{
          left: `${pct(previewStartUs)}%`,
          width: `${Math.max(0.6, widthPct(previewStartUs, previewEndUs))}%`,
        }"
      />

      <!-- Playhead -->
      <div
        class="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-slate-900 shadow-xs"
        :style="{ left: `${pct(playheadUs)}%` }"
      >
        <div class="-ml-1.5 h-2.5 w-3.5 rounded-b bg-slate-900" />
      </div>
    </div>

    <!-- Time ruler -->
    <div class="relative mt-1.5 h-4 text-[10px] tabular-nums text-slate-400">
      <span
        v-for="(tick, idx) in ticks"
        :key="idx"
        class="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
        :style="{ left: `${tick.left}%` }"
      >
        {{ tick.label }}
      </span>
    </div>
  </div>
</template>
