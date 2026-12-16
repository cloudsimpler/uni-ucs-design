const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const files = [];
function collect(file) {
  if (fs.statSync(file).isDirectory()) {
    if (['tests', 'node_modules'].includes(path.basename(file))) return;
    for (const child of fs.readdirSync(file)) collect(path.join(file, child));
  } else if (/\.(?:js|cjs|uvue|vue)$/.test(file)) files.push(file);
}
for (const entry of ['main.js', 'pages', 'uni_modules/ucs-design-ui']) collect(path.join(root, entry));
let count = 0;
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:\b(?:import|export)\s+[^'";]*?\bfrom\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)) {
    const specifier = match[1];
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) continue;
    const target = specifier.startsWith('@/') ? path.resolve(root, specifier.slice(2)) : path.resolve(path.dirname(file), specifier);
    assert(fs.existsSync(target), `${path.relative(root, file)}: missing ${specifier}`);
    count++;
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'uni_modules/ucs-design-ui/package.json'), 'utf8'));
assert.equal(manifest.id, 'ucs-design-ui');
assert.deepEqual(manifest.uni_modules.dependencies, []);
const vendor = 'uni_modules/ucs-design-ui/plugin/arco-design-color/vendor';
assert(fs.statSync(path.join(root, vendor, 'color.js')).isFile());
const generator = path.join(root, 'scripts/vendor-color-esm.cjs');
if (fs.existsSync(generator)) {
  const script = fs.readFileSync(generator, 'utf8');
  assert(script.includes("path.join(root, '" + vendor + "')"));
}
console.log(`PASS ${count} local production imports, module id/dependencies and color vendor entry`);
