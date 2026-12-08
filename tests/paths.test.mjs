import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
test('every manifest resource, app reference and sound is reachable in a Pages subpath',()=>{
 const sw=read('sw.js'), html=read('index.html'), manifest=JSON.parse(read('manifest.webmanifest'));
 const paths=sw.match(/const files=\[(.*?)\];/s)[1];
 const cached=new Set([...paths.matchAll(/'([^']+)'/g)].map(m=>m[1]));
 const required=['./src/js/i18n.mjs','./src/js/stats.mjs','./src/js/version.js',...manifest.icons.map(i=>i.src),...[...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map(m=>m[1]),...['one','two','three','four','five','go','rest','completed'].flatMap(name=>['./sounds/'+name+'.mp3','./sounds/female/'+name+'.mp3'])];
 for(const p of required)assert.ok(cached.has(p),p+' absent from pre-cache');
 for(const p of cached)assert.ok(existsSync(new URL(p,root)),p+' absent from repository');
 const publicUrl=new URL('https://example.org/sports_timers/');
 const appUrl=new URL('./src/js/app.mjs',publicUrl);
 assert.equal(new URL('../../sounds/go.mp3',appUrl).pathname,'/sports_timers/sounds/go.mp3');
 assert.equal(manifest.scope,'./');
 assert.equal(manifest.start_url,'./');
});
