import { tableLoadError } from '../../common/session-errors.js';
import { PAGE_SIZE } from '../../common/pagination.js';
import { reactive, ref } from 'vue';

export function usePlatformList(request) {
	const rows = ref([]);
	const auth = ref({});
	const keyword = ref('');
	const loading = ref(false);
	const error = ref('');
	const pagination = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
	let appliedKeyword = '';
	let requestId = 0;

	async function load({ current = pagination.current, size = pagination.size } = {}) {
		const id = ++requestId;
		loading.value = true;
		error.value = '';
		try {
			const result = await request({ keyword: appliedKeyword, current, size });
			if (id !== requestId) return;
			if (result.errCode) throw result;
			rows.value = result.data;
			auth.value = result.auth;
			Object.assign(pagination, result.pagination);
		} catch (e) {
			if (id === requestId) {
				rows.value = [];
				pagination.count = 0;
				error.value = tableLoadError(e);
			}
		} finally {
			if (id === requestId) loading.value = false;
		}
	}

	function search() {
		appliedKeyword = keyword.value.trim();
		return load({ current: 1 });
	}

	return { rows, auth, keyword, loading, error, pagination, load, search, changePage: load };
}
