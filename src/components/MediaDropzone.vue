<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlertTriangle, CheckCircle2, Clapperboard, Film, Upload } from '@lucide/vue'
import type { MediaInfo } from '@/types/api'
import { formatUs } from '@/utils/time'

const props = defineProps<{
  kind: 'video' | 'source'
  media: MediaInfo | null
  uploading: boolean
  progress: number
  error: string | null
}>()

const emit = defineEmits<{
  (e: 'select-file', file: File): void
}>()

const isDragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const title = computed(() => (props.kind === 'video' ? '街机手元录像' : '同版内录视频 / 音源'))
const subtitle = computed(() =>
  props.kind === 'video'
    ? '支持 MP4 / MOV / MKV 等含视频与音轨的文件'
    : '支持视频平台下载的内录谱面视频 (MP4/MKV) 或纯音频，自动提取音轨',
)
const accept = computed(() =>
  props.kind === 'video'
    ? 'video/*,.mp4,.mkv,.mov'
    : 'video/*,audio/*,.mp4,.mkv,.mov,.flac,.wav,.mp3,.aac',
)

const videoStream = computed(() => {
  if (!props.media || props.media.videoIndex === null) return null
  return props.media.streams.find((s) => s.index === props.media?.videoIndex) ?? null
})

const audioStream = computed(() => {
  if (!props.media) return null
  return props.media.streams.find((s) => s.index === props.media?.audioIndex) ?? null
})

function openPicker() {
  fileInput.value?.click()
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) {
    emit('select-file', file)
    input.value = ''
  }
}

function onDrop(e: DragEvent) {
  isDragging.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file) {
    emit('select-file', file)
  }
}
</script>

<template>
  <div
    class="relative rounded-xl border transition-colors shadow-xs"
    :class="[
      isDragging
        ? 'border-cyan-500 bg-cyan-50/70'
        : media
          ? 'border-slate-200 bg-white'
          : 'border-dashed border-slate-300 bg-white hover:border-slate-400',
    ]"
    @dragover.prevent="isDragging = true"
    @dragleave.prevent="isDragging = false"
    @drop.prevent="onDrop"
  >
    <input
      ref="fileInput"
      type="file"
      class="hidden"
      :accept="accept"
      @change="onFileChange"
    />

    <div class="p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
            :class="
              kind === 'video'
                ? 'border-cyan-200 bg-cyan-50 text-cyan-600'
                : 'border-emerald-200 bg-emerald-50 text-emerald-600'
            "
          >
            <Film v-if="kind === 'video'" class="h-4.5 w-4.5" />
            <Clapperboard v-else class="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 class="text-sm font-semibold text-slate-900">{{ title }}</h3>
            <p class="text-xs text-slate-500">{{ subtitle }}</p>
          </div>
        </div>

        <button
          type="button"
          :disabled="uploading"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          @click="openPicker"
        >
          <Upload class="h-3.5 w-3.5" />
          {{ media ? '更换文件' : '选择文件' }}
        </button>
      </div>

      <!-- Upload progress -->
      <div v-if="uploading" class="mt-3 space-y-1.5">
        <div class="flex items-center justify-between text-xs text-slate-600">
          <span>正在上传并探测媒体流...</span>
          <span class="tabular-nums font-medium">{{ progress }}%</span>
        </div>
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            class="h-full rounded-full bg-cyan-600 transition-all duration-150"
            :style="{ width: `${progress}%` }"
          />
        </div>
      </div>

      <!-- Error -->
      <div
        v-if="error"
        class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
      >
        <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
        <span>{{ error }}</span>
      </div>

      <!-- Loaded media metadata -->
      <div v-if="media && !uploading" class="mt-3 space-y-2 border-t border-slate-100 pt-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-800">
            <CheckCircle2 class="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span class="truncate" :title="media.name">{{ media.name }}</span>
          </div>
          <span class="tabular-nums shrink-0 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            {{ formatUs(media.durationUs) }}
          </span>
        </div>

        <div class="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
          <span
            v-if="videoStream"
            class="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 tabular-nums"
          >
            视频: {{ videoStream.width }}×{{ videoStream.height }} ({{ videoStream.codec }})
          </span>
          <span
            v-if="audioStream"
            class="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 tabular-nums"
          >
            音频: {{ audioStream.sampleRate ? `${Math.round(audioStream.sampleRate / 1000)}kHz` : '' }}
            {{ audioStream.channels ? `${audioStream.channels}ch` : '' }} ({{ audioStream.codec }})
          </span>
          <span
            v-if="media.timestampOriginUs !== 0"
            class="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-700 tabular-nums"
          >
            流起始偏移: {{ formatUs(media.timestampOriginUs) }}
          </span>
        </div>
      </div>

      <!-- Empty drop hint -->
      <div
        v-else-if="!uploading && !error"
        class="mt-3 cursor-pointer rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-3 text-center text-xs text-slate-500 transition hover:border-slate-300 hover:text-slate-700"
        @click="openPicker"
      >
        拖拽文件到此处，或点击选择文件上传
      </div>
    </div>
  </div>
</template>
