<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, Clock } from '@lucide/vue'
import { clampUs, formatUs } from '@/utils/time'

const props = defineProps<{
  playheadUs: number
  durationUs: number
  hasVideo: boolean
}>()

const emit = defineEmits<{
  (e: 'seek', us: number): void
}>()

const fps = ref<60 | 30>(60)

const frameUs = computed(() => Math.round(1_000_000 / fps.value))

function stepBy(deltaUs: number) {
  const target = clampUs(props.playheadUs + deltaUs, 0, props.durationUs)
  emit('seek', target)
}

function toggleFps() {
  fps.value = fps.value === 60 ? 30 : 60
}
</script>

<template>
  <div
    class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs"
  >
    <!-- Step / Frame Navigation -->
    <div v-if="hasVideo" class="flex flex-wrap items-center gap-1">
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        title="后退 1 秒"
        @click="stepBy(-1_000_000)"
      >
        -1s
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        :title="`后退 5 帧 (${fps}fps)`"
        @click="stepBy(-frameUs * 5)"
      >
        -5帧
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100"
        :title="`上一帧 (${fps}fps)`"
        @click="stepBy(-frameUs)"
      >
        <ChevronLeft class="h-3 w-3" />
        1帧
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100"
        :title="`下一帧 (${fps}fps)`"
        @click="stepBy(frameUs)"
      >
        1帧
        <ChevronRight class="h-3 w-3" />
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        :title="`前进 5 帧 (${fps}fps)`"
        @click="stepBy(frameUs * 5)"
      >
        +5帧
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        title="前进 1 秒"
        @click="stepBy(1_000_000)"
      >
        +1s
      </button>
      <button
        type="button"
        class="ml-0.5 rounded border border-cyan-200 bg-cyan-50 px-1.5 py-1 text-[10px] font-medium tabular-nums text-cyan-700 transition hover:bg-cyan-100"
        title="点击切换逐帧步进基准帧率 (60fps / 30fps)"
        @click="toggleFps"
      >
        {{ fps }}fps
      </button>
    </div>

    <!-- Audio-only step controls -->
    <div v-else class="flex flex-wrap items-center gap-1">
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        @click="stepBy(-1_000_000)"
      >
        -1s
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        @click="stepBy(-100_000)"
      >
        -100ms
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100"
        @click="stepBy(-10_000)"
      >
        -10ms
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100"
        @click="stepBy(10_000)"
      >
        +10ms
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        @click="stepBy(100_000)"
      >
        +100ms
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-100"
        @click="stepBy(1_000_000)"
      >
        +1s
      </button>
    </div>

    <!-- Precise Timestamp Display -->
    <div class="ml-auto flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700">
      <Clock class="h-3 w-3 text-slate-400" />
      <strong class="font-semibold text-slate-900">{{ formatUs(playheadUs, true) }}</strong>
      <span class="text-slate-300">/</span>
      <span class="text-slate-500">{{ formatUs(durationUs, true) }}</span>
    </div>
  </div>
</template>
