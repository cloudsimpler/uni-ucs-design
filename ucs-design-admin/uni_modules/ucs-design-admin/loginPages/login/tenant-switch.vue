<template>
  <section class="tenant-switch" aria-labelledby="switch-title">
    <h1 id="switch-title">切换租户</h1>
    <p class="intro">您已登录其他租户，请选择要访问的系统。</p>
    <dl>
      <div>
        <dt>当前租户</dt>
        <dd><strong>{{ info.current.name || '当前系统' }}</strong><span>{{ info.current.tenant_no }}</span></dd>
      </div>
      <div class="target">
        <dt>目标租户</dt>
        <dd><strong>{{ info.target?.name || '目标系统' }}</strong><span>{{ info.number }}</span></dd>
      </div>
    </dl>
    <p class="notice" :class="{ warning: info.error }" role="status">
      {{ info.error || (action === 'check' ? '正在检查目标租户…' : '切换后需要重新登录目标租户。') }}
    </p>
    <el-button v-if="info.available" type="primary" :disabled="!!action" :loading="action === 'confirm'" @click="$emit('confirm')">
      退出并切换
    </el-button>
    <el-button v-else type="primary" :disabled="!!action" :loading="action === 'check'" @click="$emit('check')">
      重新检查
    </el-button>
    <el-button :disabled="!!action" :loading="action === 'back'" @click="$emit('back')">返回当前系统</el-button>
  </section>
</template>

<script setup>
import { ElButton } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
defineProps({ info: { type: Object, required: true }, action: String });
defineEmits(['confirm', 'check', 'back']);
</script>

<style scoped>
h1 { margin: 0; font-size: 34px; line-height: 1.4; }
.intro, .notice { color: var(--el-text-color-secondary); line-height: 1.6; }
.intro { margin: 8px 0 32px; font-size: 16px; }
dl { display: grid; gap: 12px; margin: 0; }
dl > div { padding: 16px 20px; border: 1px solid var(--el-border-color); border-radius: 8px; }
dt { font-size: 14px; color: var(--el-text-color-secondary); }
dd { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 6px 0 0; }
strong { font-size: 18px; overflow-wrap: anywhere; }
dd span { font-variant-numeric: tabular-nums; color: var(--el-text-color-regular); }
.target { border-color: var(--el-color-primary-light-7); background: var(--el-color-primary-light-9); }
.target dt, .target span { color: var(--el-color-primary); }
.notice { margin: 20px 0; font-size: 14px; }
.warning { color: var(--el-color-warning-dark-2); }
.tenant-switch .el-button { width: 100%; height: 48px; margin: 0; font-size: 16px; }
.tenant-switch .el-button + .el-button { margin-top: 12px; }
</style>
