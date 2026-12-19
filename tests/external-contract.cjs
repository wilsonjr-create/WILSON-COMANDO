// Tests render the actual React components without contacting the external sites.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const frontend = path.join(root, 'frontend');
const requireFrontend = createRequire(path.join(frontend, 'package.json'));
const ts = requireFrontend('typescript');
const React = requireFrontend('react');
const { renderToStaticMarkup } = requireFrontend('react-dom/server');
const cache = new Map();
function load(relative) {
  const filename = path.resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('exports', 'module', 'require', js)(mod.exports, mod, specifier => {
    if (specifier.endsWith('.css')) return {};
    if (!specifier.startsWith('.')) return requireFrontend(specifier);
    const file = path.resolve(path.dirname(filename), specifier);
    const target = [file, file + '.ts', file + '.tsx'].find(p => fs.existsSync(p) && fs.statSync(p).isFile());
    assert(target, 'Module not found: ' + specifier);
    return load(target);
  });
  return mod.exports;
}
const keys = ['NEXT_PUBLIC_WC_ADMIN_PORTAL_URL','NEXT_PUBLIC_WC_EDUCATION_PORTAL_URL'];
const initial = keys.map(k=>process.env[k]);
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS:',name);}
const anchors = html => [...html.matchAll(/<a\b[^>]*>/g)].map(m=>m[0]);
function scenario(admin,education){
  cache.clear();
  for(const [i,value] of [admin,education].entries()) {
    if(value===undefined) delete process.env[keys[i]]; else process.env[keys[i]]=value;
  }
  const config=load('frontend/src/lib/external.ts');
  const {default:ExternalAccess,ExternalShortcut}=load('frontend/src/components/ExternalAccess.tsx');
  return {...config, markup:renderToStaticMarkup(React.createElement(ExternalAccess)), shortcuts:config.EXTERNAL_ORDER.map(system=>renderToStaticMarkup(React.createElement(ExternalShortcut,{system})))};
}
try {
  const a=scenario(undefined,undefined);
  test('public default: two generic portals, no outgoing links',()=>{assert.deepEqual(a.EXTERNAL_ORDER,['admin','education']);assert.equal(anchors(a.markup).length,0);assert(a.shortcuts.every(x=>anchors(x).length===0));assert(a.markup.includes('Portal não configurado'));});
  test('invalid destinations rejected',()=>{for(const raw of ['http://example.org/','javascript:alert(1)','https://user:pass@example.org/','https://example.org/?a=b','https://example.org/#hash','https://example.org:444/',' https://example.org/','https://example.org/ x'])assert.equal(a.configuredDestination(raw).url,null);});
  const b=scenario('https://example.org/admin','https://example.net/education');
  test('HTTPS configured endpoints retain correct host',()=>{assert.equal(b.EXTERNAL_SYSTEMS.admin.url,'https://example.org/admin');assert.equal(b.EXTERNAL_SYSTEMS.admin.host,'example.org');assert.equal(b.EXTERNAL_SYSTEMS.education.host,'example.net');});
  test('configured cards and shortcuts use isolated native links',()=>{const links=[...anchors(b.markup),...b.shortcuts.flatMap(anchors)];assert.equal(links.length,4);for(const link of links){assert(link.includes('target="_blank"'));assert(link.includes('rel="noopener noreferrer"'));assert(/referrerpolicy="no-referrer"/i.test(link));assert(link.includes('aria-label='));}});
  test('no embedded authentication or data sync',()=>{assert(!/<(?:iframe|script|form|input)\b/i.test(b.markup+b.shortcuts.join('')));assert(b.markup.includes('não solicita nem armazena essas senhas'));assert(b.markup.includes('não sincroniza dados'));});
  const c=scenario(undefined,'https://example.net/education');
  test('partially configured case renders only one link',()=>{assert.equal(anchors(c.markup).length,1);assert.equal(anchors(c.shortcuts[0]).length,0);assert.equal(anchors(c.shortcuts[1]).length,1);});
  const dashboard=fs.readFileSync(path.join(frontend,'src/components/Dashboard.tsx'),'utf8');
  test('dashboard points to neutral portals and retains modules',()=>{for(const x of ['<ExternalShortcut system="admin"/>','<ExternalShortcut system="education"/>','<PautasModule','<EscalasModule','<PedagogicoModule'])assert(dashboard.includes(x));});
  console.log(passed+'/'+passed+' PASS (generic configured portal contract; no external access)');
}finally{
  keys.forEach((key,i)=>{if(initial[i]===undefined)delete process.env[key];else process.env[key]=initial[i];});
}
