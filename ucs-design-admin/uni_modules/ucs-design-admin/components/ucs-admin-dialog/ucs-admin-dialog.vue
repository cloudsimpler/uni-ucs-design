<template>
 <ElDialog v-bind="$attrs" class="admin-scroll-dialog">
  <template v-for="name in Object.keys($slots).filter(name => name !== 'default')" #[name]="slotProps">
   <slot :name="name" v-bind="slotProps || {}" />
  </template>
  <slot v-if="tableBody" />
  <ElScrollbar v-else class="dialog-scrollbar" max-height="calc(var(--admin-dialog-form-max-height, 85dvh) - 112px)">
   <div class="dialog-scroll-content"><slot /></div>
  </ElScrollbar>
 </ElDialog>
</template>
<script setup>
import { computed, useAttrs } from 'vue';
import { ElDialog, ElScrollbar } from 'element-plus';
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/scrollbar/style/css.mjs';
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const tableBody = computed(() => String(attrs.class || '').includes('admin-table-dialog') ||
 String(attrs['body-class'] || attrs.bodyClass || '').includes('admin-table-dialog-body'));
</script>
<style>
.el-dialog.admin-scroll-dialog { display: flex; flex-direction: column; max-height: var(--admin-dialog-form-max-height, 85dvh); overflow: hidden; }
.admin-scroll-dialog > .el-dialog__header, .admin-scroll-dialog > .el-dialog__footer { flex-shrink: 0; }
.admin-scroll-dialog > .el-dialog__body { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 0; overflow: hidden; }
.dialog-scrollbar { flex: 1; min-width: 0; min-height: 0; }
.dialog-scroll-content { padding: 20px var(--admin-dialog-inset, 24px); box-sizing: border-box; }
.dialog-scrollbar .el-scrollbar__wrap { overscroll-behavior: contain; }
</style>
