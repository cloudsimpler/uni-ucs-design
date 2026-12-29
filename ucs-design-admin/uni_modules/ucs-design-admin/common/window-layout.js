import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import pagesJson from '@/pages.json';
import store from './store.js';

// 窗口被响应式布局隐藏时，组件可能仍然挂载。
export function useWindowVisibility(key) {
  const root = ref(null);
  let observer;
  function sync() {
    store[key] = Boolean(root.value?.offsetWidth && root.value.offsetHeight);
  }
  onMounted(() => {
    sync();
    observer = new ResizeObserver(sync);
    observer.observe(root.value);
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    store[key] = false;
  });
  return root;
}

// Keep the brand, menu and uni-app window allocation on the same width.
export const sidebarWidth = computed(() => store.isCollapsed
  ? '64px'
  : (pagesJson.leftWindow?.style?.width || '208px'));

export function syncSidebarWidth() {
  uni.setLeftWindowStyle({ width: sidebarWidth.value });
}
