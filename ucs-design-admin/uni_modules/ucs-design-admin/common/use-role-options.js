import { ref, onBeforeUnmount } from 'vue';
import { PAGE_SIZE } from './pagination.js';
import { tableLoadError } from './session-errors.js';

export function useRoleOptions(request) {
	const rows = ref([]), loading = ref(false), error = ref('');
	const page = ref(1), size = ref(PAGE_SIZE), total = ref(0);
	let keyword = '', sequence = 0;
	function reset() {
		sequence++;
		loading.value = false;
		rows.value = [];
		total.value = 0;
		error.value = '';
	}
	onBeforeUnmount(reset);
	async function load(current) {
		const id = ++sequence;
		loading.value = true;
		error.value = '';
		try {
			const result = await request({ keyword, current, size: size.value });
			if (sequence !== id) return;
			page.value = result.pagination.current;
			total.value = result.pagination.count;
			rows.value = result.data;
		} catch (e) {
			if (sequence !== id) return;
			error.value = tableLoadError(e);
			rows.value = [];
		} finally {
			if (sequence === id) loading.value = false;
		}
	}
	function search(value = '') {
		keyword = value;
		return load(1);
	}
	return { rows, loading, error, page, size, total, search, load, reset };
}
