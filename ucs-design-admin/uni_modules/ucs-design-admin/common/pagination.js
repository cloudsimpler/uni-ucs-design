import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue';

export const PAGE_SIZES = Object.freeze([20, 40, 60, 80, 100]);
export const PAGE_SIZE = PAGE_SIZES[0];
export const PAGER_COUNT = 5;

export const PAGINATION_LAYOUT = Object.freeze({
	FULL: 'total, sizes, prev, pager, next, jumper',
	DEFAULT: 'total, sizes, prev, pager, next',
	SIMPLE: 'total, prev, pager, next'
});

// 将页容量变化和同一轮页码校正合并为一次查询。
export function usePaginationProps(getOptions, onChange) {
	let pending;
	function schedule(update) {
		if (bindings.value.disabled) return;
		if (pending) {
			Object.assign(pending, update);
			return;
		}
		pending = update;
		nextTick(() => {
			const change = pending;
			pending = null;
			if (!change || bindings.value.disabled) return;
			const { currentPage, pageSize, total } = bindings.value;
			const size = change.size ?? pageSize;
			const current = size !== pageSize ? 1 : change.current ?? currentPage;
			if (size !== pageSize || current !== currentPage) onChange({ current, size, count: total });
		});
	}
	onBeforeUnmount(() => { pending = null; });
	const bindings = computed(() => {
		const { current = 1, size = PAGE_SIZE, count = 0, loading, pageSizes = PAGE_SIZES, layout = PAGINATION_LAYOUT.FULL } = getOptions();
		return {
			background: true, layout, pageSizes, pagerCount: PAGER_COUNT,
			currentPage: current, pageSize: size, total: count, disabled: !!loading,
			'onUpdate:currentPage': current => schedule({ current }),
			'onUpdate:pageSize': size => schedule({ size })
		};
	});
	return bindings;
}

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
