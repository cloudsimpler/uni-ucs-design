const assert = require('node:assert/strict');
const path = require('node:path');
const { runtime, renderer } = require('./helpers/runtime.cjs');

(async () => {
  const r = runtime(), { h, ref, reactive, onUnmounted } = r.vue;
  const Tab = (await r.importFile(path.resolve(__dirname, '../components/ucs-page-tabbar/ucs-page-tabbar.vue'))).default;
  const { renderer: rr, node } = renderer();
  const model = ref('invalid'), root = node('root'), events = [], mounts = [], removed = [];
  const list = reactive([{ value: 'a', label: 'A', badge: 0, dot: true }, { value: 'b', dot: true }, { value: 'c', disabled: true }]);
  let guard, release;
  const Panel = { props: ['name'], setup(props) {
    mounts.push(props.name);
    onUnmounted(() => removed.push(props.name));
    return () => h('panel', { name: props.name });
  }};
  const slots = { overlay: () => h('overlay') };
  for (const name of ['a', 'b', 'c']) slots[name] = p => h(Panel, { name, active: p.active });
  const app = rr.createApp({ render: () => h(Tab, {
    list, modelValue: model.value, beforeChange: e => guard?.(e),
    'onUpdate:modelValue': value => { model.value = value; events.push('update:' + value); },
    onChange: e => events.push('change:' + e.value), onReselect: e => events.push('again:' + e.value)
  }, slots) });
  for (const name of ['ucs-text','ucs-icon','ucs-safe-area']) app.component(name, { render: () => h('stub') });
  const state = app.mount(root).$.subTree.component.setupState; await r.flush();
  const nodes = n => [n, ...n.children.flatMap(nodes)];
  const find = cls => nodes(root).filter(n => n.props.class === 'ucs-page-tabbar__' + cls);
  const tap = i => find('item')[i].props.onTap();
  assert.deepEqual(mounts, ['a']); assert.equal(model.value, 'a');
  assert.equal(find('badge').length, 1); assert.equal(find('dot').length, 1);
  tap(0); tap(2); assert.deepEqual(events, ['update:a','again:a']);
  guard = () => false; tap(1); assert.equal(model.value, 'a');
  guard = () => new Promise(resolve => { release = resolve; });
  tap(1); tap(1); model.value = 'b'; await r.flush(); release(true); await r.flush();
  assert.equal(events.length, 2); assert.deepEqual(mounts, ['a','b']);
  assert.equal(find('panel')[0].props.style.visibility, 'hidden');
  assert.equal(find('panel')[0].props.style.pointerEvents, 'none');
  guard = undefined; tap(0); await r.flush();
  assert.deepEqual(events.slice(-2), ['update:a','change:a']);
  const cached = state.panels;
  for (let i = 0; i < 100; i++) {
    tap(i % 2 ? 0 : 1); await r.flush();
    assert.equal(state.panels, cached);
  }
  assert.deepEqual(mounts, ['a','b']);
  guard = () => new Promise(resolve => { release = resolve; });
  tap(1); list[1].badge = 7; list[2].disabled = false; await r.flush();
  assert.equal(state.panels, cached);
  list[1] = { ...list[1], label: 'Updated' }; await r.flush();
  release(true); await r.flush(); assert.equal(model.value, 'b');
  tap(0); list[0].disabled = true; await r.flush();
  list[0].disabled = false; await r.flush(); release(true); await r.flush();
  assert.equal(model.value, 'b');
  guard = undefined; list[2].disabled = true; tap(0); await r.flush();
  list.reverse(); await r.flush(); assert.deepEqual(removed, []);
  list.splice(1, 1); await r.flush(); assert.deepEqual(removed, ['b']);
  list.push({ value: 'b' }, { value: 'b' }, { value: 'overlay' }, { value: 'item' });
  await r.flush(); assert.equal(find('item').length, 3);
  list[1].disabled = true; await r.flush(); assert.equal(model.value, 'b');
  assert.deepEqual(mounts, ['a','b','b']);
  list[2].disabled = true; await r.flush(); assert.equal(model.value, '');
  assert(find('panel').every(n => n.props.style.visibility === 'hidden'));
  list.splice(0); await r.flush(); assert.equal(find('footer').length, 0);
  assert(nodes(root).some(n => n.type === 'overlay'));
  list.push({ value: 'a' }, { value: 'b' }); await r.flush();
  guard = () => new Promise(resolve => { release = resolve; });
  tap(1); app.unmount(); release(true); await r.flush(); assert.equal(model.value, 'a');
  for (const name of ['catalog','navigation','theme']) {
    await r.importFile(path.resolve(__dirname, '../../../pages/index/components/' + name + '-panel.vue'));
  }
  const Home = (await r.importFile(path.resolve(__dirname, '../../../pages/index/index.uvue'))).default;
  r.context.uni = { getWindowInfo: () => ({ statusBarHeight: 24 }) };
  const demo = rr.createApp(Home);
  for (const name of ['page-tabbar','page','text','icon','status-bar','safe-area','button','toast','progress','loading','spinner','empty']) {
    demo.component('ucs-' + name, (await r.importFile(path.resolve(__dirname, '../components/ucs-' + name + '/ucs-' + name + '.vue'))).default);
  }
  const home = demo.mount(root).$.setupState;
  await r.flush();
  const visible = () => nodes(find('panel').find(n => n.props.style.visibility === 'visible'));
  assert.equal(find('panel').length, 1);
  assert(visible().some(n => n.type === 'input'));
  nodes(root).find(n => n.type === 'input').props.onInput({ detail: { value: 'ucs-page-tabbar' } }); await r.flush();
  assert.equal(visible().filter(n => n.props.class === 'demo-row').length, 1);
  tap(1); await r.flush(); assert.equal(home.current, 'demo');
  assert(visible().some(n => n.type === 'button'));
  visible().find(n => n.type === 'button').props.onClick({}); await r.flush(); assert.equal(find('badge').length, 1);
  tap(2); await r.flush(); for (const row of visible().filter(n => n.props.class === 'demo-row')) row.props.onTap(); await r.flush();
  assert(visible().some(n => n.props.class === 'ucs-progress ucs-progress--line'));
  const core = await r.importFile(path.resolve(__dirname, '../core/config.js'));
  assert.equal(core.getThemeMode(), 'dark'); assert.equal(core.getConfig().typographyOffset, 4);
  tap(0); await r.flush(); assert.equal(visible().find(n => n.type === 'input').props.value, 'ucs-page-tabbar');
  assert.equal(find('panel').length, 3); demo.unmount();
  console.log('PASS page-tabbar and index demo');
})().catch(error => { console.error(error); process.exitCode = 1; });
