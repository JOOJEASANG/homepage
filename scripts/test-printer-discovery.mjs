import assert from 'node:assert/strict';
import {fields,discoveryCommand,parseDiscovery} from '../assets/js/pages/printer-discovery.js';
const ip='192.168.10.180',cmd=discoveryCommand(ip);
assert.ok(cmd.startsWith("$ip='192.168.10.180';"));
assert.ok(cmd.includes('GreenOfficeSnmpV3')&&cmd.includes('next?161:160')&&cmd.includes('u.Connect(IPAddress.Parse(ip),161)'));
assert.ok(!cmd.includes('.Set('));
assert.throws(()=>discoveryCommand("192.168.10.180'; whoami"));
assert.equal(new Set(fields.map(f=>f[0])).size,fields.length);
const r={version:2,ip,testedAt:'2026-12-17T04:43:39Z',rows:[{key:'lifeCount',oid:'1.3.6.1.2.1.43.10.2.1.4.1.1',value:'123'}],errors:[]};
assert.deepEqual(parseDiscovery(JSON.stringify(r),ip),r);
assert.throws(()=>parseDiscovery(JSON.stringify(r),'192.168.10.181'));
assert.throws(()=>parseDiscovery(JSON.stringify({...r,rows:[{key:'billing',oid:'1',value:'1'}]}),ip));
console.log('printer discovery contract passed');

// Layout contract: every fixed DOM reference exists and the four views are unique.
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../admin-printers.html',import.meta.url),'utf8');
const ui=readFileSync(new URL('../assets/js/pages/admin-printers.js',import.meta.url),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size);
for(const m of ui.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
for(const view of ['overview','registration','diagnostics','meter']){assert.ok(ids.includes('view-'+view));assert.ok(html.includes('data-view="'+view+'"'));}
assert.ok(html.includes('Revoria Press SC180')&&html.includes('Revoria Press E1136CPB-W'));
assert.ok(ui.includes("showView('diagnostics')")&&ui.includes("showView('meter')"));
console.log('printer workspace layout contract passed');

// Deleted equipment remains recoverable; active views and write paths exclude it.
assert.ok(ids.includes('device-trash')&&ids.includes('trash-list'));
assert.ok(ui.includes("devices=all.filter(x=>!x.archived)")&&ui.includes("trashed=all.filter(x=>x.archived)"));
assert.ok(ui.includes('archived:remove,archivedAt:remove?serverTimestamp():null'));
assert.ok(ui.includes('old.revision!==d.revision'));
assert.ok(ui.includes("if(old.archived)throw Error('삭제된 장비는 수정할 수 없습니다.')"));
assert.ok(ui.includes("if(d.archived)throw Error('삭제된 장비에는 검침할 수 없습니다.')"));
assert.ok(ui.includes("if(old.archived)throw Error('삭제된 장비에는 진단을 저장할 수 없습니다.')"));
console.log('printer trash and restore contract passed');
