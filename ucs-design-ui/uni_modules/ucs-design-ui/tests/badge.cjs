const assert = require('node:assert/strict');
const path = require('node:path');
const { runtime, renderer } = require('./helpers/runtime.cjs');

(async () => {
  const r = runtime(), { h, reactive } = r.vue;
  const Badge = (await r.importFile(path.resolve(__dirname, '../components/ucs-badge/ucs-badge.vue'))).default;
  const core = await r.importFile(path.resolve(__dirname, '../core/config.js'));
  const { renderer: rr, node } = renderer();
  const root = node('root'), props = reactive({ value: 0, max: 99, backgroundColor: ['red', 'blue'] });
  const app = rr.createApp({ render: () => h('view', [
    h(Badge, props), h(Badge, props, { default: () => h('content') })
  ]) });
  app.component('ucs-text', (await r.importFile(path.resolve(__dirname, '../components/ucs-text/ucs-text.vue'))).default);
  app.mount(root);
  const nodes = n => [n, ...n.children.flatMap(nodes)];
  const markers = () => nodes(root).filter(n => n.props.class?.startsWith('ucs-badge__'));
  const content = nodes(root).find(n => n.type === 'content');
  assert(content); assert.equal(markers().length, 0);
  for (const [value, expected] of [[100,'99+'], [99,'99'], ['  NEW ', 'NEW'], ['0','0'], ['120','120']]) {
    props.value = value; await r.flush();
    assert.equal(markers().length, 2);
    assert(nodes(markers()[0]).some(n => n.text === expected));
  }
  props.value = 0; props.showZero = true; props.dot = true; props.offsetX = 3; props.offsetY = 2;
  await r.flush();
  const [plain, wrapped] = markers();
  assert.equal(plain.props.style.position, undefined);
  assert.equal(wrapped.props.style.position, 'absolute');
  assert.equal(wrapped.props.style.top, '-6px');
  assert.equal(wrapped.props.style.right, '-3px');
  assert.equal(wrapped.props.style.backgroundColor, 'red');
  core.updateConfig(r.data({ themeMode: 'dark', typographyOffset: 4 })); await r.flush();
  assert.equal(wrapped.props.style.backgroundColor, 'blue');
  assert.equal(wrapped.props.style.height, '21px');
  assert.equal(nodes(wrapped).find(n => n.type === 'text').props.style.lineHeight, '21px');
  props.showZero = false; await r.flush();
  assert.equal(markers()[1].props.class, 'ucs-badge__dot');
  assert.equal(markers()[1].props.style.height, '7px');
  props.dot = false; await r.flush();
  assert.equal(markers().length, 0); assert(nodes(root).includes(content));
  app.unmount();
  console.log('PASS standalone and wrapped badges, priority, limits, offsets, theme and font');
})().catch(error => { console.error(error); process.exitCode = 1; });
