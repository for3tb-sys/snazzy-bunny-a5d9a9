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
assert.equal(opts.redirect,'error');assert.equal(opts.body,data);return new Response(JSON.stringify({selected_layer:'PARCEL',skipped_polylines:0,analysis:{results:[{feature_index:0,status:'needs_review',area_m2:null}],counts:{pass:0,fail:0,needs_review:1}}}),{status:200});});
assert.ok(response.analysis);await assert.rejects(()=>submitPlan('https://example.com','secret',data));});

test('rejects malformed analysis rather than displaying misleading counts',async()=>{
  const body=buildPayload(sample,'PARCEL',1,400,'test');
  const good={selected_layer:'PARCEL',skipped_polylines:0,analysis:{counts:{pass:1,fail:0,needs_review:0},results:[{feature_index:0,status:'pass',area_m2:400,deficit_m2:0}]}};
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
