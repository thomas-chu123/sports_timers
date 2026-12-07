import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogs,translate,safeLanguage} from '../src/js/i18n.mjs';
test('languages share every key and parameter and default safely to Traditional Chinese',()=>{
 const base=catalogs['zh-Hant'];
 for(const lang of ['en','ja']){
  const translations=catalogs[lang];
  assert.deepEqual(Object.keys(translations).sort(),Object.keys(base).sort());
  for(const [key,val] of Object.entries(base)){
   const params=value=>[...value.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
   assert.deepEqual(params(translations[key]),params(val),lang+':'+key);
  }
 }
 assert.equal(safeLanguage('unsupported'),'zh-Hant');
 assert.equal(safeLanguage('toString'),'zh-Hant');
 assert.equal(translate('ja','templateSaved',{name:'我的模板'}),'「我的模板」を保存しました。');
 assert.equal(translate('en','currentVersion',{version:'v1.3.0'}),'Current version v1.3.0');
});
