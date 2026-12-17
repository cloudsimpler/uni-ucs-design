const assert = require('node:assert/strict');
const path = require('node:path');
const { runtime, renderer } = require('./helpers/runtime.cjs');

(async () => {
  const r = runtime(), { h, ref, reactive, onUnmounted } = r.vue;
  const { useTabbar } = await r.importFile(path.resolve(__dirname, '../index.js'));
  const seed = [{ value: 'home' }, { value: 'news' }];
  const nav = useTabbar({ list: seed });
  assert.equal(nav.current.value, 'home');
  nav.list.reverse();
  assert.equal(nav.setBadge('news', '99+'), true);
  assert.equal(nav.list[0].badge, '99+');
  assert.equal(seed[1].badge, undefined);
  assert.equal(nav.setDot('news'), true);
  nav.clearBadge('news');
  assert.equal(nav.list[0].dot, true);
  assert.equal(nav.list[0].badge, '');
  assert.equal(nav.setBadge('news', NaN), false);
  assert.equal(nav.setDot('missing'), false);
  const Tab = (await r.importFile(path.resolve(__dirname, '../components/ucs-page-tabbar/ucs-page-tabbar.vue'))).default;
  const { renderer: rr, node } = renderer();
  const model = ref('invalid'), root = node('root'), events = [], mounts = [], removed = [];
  const list = reactive([{ value: 'a', label: 'A', badge: 0, dot: true }, { value: 'b', dot: true }, { value: 'c' }]);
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
  app.component('ucs-badge', (await r.importFile(path.resolve(__dirname, '../components/ucs-badge/ucs-badge.vue'))).default);
  const state = app.mount(root).$.subTree.component.setupState; await r.flush();
  const nodes = n => [n, ...n.children.flatMap(nodes)];
  const find = cls => nodes(root).filter(n => n.props.class === 'ucs-page-tabbar__' + cls);
  const markers = type => find('footer').flatMap(nodes).filter(n => n.props.class === 'ucs-badge__' + type);
  const tap = i => find('item')[i].props.onTap();
  assert.deepEqual(mounts, ['a']); assert.equal(model.value, 'a');
  assert.equal(markers('label').length, 0); assert.equal(markers('dot').length, 2);
  list[0].badge = '0'; await r.flush();
  assert.equal(markers('label').length, 1); assert.equal(markers('dot').length, 1);
  tap(0); assert.deepEqual(events, ['update:a','again:a']);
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
  tap(1); list[1].badge = 7; list[2].dot = true; await r.flush();
  assert.equal(state.panels, cached);
  list[1] = { ...list[1], label: 'Updated' }; await r.flush();
  release(true); await r.flush(); assert.equal(model.value, 'b');
  tap(2); const target = list.pop(); await r.flush();
  list.push(target); await r.flush(); release(true); await r.flush();
  assert.equal(model.value, 'b');
  guard = undefined; tap(0); await r.flush();
  list.reverse(); await r.flush(); assert.deepEqual(removed, []);
  list.splice(1, 1); await r.flush(); assert.deepEqual(removed, ['b']);
  list.push({ value: 'b' }, { value: 'b' }, { value: 'overlay' }, { value: 'item' });
  await r.flush(); assert.equal(find('item').length, 3);
  list.splice(1, 1); await r.flush(); assert.equal(model.value, 'c');
  list.shift(); await r.flush(); assert.equal(model.value, 'b');
  assert.deepEqual(mounts, ['a','b','c','b']);
  list.splice(0); await r.flush(); assert.equal(model.value, '');
  await r.flush(); assert.equal(find('footer').length, 0);
  assert(nodes(root).some(n => n.type === 'overlay'));
  list.push({ value: 'a' }, { value: 'b' }); await r.flush();
  guard = () => new Promise(resolve => { release = resolve; });
  tap(1); app.unmount(); release(true); await r.flush(); assert.equal(model.value, 'a');
  for (const name of ['catalog','navigation','theme']) {
    await r.importFile(path.resolve(__dirname, '../../../pages/index/components/' + name + '-panel.vue'));
  }
  const custom = rr.createApp({ render: () => h(Tab, {
    list: [{ value: 'custom' }], modelValue: 'custom', safeAreaInsetBottom: false
  }, { item: ({ item }) => h('custom-item', { value: item.value }) }) });
  for (const name of ['ucs-badge','ucs-text','ucs-icon','ucs-safe-area']) custom.component(name, { render: () => h('stub') });
  custom.mount(root); await r.flush();
  assert.equal(find('symbol').length, 0);
  assert(nodes(find('item')[0]).some(n => n.type === 'custom-item' && n.props.value === 'custom'));
  custom.unmount();
  const Home = (await r.importFile(path.resolve(__dirname, '../../../pages/index/index.uvue'))).default;
  r.context.uni = { getWindowInfo: () => ({ statusBarHeight: 24 }) };
  const demo = rr.createApp(Home);
  for (const name of ['badge','dialog','popup','page-tabbar','page','text','icon','status-bar','safe-area','button','toast','progress','loading','spinner','empty']) {
    demo.component('ucs-' + name, (await r.importFile(path.resolve(__dirname, '../components/ucs-' + name + '/ucs-' + name + '.vue'))).default);
  }
  const home = demo.mount(root).$.setupState;
  await r.flush();
  const visible = () => nodes(find('panel').find(n => n.props.style.visibility === 'visible'));
  const labelHeight = () => nodes(find('symbol')[0]).find(n => n.type === 'text').props.style.lineHeight;
  assert.equal(labelHeight(), '18px');
  assert.equal(find('bar')[0].props.style.minHeight, '50px');
  assert(nodes(find('symbol')[0]).some(n => n.props.style?.marginTop === '2px'));
  assert.equal(find('panel').length, 1);
  assert(visible().some(n => n.type === 'input'));
  nodes(root).find(n => n.type === 'input').props.onInput({ detail: { value: 'ucs-page-tabbar' } }); await r.flush();
  assert.equal(visible().filter(n => n.props.class === 'demo-row').length, 1);
  tap(1); await r.flush(); assert.equal(home.current, 'demo');
  assert(visible().some(n => n.type === 'button'));
  visible().find(n => n.type === 'button').props.onClick({}); await r.flush(); assert.equal(markers('label').length, 1);
  const buttons = visible().filter(n => n.type === 'button');
  buttons[3].props.onClick({}); await r.flush(); assert.equal(markers('dot').length, 0);
  buttons[2].props.onClick({}); await r.flush(); assert.equal(markers('dot').length, 1);
  buttons[3].props.onClick({}); await r.flush(); assert.equal(markers('dot').length, 0);
  visible().filter(n => n.type === 'button')[1].props.onClick({}); await r.flush();
  assert.equal(home.confirmTheme, true);
  tap(2); await r.flush(); assert.equal(home.current, 'demo');
  home.dialog.$.setupState.requestAction('cancel'); await r.flush();
  assert.equal(home.current, 'demo');
  r.advance(300); await r.flush();
  tap(2); await r.flush(); home.dialog.$.setupState.requestAction('confirm'); await r.flush();
  assert.equal(home.current, 'theme');
  for (const row of visible().filter(n => n.props.class === 'demo-row')) row.props.onTap(); await r.flush();
  assert(visible().some(n => n.props.class === 'ucs-progress ucs-progress--line'));
  const core = await r.importFile(path.resolve(__dirname, '../core/config.js'));
  assert.equal(core.getThemeMode(), 'dark'); assert.equal(core.getConfig().typographyOffset, 4);
  assert.equal(labelHeight(), '24px');
  tap(0); await r.flush(); assert.equal(visible().find(n => n.type === 'input').props.value, 'ucs-page-tabbar');
  assert.equal(find('panel').length, 3); demo.unmount();
  console.log('PASS page-tabbar and index demo');
})().catch(error => { console.error(error); process.exitCode = 1; });
