import { withSessionHandling } from '../../common/session-errors.js';
const api = uniCloud.importObject('uni-id-co', { customUI: true });
export const call = (method, params) => withSessionHandling(() => api[method](params));
