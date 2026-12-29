import { computed } from 'vue';
import { menuTree, MENU_TYPE } from './menu.js';

export const isAssignablePage = menu => menu.menu_type === MENU_TYPE.PAGE && menu.feature_scope !== 'builtin';

function canGrantPage(menu, auth) {
	return auth.isAdmin || (auth.menu_ids?.includes(menu.menu_id) &&
		(!menu.readPermission || auth.permission?.includes(menu.readPermission)));
}

// 产品只分配页面，角色另外分配操作。父节点只统计可授予的子项。
function buildTree(menus, permissions, auth) {
	const grouped = new Map();
	for (const item of [...permissions].sort((a, b) =>
		(a.sort || 0) - (b.sort || 0) || a.permission_id.localeCompare(b.permission_id))) {
		if (!grouped.has(item.menu_id)) grouped.set(item.menu_id, []);
		grouped.get(item.menu_id).push(item);
	}
	function visit(menu) {
		const id = menu.menu_id;
		const page = menu.menu_type === MENU_TYPE.PAGE;
		if (page && !isAssignablePage(menu)) {
			grouped.delete(id);
			return { key: 'menu:' + id, label: menu.name, builtin: true, disabled: true, children: [] };
		}
		const disabled = page && !!auth && !canGrantPage(menu, auth);
		const node = { key: 'menu:' + id, label: menu.name, menuId: page ? id : null, disabled };
		if (page && auth) {
			node.read = menu.readPermission;
			node.children = (grouped.get(id) || []).map(item => ({
				key: 'permission:' + item.permission_id, label: item.permission_name,
				permissionId: item.permission_id, menuId: id, read: node.read,
				disabled: disabled || (!auth.isAdmin && !auth.permission?.includes(item.permission_id))
			}));
			grouped.delete(id);
		} else node.children = page ? [] : menu.children.map(visit);
		if (!page) node.disabled = !node.children.some(child => !child.disabled);
		return node;
	}
	const tree = menuTree(menus).map(visit);
	if (grouped.size) tree.push({
		key: 'invalid', label: '归属异常权限（需修正所属页面）', disabled: true,
		children: [...grouped.values()].flat().map(item => ({
			key: 'permission:' + item.permission_id, label: item.permission_name,
			permissionId: item.permission_id, disabled: true
		}))
	});
	return tree;
}

export function useAuthorizationTree(menus, form, permissions, auth) {
	const permissionTree = computed(() => buildTree(menus.value, permissions?.value || [], auth?.value));
	// 回显旧角色时只补齐已有授权依赖的页面和查询，不能触发全选。
	function restoreDependencies() {
		const pages = new Set(form.menu_ids), rights = new Set(form.permission);
		const owners = new Set(permissions.value.filter(item => rights.has(item.permission_id)).map(item => item.menu_id));
		for (const menu of menus.value) {
			if (menu.menu_type !== MENU_TYPE.PAGE) continue;
			if (!isAssignablePage(menu)) {
				pages.delete(menu.menu_id);
				continue;
			}
			if (!canGrantPage(menu, auth.value)) continue;
			if (!pages.has(menu.menu_id) && !owners.has(menu.menu_id)) continue;
			pages.add(menu.menu_id);
			if (menu.readPermission) rights.add(menu.readPermission);
		}
		form.menu_ids = [...pages];
		form.permission = [...rights];
	}
	const states = computed(() => {
		const pages = new Set(form.menu_ids), rights = new Set(form.permission);
		const result = new Map();
		function visit(node) {
			const children = (node.children || []).map(visit).filter(child => !child.disabled);
			const selected = node.permissionId ? rights.has(node.permissionId) : pages.has(node.menuId);
			const checked = node.builtin || (children.length ? children.every(child => child.checked) : selected);
			const partial = !checked && (selected || children.some(child => child.checked || child.partial));
			const state = { checked, partial, disabled: node.disabled };
			result.set(node.key, state);
			return state;
		}
		permissionTree.value.forEach(visit);
		return result;
	});
	function toggleNode(node, checked) {
		if (node.disabled) return;
		const pages = new Set(form.menu_ids), rights = new Set(form.permission);
		function toggle(item) {
			if (item.disabled) return;
			if (item.menuId && checked) {
				pages.add(item.menuId);
				if (item.read) rights.add(item.read);
			}
			if (item.permissionId) {
				if (checked) rights.add(item.permissionId);
				else rights.delete(item.permissionId);
			} else {
				if (!checked && item.menuId) pages.delete(item.menuId);
				item.children.forEach(toggle);
			}
		}
		// 取消查询必须清除整页，不能留下缺少查询的操作。
		if (!checked && node.permissionId && node.permissionId === node.read) {
			pages.delete(node.menuId);
			for (const item of permissions.value) {
				if (item.menu_id === node.menuId) rights.delete(item.permission_id);
			}
		} else toggle(node);
		form.menu_ids = [...pages];
		if (permissions) form.permission = [...rights];
	}
	return { permissionTree, states, toggleNode, restoreDependencies };
}
