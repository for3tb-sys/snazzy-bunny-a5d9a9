import {test} from 'node:test';import assert from 'node:assert/strict';
import {apiOrigin,buildPayload,submitPlan} from '../smart-plan.mjs';
const sample=new File(['sample'],'test.dxf');
test('payload and target',()=>{const data=buildPayload(sample,'PARCEL',1,400,'synthetic');
assert.equal(data.get('file').name,'test.dxf');assert.equal(data.get('parcel_layer'),'PARCEL');
assert.equal(data.get('min_area_m2'),'400');assert.equal(apiOrigin({hostname:'example.com'}),'https://planning-ai-backend.onrender.com');});
test('bad inputs rejected',()=>{assert.throws(()=>buildPayload(new File(['x'],'a.pdf'),'PARCEL',1,400,'test'));
assert.throws(()=>buildPayload(sample,'PARCEL',0,400,'test'));assert.throws(()=>buildPayload(sample,'PARCEL',1,400,''));});
test('private upload with no credentials embedded',async()=>{const data=buildPayload(sample,'PARCEL',1,400,'test');
const response=await submitPlan('http://127.0.0.1:8000','test-only',data,async(url,opts)=>{
assert.equal(url,'http://127.0.0.1:8000/smart-plan/import-cad');assert.equal(opts.headers.Authorization,'Bearer test-only');
assert.equal(opts.redirect,'error');assert.equal(opts.body,data);return new Response(JSON.stringify({selected_layer:'PARCEL',skipped_polylines:0,analysis:{min_area_m2:400,rule_reference:'test',results:[{feature_index:0,status:'needs_review',area_m2:null}],counts:{pass:0,fail:0,needs_review:1}}}),{status:200});});
assert.ok(response.analysis);await assert.rejects(()=>submitPlan('https://example.com','secret',data));});

test('rejects malformed analysis rather than displaying misleading counts',async()=>{
  const body=buildPayload(sample,'PARCEL',1,400,'test');
  const good={selected_layer:'PARCEL',skipped_polylines:0,analysis:{min_area_m2:400,rule_reference:'test',counts:{pass:1,fail:0,needs_review:0},results:[{feature_index:0,status:'pass',area_m2:400,deficit_m2:0}]}};
  const send=payload=>submitPlan('http://127.0.0.1:8000','test-only',body,async()=>new Response(JSON.stringify(payload),{status:200}));
  assert.deepEqual(await send(good),good);
  const malformed=[
    {...good,skipped_polylines:-1},
    {...good,analysis:{...good.analysis,counts:{pass:2,fail:0,needs_review:0}}},
    {...good,analysis:{...good.analysis,results:[{feature_index:0,status:'unknown',area_m2:400}]}},
    {...good,analysis:{...good.analysis,results:[{feature_index:0,status:'pass',area_m2:'400',deficit_m2:0}]}},
    {...good,analysis:{...good.analysis,results:[{feature_index:1,status:'pass',area_m2:400,deficit_m2:0}]}}
  ];
  for(const payload of malformed) await assert.rejects(()=>send(payload),/استجابة غير متوقعة/);
});

function screen(overrides={}, analysis={}, layer='PARCEL') {
  const body=buildPayload(sample,'PARCEL',1,400,'test');
  const row={feature_index:0,status:'pass',area_m2:400,deficit_m2:0,...overrides};
  const counts={pass:0,fail:0,needs_review:0,[row.status]:1};
  const payload={selected_layer:layer,skipped_polylines:0,
    analysis:{min_area_m2:400,rule_reference:'test',counts,results:[row],...analysis}};
  return submitPlan('http://127.0.0.1:8000','test-only',body,async()=>Response.json(payload));
}
test('rejects unrelated layer, reference or threshold',async()=>{
  await assert.rejects(screen({}, {}, 'ROAD'),/استجابة غير متوقعة/);
  await assert.rejects(screen({}, {rule_reference:'other'}),/استجابة غير متوقعة/);
  await assert.rejects(screen({}, {min_area_m2:350}),/استجابة غير متوقعة/);
});
test('checks area status before rounding for display',async()=>{
  await screen();
  await screen({status:'fail',area_m2:399.999,deficit_m2:0.001});
  await assert.rejects(screen({area_m2:399.999}),/استجابة غير متوقعة/);
  await assert.rejects(screen({status:'fail'}),/استجابة غير متوقعة/);
});
test('rejects inconsistent deficits including review-only rows',async()=>{
  await assert.rejects(screen({status:'fail',area_m2:360,deficit_m2:39}),/استجابة غير متوقعة/);
  await assert.rejects(screen({deficit_m2:1}),/استجابة غير متوقعة/);
  await assert.rejects(screen({area_m2:null,status:'needs_review',deficit_m2:0}),/استجابة غير متوقعة/);
});


test('empty files rejected before upload',()=>{
  assert.throws(()=>buildPayload(new File([], 'empty.dwg'),'PARCEL',1,400,'test'),/فارغ/);
});
test('tiny shortfalls stay visible',async()=>{
  const {formatArea}=await import('../smart-plan.mjs');
  assert.equal(formatArea(0.001),'< 0.01');
  assert.equal(formatArea(0),'0.00');
  assert.equal(formatArea(null),'—');
  assert.equal(formatArea(399.999,400),'399.999');
});
test('review rows show a safe explanation',async()=>{
  const {reviewLabel}=await import('../smart-plan.mjs');
  assert.match(reviewLabel('Duplicate parcel boundary'),/مكرر/);
  assert.match(reviewLabel('Repeated parcel vertex'),/رأس/);
  assert.equal(reviewLabel('unknown'),'يحتاج مراجعة');
});
test('partial coverage is explicit',async()=>{
  const {completionText}=await import('../smart-plan.mjs');
  assert.match(completionText(1,0),/جزئي/);
  assert.match(completionText(0,1),/مراجعة/);
  assert.match(completionText(0,0),/اكتمل/);
});

function rejectCad(detail) {
  const body=buildPayload(sample,'PARCEL',1,400,'test');
  return submitPlan('http://127.0.0.1:8000','test-only',body,
    async()=>Response.json({detail},{status:422}));
}
test('offers candidate layers without echoing arbitrary errors',async()=>{
  await assert.rejects(rejectCad({code:'no_supported_boundaries',layers:['BOUNDARY']}),/BOUNDARY/);
  await assert.rejects(rejectCad({code:'no_supported_boundaries',layers:['bad\u202ename']}),e=>!e.message.includes('bad'));
  await assert.rejects(rejectCad('internal stack'),e=>!e.message.includes('stack'));
});
test('warns on conflicting unit hints',async()=>{
  await assert.rejects(rejectCad({code:'unit_conflict',meters_per_unit:0.001}),/0\.001/);
});
test('explains non-plan layer rejection',async()=>{
  await assert.rejects(rejectCad({code:'non_plan_layer'}),/الجدول/);
});
test('site boundary gets a distinct measurement label',async()=>{
  const {reviewLabel}=await import('../smart-plan.mjs');
  assert.match(reviewLabel('Site boundary only'),/حدود الموقع/);
  const row={status:'needs_review',area_m2:null,deficit_m2:null,reason:'Site boundary only',measured_area_m2:1200};
  assert.equal((await screen(row)).analysis.results[0].measured_area_m2,1200);
});
test('rejects misleading measurement fields',async()=>{
  await assert.rejects(screen({measured_area_m2:1200}),/استجابة غير متوقعة/);
  await assert.rejects(screen({status:'needs_review',area_m2:null,deficit_m2:null,reason:'Site boundary only',measured_area_m2:-1}),/استجابة غير متوقعة/);
});

function spatial() {
  const rows=['contains','inside'].map((kind,i)=>({feature_index:i,status:'needs_review',reason:'Parcel boundary conflict',area_m2:null,issues:[kind],conflicts:[{kind,feature_index:1-i}]}));
  return {results:rows,counts:{pass:0,fail:0,needs_review:2},relationships:{complete:true,evaluated_features:[0,1],shared_edges:[],point_contacts:[]}};
}
test('validates reciprocal relationships',async()=>{
  const a=spatial();
  await screen({},a);
  a.results[0].conflicts[0].kind='inside';
  a.results[0].issues=['inside'];
  await assert.rejects(screen({},a),/استجابة غير متوقعة/);
});
test('blocks decisions after incomplete screening',async()=>{
  const relationships={complete:false,evaluated_features:[0],shared_edges:[],point_contacts:[]};
  await assert.rejects(screen({},{relationships}),/استجابة غير متوقعة/);
});
test('requires evaluated indexes for classified rows',async()=>{
  const relationships={complete:true,evaluated_features:[],shared_edges:[],point_contacts:[]};
  await assert.rejects(screen({},{relationships}),/استجابة غير متوقعة/);
});
test('rejects invalid edge lengths and duplicate contacts',async()=>{
  const a=spatial();
  a.relationships.shared_edges=[[0,1,-5]];
  await assert.rejects(screen({},a),/استجابة غير متوقعة/);
  a.relationships.shared_edges=[];
  a.relationships.point_contacts=[[0,1],[1,0]];
  await assert.rejects(screen({},a),/استجابة غير متوقعة/);
});
test('explains conflict direction with one-based peer numbers',async()=>{
  const {describeReview}=await import('../smart-plan.mjs');
  const a=spatial();
  assert.match(describeReview(a.results[0]),/تحتوي.*2/);
  assert.match(describeReview(a.results[1]),/داخل.*1/);
  assert.match(describeReview({reason:'Spatial check incomplete'}),/لم يكتمل/);
});
test('summarizes contacts without claiming road frontage',async()=>{
  const {contactSummary}=await import('../smart-plan.mjs');
  assert.match(contactSummary({complete:true,shared_edges:[[0,1,10],[1,2,2.5]],point_contacts:[[0,2]]}),/12.50.*1/);
  assert.equal(contactSummary(undefined),'');
});

const lineAudit=()=>({line_count:4,excluded:{ARC:2,open:1},lines:{
  status:'needs_review',areas_m2:[400],nested_faces:0,ambiguous_faces:0,
  invalid_edges:0,duplicate_edges:0,dangling_edges:0,cut_edges:0,invalid_rings:0}});
test('separates inferred geometry from parcel judgments',async()=>{
  await assert.rejects(rejectCad({code:'no_supported_boundaries',layers:[],geometry_review:lineAudit()}),/400.00.*لم تدخل/);
});
test('localizes exclusions without showing unknown codes',async()=>{
  const {geometrySummary}=await import('../smart-plan.mjs');
  const a=lineAudit();a.excluded.untrusted=4;
  const label=geometrySummary(a);
  assert.match(label,/أقواس 2.*غير مغلقة 1/);
  assert.doesNotMatch(label,/untrusted/);
});
test('rejects malformed diagnostic counts and inferred areas',async()=>{
  const {geometrySummary}=await import('../smart-plan.mjs');
  const a=lineAudit();a.lines.areas_m2=[-1];
  assert.throws(()=>geometrySummary(a),/إحصاءات/);
  assert.throws(()=>geometrySummary({line_count:-2,excluded:{}}),/إحصاءات/);
});
test('reports review budget limits separately',async()=>{
  const {geometrySummary}=await import('../smart-plan.mjs');
  assert.match(geometrySummary({line_count:20001,excluded:{},line_error:'line_limit'}),/حد المعالجة/);
});
test('explains frozen layers',async()=>{
  await assert.rejects(rejectCad({code:'hidden_layer'}),/مجمّدة/);
});
test('conversion timeout suggests DXF',async()=>{
  const body=buildPayload(sample,'PARCEL',1,400,'test');
  await assert.rejects(submitPlan('http://127.0.0.1:8000','test-only',body,
    async()=>new Response('',{status:504})),/DXF/);
});
test('shows ambiguity and dangles instead of counting empty faces',async()=>{
  const {geometrySummary}=await import('../smart-plan.mjs');
  const a=lineAudit();Object.assign(a.lines,{areas_m2:[],ambiguous_faces:1,dangling_edges:2});
  assert.match(geometrySummary(a),/ملتبسة 1.*معلّقة 2.*لم تُستخلص/);
});

function fixture(){
  const ids=['cad-form','file','access','run','confirmed','layer','unit','min','reference','results','summary','scope','rows','status','cancel','clear','layer-panel','layer-choices','layer-query','layer-total','verdict','row-number','row-total','all-rows'];
  const node=()=>({listeners:{},dataset:{},value:'',textContent:'',children:[],hidden:false,disabled:false,
    addEventListener(k,f){this.listeners[k]=f;},replaceChildren(){this.children=[];},append(v){this.children.push(v);},
    setAttribute(k,v){this[k]=v;},focus(){this.focused=true;},reset(){this.wasReset=true;}});
  const nodes=Object.fromEntries(ids.map(id=>[id,node()]));
  const form=nodes['cad-form'];
  nodes.file.files=[sample];nodes.access.value='private';nodes.confirmed.checked=true;
  nodes.layer.value='PARCEL';nodes.min.value='400';nodes.unit.value='1';nodes.reference.value='test';
  let deliver,signal,calls=0;
  const send=(_origin,_token,_body,_fetch,abort)=>{calls++;signal=abort;return new Promise(resolve=>{deliver=resolve;});};
  const doc={getElementById:id=>nodes[id],createElement:node};
  return {doc,send,nodes,form,calls:()=>calls,signal:()=>signal,
    submit:()=>form.listeners.submit({preventDefault(){}}),
    edit:id=>form.listeners.input({target:nodes[id]}),
    done:()=>deliver({selected_layer:'PARCEL',skipped_polylines:0,analysis:{min_area_m2:400,counts:{pass:1,fail:0,needs_review:0},results:[{feature_index:0,status:'pass',area_m2:400,deficit_m2:0}]}})};
}
async function setupForm(){
  const f=fixture();
  const {bindReview}=await import('../smart-plan.mjs');
  bindReview(f.doc,{hostname:'localhost'},f.send);
  return f;
}
test('edit revokes confirmation',async()=>{
  const f=await setupForm();f.edit('min');assert.equal(f.nodes.confirmed.checked,false);
});
test('edits remove previous measurements',async()=>{
  const f=await setupForm();const p=f.submit();f.done();await p;assert.equal(f.nodes.rows.children.length,1);
  f.edit('file');assert.equal(f.nodes.results.hidden,true);assert.equal(f.nodes.rows.children.length,0);
});
test('late responses cannot revive stale judgments',async()=>{
  const f=await setupForm();const p=f.submit();f.edit('layer');f.done();await p;assert.equal(f.nodes.results.hidden,true);
});
test('cancel aborts the pending signal',async()=>{
  const f=await setupForm();const p=f.submit();f.nodes.cancel.listeners.click();assert.ok(f.signal().aborted);
  f.done();await p;assert.equal(f.nodes.run.disabled,false);
});
test('duplicate submit starts only one upload',async()=>{
  const f=await setupForm();const p=f.submit();f.submit();assert.equal(f.calls(),1);f.done();await p;
});
test('token cleared before awaiting analysis',async()=>{
  const f=await setupForm();const p=f.submit();assert.equal(f.nodes.access.value,'');f.done();await p;
});
test('reset discards private results and cancels pending upload',async()=>{
  const f=await setupForm();const p=f.submit();f.nodes.clear.listeners.click();f.done();await p;
  assert.ok(f.form.wasReset);assert.equal(f.nodes.scope.textContent,'');assert.equal(f.nodes.results.hidden,true);
});
test('report shows exact reference scale limit and filename',async()=>{
  const f=await setupForm();const p=f.submit();f.done();await p;
  for(const value of ['test.dxf','400','test','1 متر']) assert.ok(f.nodes.scope.textContent.includes(value));
});
test('explicit confirmation checked inside submission',async()=>{
  const f=await setupForm();f.nodes.confirmed.checked=false;f.submit();assert.equal(f.calls(),0);
});
test('direction overrides blocked in layer and reference',()=>{
  assert.throws(()=>buildPayload(sample,'Par\u202ecel',1,400,'test'));
  assert.throws(()=>buildPayload(sample,'Parcel',1,400,'t\u2066est'));
});
test('numeric values match form bounds and decimal wire format',()=>{
  for(const input of ['0x10','1e-20',true])assert.throws(()=>buildPayload(sample,'Parcel',input,400,'test'));
  assert.equal(buildPayload(sample,'Parcel','1e-3','4e2','test').get('min_area_m2'),'400');
});
test('invalid JSON reported safely',async()=>{
  await assert.rejects(submitPlan('http://127.0.0.1:8000','test-only',buildPayload(sample,'PARCEL',1,400,'test'),
    async()=>new Response('private error body')),/استجابة غير متوقعة/);
});
test('rate limiting gives manual retry guidance',async()=>{
  await assert.rejects(submitPlan('http://127.0.0.1:8000','test-only',buildPayload(sample,'PARCEL',1,400,'test'),
    async()=>new Response('',{status:429})),/انتظر/);
});

async function layerForm(layers) {
  const f=fixture();
  const {bindReview}=await import('../smart-plan.mjs');
  let requests=0;
  bindReview(f.doc,{hostname:'localhost'},()=>{
    requests++;
    return rejectCad({code:'no_supported_boundaries',layers});
  });
  await f.submit();
  return {...f,requests:()=>requests,buttons:f.nodes['layer-choices'].children};
}
test('offers distinct alternate names exactly as drawn, excluding controls and the current layer',async()=>{
  const f=await layerForm(['PARCEL','Plots','Plots','plots',' bad','a\u202eb',null,'حدود القطع']);
  assert.deepEqual(f.buttons.map(b=>b.textContent),['Plots','plots','حدود القطع']);
  assert.equal(f.nodes['layer-panel'].hidden,false);
});
test('layer selection never resubmits or reuses confirmation',async()=>{
  const f=await layerForm(['Plots']);
  assert.equal(f.buttons[0].type,'button');
  f.buttons[0].listeners.click();
  assert.equal(f.nodes.layer.value,'Plots');
  assert.equal(f.nodes.layer.focused,true);
  assert.equal(f.nodes.confirmed.checked,false);
  assert.equal(f.nodes.access.value,'');
  assert.equal(f.nodes['layer-panel'].hidden,true);
  assert.equal(f.requests(),1);
});
test('site warning is separate from exact field value',async()=>{
  const f=await layerForm(['حدود__الموقع']);
  assert.match(f.buttons[0].textContent,/قياس الموقع فقط/);
  f.buttons[0].listeners.click();
  assert.equal(f.nodes.layer.value,'حدود__الموقع');
  assert.match(f.nodes.status.textContent,/للقياس فقط/);
});
test('file change and reset remove previous layer names',async()=>{
  for(const action of ['edit','reset']){
    const f=await layerForm(['old']);
    if(action==='edit') f.edit('file'); else f.nodes.clear.listeners.click();
    assert.equal(f.nodes['layer-panel'].hidden,true);
    assert.equal(f.nodes['layer-choices'].children.length,0);
    assert.doesNotMatch(f.nodes.status.textContent,/old/);
  }
});
test('no empty chooser and at most 30 options',async()=>{
  assert.equal((await layerForm(['PARCEL',''])).nodes['layer-panel'].hidden,true);
  assert.equal((await layerForm(Array.from({length:35},(_,i)=>String(i)))).buttons.length,30);
});

async function resultsForm(size=12) {
  const f=fixture();
  const {bindReview}=await import('../smart-plan.mjs');
  const results=Array.from({length:size},(_,feature_index)=>({feature_index,status:'pass',area_m2:500,deficit_m2:0}));
  results[1]={feature_index:1,status:'fail',area_m2:300,deficit_m2:100};
  const peers=Array.from({length:9},(_,i)=>({feature_index:i+2,kind:i===8?'contains':'overlap'}));
  results[0]={feature_index:0,status:'needs_review',area_m2:null,issues:['overlap','contains'],conflicts:peers};
  for(const peer of peers){
    const kind=peer.kind==='contains'?'inside':'overlap';
    results[peer.feature_index]={feature_index:peer.feature_index,status:'needs_review',area_m2:null,
      issues:[kind],conflicts:[{feature_index:0,kind}]};
  }
  bindReview(f.doc,{hostname:'localhost'},async()=>({selected_layer:'PARCEL',skipped_polylines:0,
    analysis:{min_area_m2:400,counts:{pass:size-11,fail:1,needs_review:10},results}}));
  await f.submit();
  const n=f.nodes;
  return {f,n,visible:()=>n.rows.children.filter(r=>!r.hidden).map(r=>Number(r.dataset.number)),
    select:v=>{n.verdict.value=v;n.verdict.listeners.change();},
    search:v=>{n['row-number'].value=v;n['row-number'].listeners.input();}};
}
test('layer search matches names only and does not resend',async()=>{
  const f=await layerForm(['PLOTS','SiteBoundary','حدود القطع']);
  const q=f.nodes['layer-query'];
  for(const [term,expected] of [['plots',1],['حدود',1],['قياس',0],['',3]]){
    q.value=term;q.listeners.input();
    assert.equal(f.buttons.filter(b=>!b.hidden).length,expected);
  }
  assert.equal(f.requests(),1);
});
test('filtering spatial issues preserves direction and totals',async()=>{
  const {n,visible,select}=await resultsForm();
  const summary=n.summary.textContent;
  select('contains');assert.deepEqual(visible(),[1]);
  select('inside');assert.deepEqual(visible(),[11]);
  select('overlap');assert.equal(visible().length,9);
  select('fail');assert.deepEqual(visible(),[2]);
  select('needs_review');assert.equal(visible().length,10);
  assert.equal(n.summary.textContent,summary);
});
test('full conflict list includes ninth counterpart',async()=>{
  const {n}=await resultsForm();
  const more=n.rows.children[0].children[2].children[0];
  assert.match(more.children[1].textContent,/تحتوي على القطعة 11/);
});
test('2000 rows support Arabic and Western digits with exact matching',async()=>{
  const {n,visible,select,search}=await resultsForm(2000);
  for(const term of ['٢٠٠٠','2000','۲۰۰۰']){search(term);assert.deepEqual(visible(),[2000]);}
  for(const term of ['2e3','0','-2','2.0','2001']){search(term);assert.deepEqual(visible(),[]);}
  search('٢');select('pass');assert.deepEqual(visible(),[]);
  assert.match(n['row-total'].textContent,/لا توجد/);
  n['all-rows'].listeners.click();assert.equal(visible().length,2000);
});
test('changing file clears prior filter and counts',async()=>{
  const {f,n,select,search}=await resultsForm();
  select('fail');search('٢');f.edit('file');
  for(const key of ['verdict','row-number']) assert.equal(n[key].value,'');
  assert.equal(n['row-total'].textContent,'');
  assert.equal(n.rows.children.length,0);
});

import {audit,profiles,validateReview,workbook} from '../smart-plan.mjs';
function reportCase(){
  const code='RYD-1010',data=buildPayload(sample,'PARCEL',1,400,code);
  for(const [key,value] of Object.entries({review_v2:'true',scope_confirmed:'true',parcel_confirmed:'true',profile:code}))data.set(key,value);
  const result={selected_layer:'PARCEL',skipped_polylines:0,reader:'dxf',geometry_review:{excluded:{},line_count:0},
    review:{version:2,rule:{...profiles[code],id:code,section:'3.2.8',route:'MP',year:2026,edition:'1.0'},kind:'parcel',
      parcel_confirmed:true,unit_hint:1,gaps:{count:0,area_m2:0},rings:[[[0,0],[20,0],[20,20],[0,20],[0,0]]]},
    analysis:{min_area_m2:400,rule_reference:code,counts:{pass:1,fail:0,needs_review:0},
      relationships:{complete:true,evaluated_features:[0],shared_edges:[],point_contacts:[]},
      results:[{feature_index:0,status:'pass',area_m2:400,deficit_m2:0}]}};
  return {result,data};
}
test('scoped rules exclude per-unit and unresolved profiles',()=>{
  assert.equal(Object.values(profiles).filter(p=>!p.review).length,10);
  assert.ok(profiles['RYD-0980'].review&&profiles['RYD-0985'].review);
  assert.equal(profiles['RYD-1016'],undefined);
});
test('strict review validates returned source, scale, unit evidence and independent geometry',async()=>{
  const {result,data}=reportCase();
  const send=r=>submitPlan('http://127.0.0.1:8000','test',data,async()=>Response.json(r));
  assert.deepEqual(await send(result),result);
  for(const mutate of [r=>delete r.analysis.relationships,r=>delete r.review,
    r=>r.review.rule.page++,r=>r.review.rule.source='fake',r=>r.review.rule.minimum++,
    r=>r.review.unit_hint=0.001,r=>r.review.unit_hint=null,r=>r.review.kind='road',
    r=>r.review.rings[0][2][1]=25,r=>r.review.rings[0].pop(),r=>r.review.gaps.count=-1]){
    const r=structuredClone(result);mutate(r);await assert.rejects(send(r));
  }
});
test('ten audit checks flag voids, omissions and conflicts separately',()=>{
  const {result}=reportCase();
  assert.equal(audit(result).length,10);
  assert.ok(audit(result).every(c=>c.ok));
  result.review.gaps={count:1,area_m2:5};result.geometry_review.excluded.open=1;
  result.analysis.relationships.complete=false;
  assert.equal(audit(result).filter(c=>!c.ok).length,3);
});
test('workbook stores untrusted text as strings and includes all report sheets',async()=>{
  const {result}=reportCase();
  const blob=workbook(result,[['file','=A1&<text>']],audit(result));
  const xml=await blob.text();
  assert.match(xml,/=A1&amp;&lt;text&gt;/);assert.doesNotMatch(xml,/<f>/);
  assert.match(xml,/sheet3.xml/);
});

import {readCatalog,searchRules,bindReview} from '../smart-plan.mjs';
test('unknown catalogs do not provide evidence or thresholds',async()=>{
  await assert.rejects(readCatalog(new File(['{}'],'Riyadh_Rules.json')));
  const rows=[{rule_id:'RYD-1010',route:'MP',binding:true,description:'مساحة الأرض'},
    {rule_id:'RYD-0001',route:'ALL',binding:false,description:'نطاق المشروع'}];
  assert.equal(searchRules(rows,'مساحة الارض','MP',true).length,1);
  assert.equal(searchRules(rows,'١٠١٠','FP',true).length,0);
  assert.equal(searchRules(rows,'','FP',false).length,1);
});
test('profile selection requires scope and parcel confirmation then renders and clears report',async()=>{
  const {result}=reportCase(),f=fixture(),n=f.nodes;
  for(const id of 'run-agents stop-agents agent-list agent-status site-layer road-layer profile scope-label in-scope parcels basis plot evidence citation confidence checks drawing advice zoom-in zoom-out zoom-reset pdf excel'.split(' ')) n[id]=f.doc.createElement();
  f.doc.createElementNS=f.doc.createElement;
  let calls=0;
  bindReview(f.doc,{hostname:'localhost'},async(_,token,data)=>{
    calls++;assert.equal(data.get('profile'),'RYD-1010');assert.equal(data.get('review_v2'),'true');
    return result;
  });
  n.profile.value='RYD-1010';n.profile.listeners.change();
  assert.equal(n.min.value,'400');assert.equal(n.reference.readOnly,true);
  n.confirmed.checked=true;
  await f.submit();assert.equal(calls,0);
  n['in-scope'].checked=true;n.parcels.checked=true;
  await f.submit();assert.equal(calls,1);
  assert.equal(n.evidence.hidden,false);assert.equal(n.checks.children.length,10);
  assert.equal(n.plot.children.length,1);assert.match(n.citation.textContent,/S093-02/);
  f.edit('file');assert.equal(n.plot.children.length,0);assert.equal(n.excel.onclick,null);
  assert.equal(n.parcels.checked,false);
});

import {runReviewers} from '../smart-plan.mjs';
test('reference conflict cannot be presented as passing and invalid paths fail closed',async()=>{
  const {result,data}=reportCase();
  const send=()=>submitPlan('http://127.0.0.1:8000','test',data,async()=>Response.json(result));
  data.set('road_layer','roads');
  await assert.rejects(send());
  result.review.context={status:'checked',rows:[{outside:null,road_contact:20,road_overlap:0}]};
  await send();
  result.review.context.rows[0].road_contact=0;
  await assert.rejects(send());
  result.review.context.rows[0].road_contact=10;
  result.review.auxiliary={partial:false,paths:[[[0,1],[0,2]]]};
  await send();result.review.auxiliary.paths[0][1][0]='4';await assert.rejects(send());
});
test('isolated local sessions, private inputs omitted and invalid votes not counted',async()=>{
  const {result}=reportCase();result.selected_layer='DO_NOT_SHARE';
  let created=0,destroyed=0;const votes=[],prompts=[];
  const model={availability:async()=>'available',create:async()=>{
    created++;return {destroy(){destroyed++;},prompt:async text=>{prompts.push(text);return created===3?'untrusted':'CLEAR';}};
  }};
  await runReviewers(model,result,new AbortController().signal,(i,vote)=>votes.push(vote));
  assert.equal(created,10);assert.equal(destroyed,10);assert.equal(votes[2],'UNAVAILABLE');
  assert.ok(!prompts.join('').includes('DO_NOT_SHARE'));
  assert.equal(result.analysis.results[0].status,'pass');
});
test('no automatic model download or stale votes after cancellation',async()=>{
  const {result}=reportCase(),ctrl=new AbortController();
  await assert.rejects(runReviewers({availability:async()=>'downloadable'},result,ctrl.signal,()=>{}));
  let votes=0;
  await runReviewers({availability:async()=>'available',create:async()=>({prompt:async()=>{ctrl.abort();return 'CLEAR';}})},
    result,ctrl.signal,()=>votes++);
  assert.equal(votes,0);
});
import {reviewState} from '../smart-plan.mjs';
test('missing data, conflict, failed review and measured outcomes remain distinct',()=>{
  const review=reason=>reviewState({status:'needs_review',reason});
  assert.deepEqual(['Unknown drawing unit','Parcel boundary conflict','Spatial check incomplete'].map(review),
    ['missing','verify','incomplete']);
  for(const status of ['pass','fail'])assert.equal(reviewState({status}),status);
});

import {checkMatrix,parcelRules,ruleSummary} from '../smart-plan.mjs';
function matrixCase(){
  const {result,data}=reportCase(),v=result.review;
  data.set('rule_matrix','2');
  const rules=Object.fromEntries(Object.entries(parcelRules).filter(([,r])=>['common',v.rule.id].includes(r.profile)));
  const row=Object.entries(rules).map(([id,r])=>{
    if(r.key.startsWith('inner_')||r.key==='rear_sides')return {id,state:'excluded',value:null,reason:r.key==='rear_sides'?'regular':'sides'};
    if(r.key==='rectangle')return {id,state:'pass',value:true};
    if(r.key==='plot_area')return {id,state:'pass',value:400};
    if(r.key.startsWith('angle_'))return {id,state:'excluded',value:null,reason:'regular'};
    return {id,state:'missing',value:null};
  });
  v.checks={rules,profile:v.rule.id,version:2,roads_complete:false,rows:[row],
    summary:{counts:{pass:2,fail:0,verify:0,incomplete:0,excluded:5,missing:8},applicable:10,decided:2,coverage:20,compliance:100}};
  return {result,data};
}
test('rule matrix separates completeness from compliance, and excludes regular angle checks',async()=>{
  const {result,data}=matrixCase();
  await submitPlan('http://127.0.0.1:8000','test',data,async()=>Response.json(result));
  const text=ruleSummary(result.review.checks);
  assert.match(text,/100%/);assert.match(text,/20%/);
});
test('rejects rewritten thresholds, fabricated measurements, incomplete rows and inflated coverage',()=>{
  for(const mutate of [m=>m.rows[0].pop(),m=>m.rows[0].push(m.rows[0][0]),
    m=>m.summary.coverage=100,m=>m.summary.compliance=99,m=>m.summary.counts.missing--,
    m=>m.rules['RYD-1010'].target=100,m=>m.rules['RYD-1010'].page=22,
    m=>m.rows[0].find(x=>x.id==='RYD-1010').value=401,m=>m.rows[0].find(x=>x.id==='RYD-0948').value=false]){
    const {result,data}=structuredMatrix();
    mutate(result.review.checks);
    assert.throws(()=>checkMatrix(result,data,()=>{throw Error('matrix');}));
  }
  function structuredMatrix(){
    const {result,data}=matrixCase();
    return {result:structuredClone(result),data};
  }
});
test('rule export has an independent occurrence ledger',async()=>{
  const {result}=matrixCase();
  const xml=await workbook(result,[],[]).text();
  assert.match(xml,/sheet4.xml/);assert.match(xml,/S093-02/);
  assert.match(xml,/تطبيق الاشتراطات/);
});

import {numericDecision,numericEligible} from '../smart-plan.mjs';
test('scoped catalog numeric comparisons guard units, routes, exceptions and alternative widths',()=>{
  const rule={rule_id:'RYD-0291',unit:'م',operator:'=',value:[18,20,25],route:'FP',binding:true,
    logic:{mode:'TEST',rule_id:'RYD-0291',route:'FP'}};
  assert.equal(numericDecision(rule,'١٨','FP',true),'pass');
  assert.equal(numericDecision(rule,'19','FP',true),'fail');
  assert.equal(numericDecision(rule,'18','MP',true),'verify');
  assert.equal(numericDecision(rule,'18','FP',false),'verify');
  assert.equal(numericDecision(rule,'','FP',true),'missing');
  for(const patch of [{notes:'review'},{exceptions:'exception'},{case_ids:['CF-25']},{formula:'a/b'}]){
    assert.equal(numericEligible({...rule,...patch}),false);
  }
  assert.equal(numericDecision({...rule,operator:'>=',value:1.6},'١٫٦','FP',true),'pass');
  assert.equal(numericDecision({...rule,operator:'>=',value:1,unit:'عدد'},'1.5','FP',true),'verify');
});
test('source polygon blocks substituted regularity and spurious angular exclusions',()=>{
  const {result,data}=matrixCase();
  result.review.rings[0]=[[0,0],[20,0],[21,20],[1,20],[0,0]];
  assert.throws(()=>checkMatrix(result,data,()=>{throw Error('shape');}));
});

test('DXF declaration references stay with the corresponding exported evidence',async()=>{
  const {result,data}=matrixCase(),m=result.review.checks;
  Object.assign(m.rows[0].find(x=>x.id==='RYD-1012'),{state:'verify',reason:'ambiguous',handles:['A2','B4']});
  m.summary.counts.missing--;m.summary.counts.verify++;
  checkMatrix(result,data,()=>{throw Error('invalid');});
  const xml=await workbook(result,[],[]).text();
  assert.match(xml,/#A2، #B4/);
});
test('rejects malformed CAD references and references on geometry',()=>{
  for(const [code,h] of [['RYD-1012',['=1']],['RYD-1012',[23]],['RYD-1012',[]],
    ['RYD-1012',['1','2','3','4','5']],['RYD-1010',['AB']]]){
    const {result,data}=matrixCase();
    result.review.checks.rows[0].find(x=>x.id===code).handles=h;
    assert.throws(()=>checkMatrix(result,data,()=>{throw Error('invalid');}));
  }
});

test('v2 rejects a downgrade or an inner rectangle finding on a square',()=>{
  const {result,data}=matrixCase(),m=result.review.checks;
  const validate=()=>checkMatrix(result,data,()=>{throw Error('matrix');});
  m.version=1;assert.throws(validate);m.version=2;
  Object.assign(m.rows[0].find(x=>x.id==='RYD-0942'),{state:'pass',value:true,reason:null,handles:['AA']});
  Object.assign(m.summary,{applicable:11,decided:3,coverage:27.27});
  Object.assign(m.summary.counts,{pass:3,excluded:4});
  assert.throws(validate);
});

test('v1 keeps the prior rule set and totals',()=>{
  const {result,data}=matrixCase(),m=result.review.checks;
  data.set('rule_matrix','1');m.version=1;
  for(const id of ['RYD-0941','RYD-0942','RYD-0943'])delete m.rules[id];
  m.rows[0]=m.rows[0].filter(x=>m.rules[x.id]);
  m.summary.counts.excluded=2;
  checkMatrix(result,data,()=>{throw Error('v1');});
});

import {safeBlankSheet,readParcelSheet} from '../smart-plan.mjs';
const sheetHeader='feature_index,parcel_key,boundary_handle,area_m2,units,partition\r\n';
const sheetRow='0,P-'+'a'.repeat(64)+',H-A2,m2:123.000000,,\r\n';
test('download only empty server templates with safe identifiers',()=>{
  assert.ok(safeBlankSheet(sheetHeader+sheetRow));
  assert.ok(safeBlankSheet(sheetHeader+sheetRow.replace('H-A2','')));
  for(const x of [sheetHeader,sheetHeader+sheetRow.replace('H-A2','=1'),sheetHeader+sheetRow.replace(',,',',3,'),undefined])
    assert.equal(safeBlankSheet(x),false);
});
test('only import bounded UTF-8 parcel CSV files',async()=>{
  const content=sheetHeader+sheetRow;
  assert.equal(await readParcelSheet(new File(['\ufeff',content],'lots.csv')),content);
  for(const f of [new File([content],'lots.xlsx'),new File(['wrong'],'lots.csv'),new File([],'lots.csv')])
    await assert.rejects(readParcelSheet(f));
});
