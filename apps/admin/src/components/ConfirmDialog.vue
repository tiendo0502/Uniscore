<script setup lang="ts">
import { AppButton, AppDialog, AppField } from '@uniscore/ui';
import { ref, useId } from 'vue';

const props = withDefaults(defineProps<{ title: string; confirmLabel: string; busy: boolean; danger?: boolean; needsReason?: boolean }>(), {
  danger: false,
  needsReason: false,
});
const emit = defineEmits<{ confirm: [reason: string]; close: [] }>();
const reason = ref('');
const formId = useId();
</script>

<template>
  <AppDialog :title="title" @close="emit('close')">
    <form :id="formId" class="space-y-4" @submit.prevent="emit('confirm', reason.trim())">
      <div><slot /></div>
      <AppField v-if="props.needsReason" v-slot="{ id, describedBy }" label="Lý do" hint="Được lưu trong nhật ký kiểm toán.">
        <textarea :id="id" v-model="reason" :aria-describedby="describedBy" required rows="3" maxlength="500" class="field" />
      </AppField>
    </form>
    <template #footer>
      <AppButton @click="emit('close')">Hủy</AppButton>
      <AppButton type="submit" :form="formId" :kind="danger ? 'danger' : 'primary'" :busy="busy">{{ confirmLabel }}</AppButton>
    </template>
  </AppDialog>
</template>
