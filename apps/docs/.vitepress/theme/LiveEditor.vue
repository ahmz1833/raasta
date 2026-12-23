<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useData } from "vitepress";
import type { EditorController, EditorOptions } from "@raasta/editor";
import { demos, faDemos } from "./demos";

const props = defineProps<{ demo: keyof typeof demos }>();
const host = ref<HTMLElement>();
const failed = ref(false);
const { isDark, lang } = useData();
let editor: EditorController | undefined;
let unmounted = false;

const theme = () => (isDark.value ? "dark" : "light");

onMounted(async () => {
  try {
    const { createEditor } = await import("@raasta/editor");
    const persian: EditorOptions = lang.value === "fa" ? { locale: "fa", ...faDemos[props.demo] } : {};
    if (!unmounted) editor = createEditor(host.value!, { ...demos[props.demo], ...persian, theme: theme() });
  } catch (error) {
    console.error(error);
    failed.value = true;
  }
});
watch(isDark, () => editor?.updateOptions({ theme: theme() }));
onBeforeUnmount(() => {
  unmounted = true;
  editor?.destroy();
});
</script>

<template>
  <div ref="host" class="vp-raw live-editor">
    <p v-if="failed && lang === 'fa'">ویرایشگر بارگذاری نشد. صفحه را دوباره بارگذاری کنید.</p>
    <p v-else-if="failed">The live editor could not load. Reload the page to try again.</p>
  </div>
</template>
