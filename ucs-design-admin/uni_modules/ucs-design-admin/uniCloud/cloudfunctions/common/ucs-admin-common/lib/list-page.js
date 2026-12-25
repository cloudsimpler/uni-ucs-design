const { fail } = require('./admin-access');
const literal = value => new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

// 使用调用方传入的作用域数据库，计数和列表共用相同条件。
module.exports = async function listPage(db, table, params = {}, fields, order, { where = {}, projection } = {}) {
	if (!params || typeof params !== 'object' || Array.isArray(params)) fail('查询参数不正确');
	const { keyword = '', page = 1, pageSize = 20 } = params;
	if (typeof keyword !== 'string' || keyword.length > 100) fail('搜索关键词格式不正确');
	if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) fail('分页参数不正确');
	const pattern = keyword.trim() && literal(keyword);
	if (pattern && !fields.length) fail('未配置可搜索字段');
	const search = pattern && db.command.or(fields.map(key => ({ [key]: pattern })));
	const filter = search && Object.keys(where).length ? db.command.and([where, search]) : search || where;
	const query = () => db.collection(table).where(filter);
	const { total } = await query().count();
	const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
	const rows = projection ? query().field(projection) : query();
	const sorted = order.reduce((q, [key, direction]) => q.orderBy(key, direction), rows);
	const { data } = await sorted.skip((current - 1) * pageSize).limit(pageSize).get();
	return { data, total, page: current, pageSize };
}
