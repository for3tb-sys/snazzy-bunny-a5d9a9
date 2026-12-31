import test from 'node:test';
import assert from 'node:assert/strict';
import {submitPlan,buildPayload} from '../smart-plan.mjs';

const pass={status:'pass',area_m2:500,deficit_m2:0};
const fail={status:'fail',area_m2:300,deficit_m2:100};
const site={status:'needs_review',area_m2:null,measured_area_m2:800,reason:'Site boundary only'};
async function check(layer,rows,scope) {
  const body=buildPayload(new File(['fixture'],'sample.dxf'),layer,1,400,'test');
  const counts={pass:0,fail:0,needs_review:0};
  for(const row of rows) counts[row.status]++;
  const analysis={scope,counts,rule_reference:'test',min_area_m2:400,
    results:rows.map((row,feature_index)=>({...row,feature_index}))};
  return submitPlan('http://127.0.0.1:8000','test',body,async()=>Response.json({
    analysis,selected_layer:layer,skipped_polylines:0
  }));
}
for(const layer of ['حدود الموقع','SITE_BOUNDARY','Site-Bndy','site poundary','حدود__الموقع','SiteBoundary','SITE  BOUNDARY']) {
  test('Reject parcel verdicts on '+layer,async()=>{
    for(const row of [pass,fail]) await assert.rejects(check(layer,[row]),/حدود الموقع/);
  });
}
test('Reject mixed site and parcel rows in either order',async()=>{
  for(const rows of [[site,pass],[fail,site]]) await assert.rejects(check('OTHER',rows),/حدود الموقع/);
});
test('Respect measurement-only scope even for unknown layer names',async()=>{
  await assert.rejects(check('OTHER',[pass],'Possible site boundary; measurement only'),/حدود الموقع/);
});
test('Keep site measurements and unmeasurable rows',async()=>{
  const r=await check('حدود الموقع',[site,{status:'needs_review',area_m2:null,reason:'Invalid polygon topology'}]);
  assert.equal(r.analysis.results[0].measured_area_m2,800);
});
test('Preserve normal parcel decisions',async()=>{
  assert.deepEqual((await check('PARCEL',[pass,fail])).analysis.counts,{pass:1,fail:1,needs_review:0});
});
