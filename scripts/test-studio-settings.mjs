import assert from 'node:assert/strict';
import {normalizeStudioSettings,publicStudioSettings,validTemplateURL,validatePresetRows} from '../assets/js/pages/print-studio/settings-model.js';
const id='01234567-1234-1234-1234-012345678901',path='public/print-studio/templates/'+id+'.png',url='https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/'+encodeURIComponent(path)+'?alt=media&token=test';
const t={id:'custom-'+id,path,url,name:'보고서',width:2480,height:3508,enabled:true};
assert.equal(validTemplateURL(url,path),true);
assert.equal(validTemplateURL('https://evil.example/'+path,path),false);
assert.equal(normalizeStudioSettings({cover:{bleed:99}}).cover.bleed,3);
assert.equal(normalizeStudioSettings({papers:[{name:'모조',caliper:.092}]}).papers[0].caliper,.092);
assert.equal(publicStudioSettings({templates:[{...t,enabled:false}]}).templates.length,0);
assert.equal(publicStudioSettings({templates:[t]}).templates[0].id,t.id);
// 없어진 기본 디자인의 숨김 설정은 남기지 않습니다.
assert.equal('hiddenBuiltins' in normalizeStudioSettings({hiddenBuiltins:['line']}),false);
// 숨긴 완성 디자인은 고객 설정에도 전달하고, 잘못된 값은 버립니다.
assert.deepEqual(publicStudioSettings({hiddenDesigns:['mint-panel','mint-panel','<b>',3,'solid']}).hiddenDesigns,['mint-panel','solid']);
assert.deepEqual(normalizeStudioSettings({hiddenDesigns:'mint-panel'}).hiddenDesigns,[]);
{const {DESIGNS}=await import('../assets/js/pages/print-studio/cover-designs.js'),keys=DESIGNS.map(d=>d.key);assert.deepEqual(normalizeStudioSettings({hiddenDesigns:keys}).hiddenDesigns,keys);}
assert.throws(()=>validatePresetRows([{name:'모조',caliper:''}],'paper'),/입력 범위/);
assert.equal(validatePresetRows([{name:'330 용지',width:330,height:480}],'sheet')[0].height,480);
console.log('studio settings validation, public projection, URL checks passed');
