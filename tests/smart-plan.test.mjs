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
