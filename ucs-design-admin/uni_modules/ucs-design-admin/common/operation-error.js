import { ElMessage } from 'element-plus';

export function showOperationError(message) {
	if (message) ElMessage.error({ message, duration: 4000, grouping: true });
}
