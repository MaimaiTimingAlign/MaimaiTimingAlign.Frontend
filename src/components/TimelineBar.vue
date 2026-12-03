<script setup lang="ts">
import { computed, ref } from 'vue'
import { RotateCcw, ZoomIn, ZoomOut } from '@lucide/vue'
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

const trackInnerRef = ref<HTMLDivElement | null>(null)
const zoom = ref(1)

const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16]

function zoomIn() {
  const next = ZOOM_STEPS.find((z) => z > zoom.value)
  if (next !== undefined) zoom.value = next
}

function zoomOut() {
  const prev = [...ZOOM_STEPS].reverse().find((z) => z < zoom.value)
  if (prev !== undefined) zoom.value = prev
}

function resetZoom() {
  zoom.value = 1
}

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
  const count = Math.max(5, Math.min(40, Math.round(5 * zoom.value)))
  const items: { label: string; left: number }[] = []
  for (let i = 0; i <= count; i++) {
    const us = Math.round((props.videoDurationUs * i) / count)
    items.push({ label: formatUs(us, zoom.value >= 4), left: (i / count) * 100 })
  }
  return items
})

function onTrackClick(e: MouseEvent) {
  const el = trackInnerRef.value
  if (!el || props.videoDurationUs <= 0) return
  const rect = el.getBoundingClientRect()
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  emit('seek', Math.round(ratio * props.videoDurationUs))
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
    <!-- Header & Legend & Zoom Controls -->
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex items-center gap-3">
        <span class="font-semibold text-slate-900">完整录像时间线</span>
        <span class="tabular-nums text-slate-500">
          当前播放: <strong class="font-mono text-slate-900">{{ formatUs(playheadUs) }}</strong> /
          <span class="font-mono">{{ formatUs(videoDurationUs) }}</span>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <!-- Legend -->
        <div class="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
          <span class="inline-flex items-center gap-1">
            <span class="h-2.5 w-2.5 rounded-xs border border-slate-400 bg-slate-200" />
            原视频
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="h-2.5 w-2.5 rounded-xs border border-cyan-600 bg-cyan-500/35" />
            搜索选区
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-500/35" />
            插入点
          </span>
          <span v-if="previewStartUs !== null" class="inline-flex items-center gap-1">
            <span class="h-2.5 w-2.5 rounded-xs bg-amber-500" />
            试听窗口
          </span>
        </div>

        <!-- Zoom Controls -->
        <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            :disabled="zoom <= ZOOM_STEPS[0]"
            class="flex h-6 w-6 items-center justify-center rounded text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            title="缩小时间线"
            @click="zoomOut"
          >
            <ZoomOut class="h-3.5 w-3.5" />
          </button>
          <span class="min-w-10 text-center text-[11px] font-medium tabular-nums text-slate-700">
            {{ zoom }}x
          </span>
          <button
            type="button"
            :disabled="zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]"
            class="flex h-6 w-6 items-center justify-center rounded text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            title="放大时间线"
            @click="zoomIn"
          >
            <ZoomIn class="h-3.5 w-3.5" />
          </button>
          <button
            v-if="zoom > 1"
            type="button"
            class="flex h-6 items-center gap-0.5 rounded px-1.5 text-[10px] font-medium text-slate-600 transition hover:bg-white hover:text-slate-900"
            title="重置缩放为 1x"
            @click="resetZoom"
          >
            <RotateCcw class="h-3 w-3" />
            1x
          </button>
        </div>
      </div>
    </div>

    <!-- Scrollable Timeline Viewport (with left/right padding for edge interaction) -->
    <div class="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/70">
      <div
        class="px-5 py-2.5"
        :style="{ width: `${zoom * 100}%`, minWidth: '100%' }"
      >
        <!-- Interactive Inner Track Area -->
        <div
          ref="trackInnerRef"
          class="relative cursor-pointer select-none space-y-2"
          @click="onTrackClick"
        >
          <!-- Track 1: Original Video + Search Range (videoRange) -->
          <div class="relative h-8 rounded-md border border-slate-300 bg-slate-200/70">
            <span
              class="pointer-events-none absolute top-1 left-1.5 z-10 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 shadow-2xs"
            >
              原视频
            </span>

            <!-- Search Range Color Band -->
            <div
              v-if="videoRange"
              class="absolute top-0 bottom-0 rounded-sm border-x-2 border-cyan-600 bg-cyan-500/30 transition-all duration-75"
              :style="{
                left: `${pct(videoRange.startUs)}%`,
                width: `${Math.max(0.4, widthPct(videoRange.startUs, videoRange.endUs))}%`,
              }"
              :title="`搜索选区: ${formatUs(videoRange.startUs)} – ${formatUs(videoRange.endUs)}`"
            />

            <!-- Preview Window Highlight -->
            <div
              v-if="previewStartUs !== null && previewEndUs !== null"
              class="absolute bottom-0 h-1.5 rounded-t bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.6)]"
              :style="{
                left: `${pct(previewStartUs)}%`,
                width: `${Math.max(0.5, widthPct(previewStartUs, previewEndUs))}%`,
              }"
              :title="`试听窗口: ${formatUs(previewStartUs)} – ${formatUs(previewEndUs)}`"
            />
          </div>

          <!-- Track 2: Insertion Point -->
          <div class="relative h-8 rounded-md border border-slate-200 bg-white">
            <span
              class="pointer-events-none absolute top-1 left-1.5 z-10 rounded bg-slate-100/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
            >
              插入点
            </span>

            <div
              v-if="insertionInterval"
              class="absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded border transition-all duration-100"
              :class="
                fitsVideo
                  ? 'border-emerald-600 bg-emerald-500/30 text-emerald-900'
                  : 'border-rose-600 bg-rose-500/30 text-rose-900'
              "
              :style="{
                left: `${pct(insertionInterval.startUs)}%`,
                width: `${Math.max(0.6, widthPct(insertionInterval.startUs, insertionInterval.endUs))}%`,
              }"
              :title="`插入区间: ${formatUs(insertionInterval.startUs)} – ${formatUs(insertionInterval.endUs)}`"
            >
              <span class="truncate px-1.5 text-[10px] font-medium tabular-nums">
                {{ formatUs(insertionInterval.startUs) }} – {{ formatUs(insertionInterval.endUs) }}
              </span>
            </div>
          </div>

          <!-- Playhead spanning both tracks -->
          <div
            class="pointer-events-none absolute -top-1 -bottom-1 z-20 w-0.5 bg-slate-900 shadow-xs"
            :style="{ left: `${pct(playheadUs)}%` }"
          >
            <div class="-ml-1.5 h-2.5 w-3.5 rounded-b bg-slate-900" />
          </div>
        </div>

        <!-- Time Ruler -->
        <div class="relative mt-2 h-4 text-[10px] tabular-nums text-slate-400">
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
    </div>
  </div>
</template>
