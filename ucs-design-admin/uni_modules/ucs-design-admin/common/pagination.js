import { reactive, ref } from 'vue';

export const PAGE_SIZES = Object.freeze([20, 40, 60, 80, 100]);
export const PAGE_SIZE = PAGE_SIZES[0];
export const PAGER_COUNT = 5;

export function useListPagination(load) {
	const keyword = ref('');
	const appliedKeyword = ref('');
	const pagination = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
	function search() {
		appliedKeyword.value = keyword.value.trim();
		return changePage({ current: 1, size: pagination.size });
	}
	function changePage({ current, size }) {
		pagination.current = current;
		pagination.size = size;
		return load();
	}
	function listParams() {
		return { keyword: appliedKeyword.value, page: pagination.current, pageSize: pagination.size };
	}
	function syncPage({ page, pageSize, total }) {
		Object.assign(pagination, { current: page, size: pageSize, count: total });
	}
	return { keyword, appliedKeyword, pagination, search, changePage, listParams, syncPage };
}
