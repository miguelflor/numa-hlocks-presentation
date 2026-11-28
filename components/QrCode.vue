<script setup lang="ts">
import QRCode from 'qrcode'
import { ref, watchEffect } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Address encoded in the QR code. */
    url: string
    /** Rendered width/height in pixels. */
    size?: number
    /** Colour of the modules (the "dark" squares). */
    color?: string
    /** Colour of the background. */
    background?: string
  }>(),
  {
    size: 200,
    color: '#0f172a',
    background: '#ffffff',
  },
)

const svg = ref('')

watchEffect(async () => {
  svg.value = await QRCode.toString(props.url, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: props.color, light: props.background },
  })
})
</script>

<template>
  <figure class="qr-code">
    <div
      class="qr-code__image"
      :style="{ width: `${size}px`, height: `${size}px` }"
      role="img"
      :aria-label="`QR code linking to ${url}`"
      v-html="svg"
    />
  </figure>
</template>

<style scoped>
.qr-code {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.qr-code__image {
  padding: 0.5rem;
  border-radius: 0.75rem;
  background: white;
  box-shadow: 0 4px 16px rgb(15 23 42 / 0.12);
}

.qr-code__image :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.qr-code__caption {
  font-size: 0.7rem;
  opacity: 0.6;
}
</style>
