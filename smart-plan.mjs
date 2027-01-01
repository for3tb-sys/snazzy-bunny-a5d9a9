export function apiOrigin(location) {
  // Only the known Render origin or loopback development origin is accepted.
  return ['localhost','127.0.0.1'].includes(location.hostname)
    ? 'http://127.0.0.1:8000'
    : 'https://planning-ai-backend.onrender.com';
}
export function buildPayload(file, layer, units, minimum, reference) {
  if (!file || !/\.(dxf|dwg)$/i.test(file.name)) throw new Error('اختر ملف DWG أو DXF');
  if (file.size===0) throw new Error('الملف فارغ');
  if (file.size > 25 * 1024 * 1024) throw new Error('الملف يتجاوز 25 MiB');
  if (!layer.trim() || layer.trim().length > 255 || !reference.trim() || reference.trim().length > 500)
    throw new Error('أدخل الطبقة ومرجع الاشتراط');
  const unsafe=/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u;
  if(unsafe.test(layer)||unsafe.test(reference)||unsafe.test(file.name))
    throw new Error('احذف محارف التحكم من اسم الملف والطبقة والمرجع');
  const decimal=v=>['number','string'].includes(typeof v)&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(v).trim())&&Number(v)>=1e-9;
  if (!decimal(units)||!decimal(minimum)||!Number.isFinite(Number(units)) || Number(units)<=0 || Number(units)>1000 ||
      !Number.isFinite(Number(minimum)) || Number(minimum)<=0 || Number(minimum)>1e9)
    throw new Error('تحقق من الوحدات والمساحة');
  const body = new FormData();
  body.set('file',file);body.set('parcel_layer',layer.trim());body.set('meters_per_unit',String(Number(units)));
  body.set('min_area_m2',String(Number(minimum)));body.set('rule_reference',reference.trim());return body;
}
class LayerChoiceError extends Error {
  constructor(summary,layers) {
    super(summary+(layers.length?' طبقات أخرى للفحص — '+layers.join('، '):''));
    this.summary=summary;
    this.layers=layers;
  }
}

export async function submitPlan(origin, token, body, fetcher=fetch, signal) {
  if (!token.trim()) throw new Error('رمز الدخول مطلوب');
  if (!['https://planning-ai-backend.onrender.com','http://127.0.0.1:8000'].includes(origin))
    throw new Error('عنوان الخادم غير معتمد');
  const res=await fetcher(origin+'/smart-plan/import-cad',{method:'POST',headers:{Authorization:'Bearer '+token.trim()},body,credentials:'omit',cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(150000)]):AbortSignal.timeout(150000)});
  if (res.status===429) throw new Error('طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة يدويًا.');
  if (res.status===422) {
    const d=(await res.json().catch(()=>null))?.detail;
    if(d?.code==='reference_layers') throw new Error('اختر طبقات مختلفة للقطع والموقع والطرق في ملف DXF.');
    if(d?.code==='invalid_parcel_sheet_or_scope') throw new Error('راجع نطاق القطع ووحدات الرسم والجدول. استخدم قالبًا من الرسم والفئة نفسيهما دون تغيير أعمدة الربط أو تكرار الصفوف.');
    if(d?.code==='scope_or_rule_conflict') throw new Error('تعارضت الفئة أو المساحة أو نطاق التطبيق مع دليل الفحص.');
    if (d?.code==='unit_conflict' && Number.isFinite(d.meters_per_unit) && d.meters_per_unit>0)
      throw new Error('تختلف الوحدة المدخلة عن وحدة الإدراج في الملف ('+d.meters_per_unit+' متر لكل وحدة). تحقّق من مقياس الرسم قبل إعادة الفحص.');
    if (d?.code==='hidden_layer') throw new Error('الطبقة مخفية أو مجمّدة. تحقّق من إعدادات ظهور الطبقة في ملف الرسم.');
    if (d?.code==='non_plan_layer')
      throw new Error('يشير الاسم إلى طبقة الجدول أو مفتاح الرسم. اختر طبقة حدود القطع.');
    if (d?.code==='no_supported_boundaries' && Array.isArray(d.layers)) {
      const layers=[...new Set(d.layers.slice(0,30).filter(n=>typeof n==='string' && n.length<=255 &&
        n && n.trim()===n && n!==body.get('parcel_layer') &&
        !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(n)))];
      const diagnostic=geometrySummary(d.geometry_review);
      const message=diagnostic ? 'لا توجد قطع قابلة للحكم في الطبقة المختارة. '+diagnostic
        : 'لم نجد مضلعات مغلقة مستقيمة مدعومة. تحقّق من طبقة الرسم ونوع العناصر.';
      throw new LayerChoiceError(message,layers);
    }
  }
  if (res.status===504) throw new Error('انتهت مهلة تحويل الرسم. جرّب تصدير الطبقة المطلوبة بصيغة DXF.');
  if (!res.ok) throw new Error(({401:'رمز الدخول غير صحيح',413:'الملف كبير جدًا',415:'صيغة الملف غير مدعومة',422:'تعذر قراءة الملف أو الطبقة أو المدخلات',503:'الخادم غير جاهز أو المحول غير مفعّل'})[res.status] || 'تعذر إتمام التحليل ('+res.status+')');
  const result=await res.json().catch(()=>null);
  const a=result?.analysis;
  const states=['pass','fail','needs_review'];
  const validNumber=n=>typeof n==='number' && Number.isFinite(n) && n>=0;
  const validCount=n=>Number.isSafeInteger(n) && n>=0;
  const invalid=()=>{throw new Error('استجابة غير متوقعة من الخادم');};
  if (!a || !Array.isArray(a.results) || !a.results.length || a.results.length>2000 ||
      !a.counts || !validCount(result.skipped_polylines) ||
      typeof result.selected_layer!=='string' || !result.selected_layer.trim() ||
      !states.every(state=>validCount(a.counts[state]))) invalid();
  const minimum=Number(body.get('min_area_m2'));
  if (result.selected_layer!==body.get('parcel_layer') ||
      a.rule_reference!==body.get('rule_reference') ||
      !Number.isFinite(minimum) || minimum<=0 || a.min_area_m2!==minimum) invalid();
  const counted={pass:0,fail:0,needs_review:0};
  for (const [index,row] of a.results.entries()) {
    if (!row || row.feature_index!==index || !states.includes(row.status)) invalid();
    if (row.reason==='Site boundary only') {
      if (row.status!=='needs_review' || !validNumber(row.measured_area_m2) || row.measured_area_m2===0) invalid();
    } else if (row.measured_area_m2!=null) invalid();
    if (row.status==='needs_review') {
      if (row.area_m2!==null || row.deficit_m2!=null) invalid();
    } else {
      if (!validNumber(row.area_m2) || row.area_m2===0 || !validNumber(row.deficit_m2)) invalid();
      const deficit=Math.max(0,minimum-row.area_m2);
      if (deficit===0) {
        if (row.status!=='pass' || row.deficit_m2!==0) invalid();
      } else {
        // Allow floating point noise without rounding the compliance decision.
        const tolerance=Number.EPSILON*minimum*4;
        if (row.status!=='fail' || row.deficit_m2===0 ||
            Math.abs(row.deficit_m2-deficit)>tolerance) invalid();
      }
    }
    counted[row.status]++;
  }
  if (!states.every(state=>counted[state]===a.counts[state])) invalid();
  // A single layer cannot support both site measurements and parcel verdicts.
  if (isSiteReview(result) && (counted.pass || counted.fail))
    throw new Error('قد تمثل الطبقة حدود الموقع. تعذّر عرض أحكام القطع. اختر طبقة حدود القطع وأعد الفحص.');
  validateSpatial(a,invalid);
  if(body.has("review_v2")) validateReview(result,body,invalid);
  if(body.has('rule_matrix')) checkMatrix(result,body,invalid);
  geometrySummary(result.geometry_review);
  return result;
}
function siteLayer(name) {
  const layer=name.toLowerCase().replace(/[\s_-]+/gu,'');
  return /site(?:boundary|poundary|bndy)|حدودالموقع|حدودالمخطط|planboundary/u.test(layer);
}
function isSiteReview(result) {
  return siteLayer(result.selected_layer) ||
    result.analysis.scope==='Possible site boundary; measurement only' ||
    result.analysis.results.some(row=>row.reason==='Site boundary only');
}

export function formatArea(value, minimum) {
  if (value==null) return '—';
  const rounded=value.toFixed(2);
  if (minimum!=null && (value<minimum)!==(Number(rounded)<minimum)) return String(value);
  return value>0 && rounded==='0.00' ? '< 0.01' : rounded;
}

export function reviewLabel(reason) {
  switch (reason) {
    case 'Reference layer incomplete': return 'تعذر التحقق من طبقة مرجعية';
    case 'Reference geometry conflict': return 'راجع حدود الموقع أو اتصال الطريق';
    case 'Unknown drawing unit': return 'وحدة غير مؤكدة — راجع وحدة الإدراج في الرسم';
    case 'Unconfirmed parcel layer': return 'تحقق من نوع الطبقة قبل حكم المساحة';
    case 'Site boundary only': return 'حدود الموقع المحتملة — قياس فقط، دون حكم على القطع';
    case 'Duplicate parcel boundary': return 'يحتاج مراجعة — حدود قطعة مكررة';
    case 'Repeated parcel vertex': return 'يحتاج مراجعة — رأس مكرر في حدود القطعة';
    case 'Invalid polygon topology': return 'يحتاج مراجعة — مضلع غير صالح';
    case 'Invalid or oversized closed ring': return 'يحتاج مراجعة — تحقق من الإغلاق وعدد الرؤوس';
    default: return 'يحتاج مراجعة';
  }
}

export function completionText(skipped, review) {
  if (skipped>0) return 'فحص جزئي — استُبعدت خطوط متعددة من طبقة القطع. راجع الأعداد قبل استخدام النتائج.';
  if (review>0) return 'توجد قطع تحتاج إلى مراجعة قبل استخدام النتائج.';
  return 'اكتمل الفحص الأولي للمضلعات المدعومة.';
}

export async function readParcelSheet(file){
  if(!/\.csv$/i.test(file.name)||!file.size||file.size>900000)
    throw new Error('اختر جدول CSV غير فارغ بحجم لا يتجاوز 900 كيلوبايت.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  if(!text.startsWith('feature_index,parcel_key,boundary_handle,area_m2,')||text.length>750000)
    throw new Error('استخدم قالب مسار الأصلي واحفظه بترميز UTF-8.');
  return text;
}
export function safeBlankSheet(text){
  if(typeof text!=='string'||text.length>750000)return false;
  const [header,...lines]=text.trimEnd().split(/\r?\n/);
  const fields=header.split(',').slice(4);
  return header.startsWith('feature_index,parcel_key,boundary_handle,area_m2,')&&
    fields.every(k=>declarations.includes(k)||k==='unit_areas')&&lines.length>0&&lines.length<=2000&&
    lines.every(line=>/^\d+,P-[a-f0-9]{64},(?:H-[A-F0-9]{1,16})?,m2:\d+\.\d{6},+$/.test(line)&&line.split(',').length===fields.length+4);
}

export function bindReview(document,location,send=submitPlan) {
  const $=id=>document.getElementById(id), form=$('cad-form');
  const report=$('profile') ? setupReport(document,$) : null;

  let active=null;
  function busy(on){
    $('run').disabled=on;
    $('cancel').hidden=!on;
    form.setAttribute('aria-busy',String(on));
  }
  const choices=$('layer-choices');
  function filterLayers(){
    const query=$('layer-query').value.trim().toLowerCase();
    let shown=0;
    for(const button of choices.children){
      button.hidden=!button.dataset.name.toLowerCase().includes(query);
      if(!button.hidden) shown++;
    }
    $('layer-total').textContent=shown?'المعروض '+shown+' من '+choices.children.length:'لا توجد طبقة بهذا الاسم ضمن المقترحات.';
  }
  $('layer-query').addEventListener('input',filterLayers);

  function filterRows(){
    const verdict=$('verdict').value;
    const query=$('row-number').value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
    const number=query===''?null:/^[0-9]+$/.test(query)?Number(query):NaN;
    const rows=$('rows').children;
    let shown=0;
    for(const tr of rows){
      const match=(verdict==='rule-fail'&&tr.dataset.failure==='true')||(verdict==='rule-pending'&&tr.dataset.pending==='true')||!verdict || tr.dataset.status===verdict || tr.dataset.reviewState===verdict || tr.dataset.kinds.split(' ').includes(verdict);
      tr.hidden=!match || (number!==null && Number(tr.dataset.number)!==number);
      if(!tr.hidden) shown++;
    }
    $('row-total').textContent=shown?'المعروض '+shown+' من '+rows.length+' · الأرقام حسب ترتيب الفحص'
      :'لا توجد نتائج تطابق التصفية. اضغط عرض الكل لاستعادة الصفوف.';
  }
  function resetFilters(){
    $('verdict').value='';
    $('row-number').value='';
    $('row-total').textContent='';
  }
  $('verdict').addEventListener('change',filterRows);
  $('row-number').addEventListener('input',filterRows);
  $('all-rows').addEventListener('click',()=>{resetFilters();filterRows();});
  function showChoices(error){
    for(const name of error.layers){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.name=name;
      button.dir='auto';
      button.textContent=name+(siteLayer(name)?' — قياس الموقع فقط':'');
      button.addEventListener('click',()=>{
        $('layer').value=name;
        if(report){$('parcels').checked=false;$('in-scope').checked=false;}
        $('confirmed').checked=false;
        cancel(siteLayer(name)?'حدود موقع محتملة. الفحص للقياس فقط. راجع الطبقة وأكّد المدخلات.'
          :'تم اختيار الطبقة. راجع الوحدة والمرجع وأكّد المدخلات قبل إعادة الرفع.');
        $('layer').focus();
      });
      choices.append(button);
    }
    if(error.layers.length) filterLayers();
    $('layer-panel').hidden=!error.layers.length;
    $('status').textContent=error.summary;
  }
  function discard(){
    report?.discard();
    resetFilters();
    $('layer-query').value='';
    $('layer-total').textContent='';
    choices.replaceChildren();
    $('layer-panel').hidden=true;
    $('results').hidden=true;
    $('scope').textContent='';
    $('summary').textContent='';
    $('rows').replaceChildren();
  }
  function cancel(message){
    active?.abort();
    active=null;
    busy(false);
    discard();
    $('status').textContent=message;
  }
  $('sheet-clear')?.addEventListener('click',()=>{
    $('sheet-file').value='';$('confirmed').checked=false;
    cancel('أُزيل الجدول. أكّد المدخلات قبل إعادة الفحص.');
  });
  form.addEventListener('input',event=>{
    if($('sheet-file')&&[$('file'),$('profile'),$('layer'),$('unit')].includes(event.target))$('sheet-file').value='';
    if(event.target===$('access')) return;
    if($('roads-complete')&&[ $('file'),$('road-layer'),$('layer') ].includes(event.target)) $('roads-complete').checked=false;
    if(report && [ $('file'),$('layer') ].includes(event.target)){
      if(event.target===$('file')){
        $('site-layer').value='';$('road-layer').value='';
      }
      $('parcels').checked=false;
      $('in-scope').checked=false;
    }
    if(event.target!==$('confirmed')) $('confirmed').checked=false;
    if(active || !$('results').hidden || !$('layer-panel').hidden) cancel('تغيّرت بيانات الفحص. راجع المدخلات وأعد الفحص.');
  });
  $('cancel').addEventListener('click',()=>cancel('توقف انتظار النتيجة. قد يستمر الخادم في معالجة ملف وصل إليه.'));
  $('clear').addEventListener('click',()=>{
    cancel('مُسحت المدخلات والنتائج من هذه الصفحة.');
    form.reset();
    report?.update();
    $('access').value='';
    $('file').value='';
    $('confirmed').checked=false;
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(active) return;
    if(!$('confirmed').checked){$('status').textContent='أكّد بيانات الفحص قبل رفع المخطط.';return;}
    const controller=new AbortController();
    active=controller;
    busy(true);
    discard();
    $('status').textContent='جارٍ الرفع والفحص؛ قد يحتاج الخادم المجاني وقتًا للاستيقاظ.';
    try {
      const body=buildPayload($('file').files[0],$('layer').value,$('unit').value,$('min').value,$('reference').value);
      report?.prepare(body);
      const token=$('access').value;
      $('access').value='';
      const sheet=$('sheet-file')?.files?.[0];
      if(sheet){
        if(!body.get('profile'))throw new Error('اختر فئة القطع قبل إرفاق الجدول.');
        body.set('parcel_sheet',await readParcelSheet(sheet));
        if(active!==controller)return;
      }
      const result=await send(apiOrigin(location),token,body,fetch,controller.signal);
      if(active!==controller) return;
      const a=result.analysis, diagnostic=geometrySummary(result.geometry_review);
      $('scope').textContent='الملف '+body.get('file').name+' | الطبقة '+result.selected_layer+
        ' | المقياس '+body.get('meters_per_unit')+' متر لكل وحدة | الحد '+a.min_area_m2+' م² | المرجع '+a.rule_reference+' — '+
        (diagnostic?' '+diagnostic:' عدد الخطوط المركبة المستبعدة '+result.skipped_polylines);
      $('summary').textContent='إجمالي فحص المساحة · مطابق للحد: '+a.counts.pass+' | أقل من الحد: '+a.counts.fail+' | يحتاج مراجعة: '+a.counts.needs_review+(result.review?.unit_hint===null?'':contactSummary(a.relationships));
      $('rows').replaceChildren();
      for(const row of a.results){const tr=document.createElement('tr');tr.dataset.status=row.status;
        const evaluated=result.review?.checks?.rows[row.feature_index]||[];
        tr.dataset.failure=String(evaluated.some(x=>x.state==='fail'));
        tr.dataset.pending=String(evaluated.some(x=>['missing','verify','incomplete'].includes(x.state)));
        tr.dataset.number=String(row.feature_index+1);
        tr.dataset.reviewState=reviewState(row);
        tr.dataset.kinds=(row.issues||[]).join(' ');
        for(const val of [row.feature_index+1,formatArea(row.area_m2??row.measured_area_m2,a.min_area_m2),
          judgment(row)+contextText(result,row.feature_index),formatArea(row.deficit_m2)]){
          const td=document.createElement('td');td.dir='auto';if(String(val).startsWith('<'))td.dir='ltr';td.textContent=String(val);
          if(tr.children.length===2 && row.conflicts?.length>8){
            const more=document.createElement('details');
            const title=document.createElement('summary');
            title.textContent='عرض بقية التعارضات ('+(row.conflicts.length-8)+')';
            more.append(title);
            const extra=document.createElement('div');
            extra.textContent=row.conflicts.slice(8).map(conflictText).join('، ');
            more.append(extra);
            td.append(more);
          }
          if(tr.children.length===2 && evaluated.length) appendProvisions(document,td,result.review.checks,row.feature_index);
          tr.append(td);}
        $('rows').append(tr);}
      report?.render(result,body);
      filterRows();
      $('results').hidden=false;$('status').textContent=isSiteReview(result)
        ? 'الطبقة المختارة قد تمثل حدود الموقع. لا تستخدم المساحة المعروضة لإثبات مطابقة قطع الأراضي.'
        : diagnostic?'فحص جزئي. راجع تفاصيل العناصر خارج فحص المساحة.':completionText(result.skipped_polylines,a.counts.needs_review);
    } catch(error){
      if(active!==controller) return;
      if(error instanceof LayerChoiceError) showChoices(error);
      else $('status').textContent=error.name==='TimeoutError'?'انتهت مهلة الخادم. حاول مرة أخرى.':error.message;
    }
    finally{if(active===controller){active=null;busy(false);}}
  });
}




function validateSpatial(a,invalid) {
  const r=a.relationships;
  if (r===undefined) {
    if (a.results.some(row=>row.conflicts || row.issues)) invalid();
    return; // Older server responses do not claim a topology check.
  }
  if (!r || typeof r.complete!=='boolean' || !Array.isArray(r.evaluated_features) ||
      !Array.isArray(r.shared_edges) || !Array.isArray(r.point_contacts)) invalid();
  const valid=new Set(r.evaluated_features);
  if (valid.size!==r.evaluated_features.length ||
      [...valid].some(i=>!Number.isInteger(i)||i<0||i>=a.results.length)) invalid();
  const inverse=new Map([['inside','contains'],['contains','inside'],['overlap','overlap'],['duplicate','duplicate']]);
  const links=new Map(), seen=new Set();
  for(const row of a.results) {
    const i=row.feature_index;
    if (row.status!=='needs_review' && (!r.complete || !valid.has(i))) invalid();
    if (row.conflicts==null && row.issues==null) {
      if (row.reason==='Parcel boundary conflict'||row.reason==='Duplicate parcel boundary') invalid();
      continue;
    }
    if (!r.complete || !valid.has(i) || row.status!=='needs_review' || !Array.isArray(row.conflicts) ||
        !row.conflicts.length || !Array.isArray(row.issues) || row.measured_area_m2!=null) invalid();
    const kinds=new Set();
    for (const c of row.conflicts) {
      const j=c?.feature_index, key=i+':'+j;
      if (!valid.has(j)||i===j||!inverse.has(c.kind)||links.has(key)) invalid();
      links.set(key,c.kind);
      kinds.add(c.kind);
    }
    if (new Set(row.issues).size!==kinds.size || row.issues.some(k=>!kinds.has(k))) invalid();
  }
  for (const [key,kind] of links) {
    const [i,j]=key.split(':');
    if (links.get(j+':'+i)!==inverse.get(kind)) invalid();
  }
  for (const [list,n] of [[r.shared_edges,3],[r.point_contacts,2]]) {
    for (const pair of list) {
      if (!r.complete || !Array.isArray(pair)||pair.length!==n) invalid();
      const [i,j,length]=pair, key=i+':'+j;
      if (!valid.has(i)||!valid.has(j)||i>=j||links.has(key)||seen.has(key)||
          (n===3&&(!Number.isFinite(length)||length<=0))) invalid();
      seen.add(key);
    }
  }
}

function conflictText(c){
  const phrases={overlap:'تتداخل مع',contains:'تحتوي على',inside:'تقع داخل',duplicate:'تتطابق حدودها مع'};
  return phrases[c.kind]+' القطعة '+(c.feature_index+1);
}

export function describeReview(row) {
  if (row.reason==='Spatial check incomplete') return 'لم يكتمل فحص العلاقات المكانية. راجع حدود القطع قبل اتخاذ قرار.';
  if (!row.conflicts?.length) return reviewLabel(row.reason);
  const items=row.conflicts.slice(0,8).map(conflictText);
  if (row.conflicts.length>8) items.push('وعلاقات إضافية عددها '+(row.conflicts.length-8));
  return 'تحتاج مراجعة — '+items.join('، ');
}

export function contactSummary(r) {
  if (!r) return '';
  if (!r.complete) return ' | لم يكتمل فحص العلاقات المكانية';
  const length=r.shared_edges.reduce((n,pair)=>n+pair[2],0);
  return ' | مجموع أطوال الحدود المشتركة بين أزواج المضلعات المفحوصة '+formatArea(length)+' م | حالات التلامس النقطي '+r.point_contacts.length;
}

export function geometrySummary(review) {
  if (review==null) return '';
  const bad=()=>{throw new Error('تعذر التحقق من إحصاءات عناصر الرسم');};
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if (!count(review.line_count)||!review.excluded||typeof review.excluded!=='object'||Array.isArray(review.excluded)) bad();
  const labels=new Map(Object.entries({
    open:'غير مغلقة', curved:'منحنية', nonplanar:'خارج مستوى الرسم', hidden:'مخفية',
    short:'رؤوس غير كافية', oversized:'تجاوز عدد الرؤوس', ARC:'أقواس', CIRCLE:'دوائر',
    SPLINE:'منحنيات', ELLIPSE:'أشكال بيضاوية', INSERT:'بلوكات', HATCH:'تهشير',
    POLYLINE_2D:'خطوط مركبة ثنائية', POLYLINE_3D:'خطوط مركبة ثلاثية'
  }));
  const notes=[];
  for(const [key,n] of Object.entries(review.excluded)) {
    if (!count(n)) bad();
    if(n) notes.push((labels.get(key)||'عناصر أخرى')+' '+n);
  }
  const text=notes.length?['عناصر خارج فحص المساحة — '+notes.join('، ')]:[];
  const lines=review.lines;
  if(!review.line_count && (lines||review.line_error)) bad();
  if(review.line_count) {
    text.push('خطوط منفصلة '+review.line_count);
    if(review.line_error) {
      if(lines || !['line_limit','review_limit'].includes(review.line_error)) bad();
      text.push('تجاوز تجميع الخطوط حد المعالجة. راجع الطبقة على أجزاء مع فحص الحدود المشتركة بينها');
    } else {
      if(lines?.status!=='needs_review'||!Array.isArray(lines.areas_m2)||
          lines.areas_m2.length>review.line_count || !lines.areas_m2.every(v=>Number.isFinite(v)&&v>0)) bad();
      const stats={ambiguous_faces:'أشكال ملتبسة',nested_faces:'أشكال متداخلة داخليًا',
        invalid_edges:'خطوط غير صالحة',duplicate_edges:'خطوط مكررة',dangling_edges:'خطوط معلّقة',
        cut_edges:'خطوط واصلة خارج المضلعات',invalid_rings:'حلقات غير صالحة'};
      for(const [key,label] of Object.entries(stats)) {
        if(!count(lines[key])) bad();
        if(lines[key]) text.push(label+' '+lines[key]);
      }
      const areas=lines.areas_m2;
      if(areas.length) {
        const sample=areas.slice(0,5).map(v=>formatArea(v)).join('، ');
        text.push('أشكال مرشحة للمراجعة فقط '+areas.length+' — '+(areas.length>5?'أول خمس مساحات ':'المساحات ')+sample+' م². لم تدخل في أحكام المطابقة');
      } else text.push('لم تُستخلص حدود موثوقة من الخطوط المنفصلة');
    }
  }
  return text.join(' | ');
}

export const profiles={
  "RYD-0975": {
    "label": "T3.1 سكني (فيلا كبيرة)",
    "minimum": 1000,
    "maximum": null,
    "page": 92,
    "source": "S092-07",
    "review": false
  },
  "RYD-0980": {
    "label": "T3.2 سكني (فيلا صغيرة)",
    "minimum": 300,
    "maximum": 999,
    "page": 92,
    "source": "S092-11",
    "review": true
  },
  "RYD-0985": {
    "label": "T3.2 الفلل المتلاصقة (دوبلكس)",
    "minimum": 400,
    "maximum": 999,
    "page": 92,
    "source": "S092-14",
    "review": true
  },
  "RYD-0990": {
    "label": "T3.3 نموذج A سكني (فيلا)",
    "minimum": 300,
    "maximum": null,
    "page": 92,
    "source": "S092-17",
    "review": false
  },
  "RYD-0995": {
    "label": "T3.3 نموذج B سكني (فيلا)",
    "minimum": 300,
    "maximum": null,
    "page": 92,
    "source": "S092-20",
    "review": false
  },
  "RYD-1000": {
    "label": "T3.3 نموذج C سكني (فيلا)",
    "minimum": 300,
    "maximum": null,
    "page": 92,
    "source": "S092-23",
    "review": false
  },
  "RYD-1005": {
    "label": "T3.3 نموذج D سكني (فيلا)",
    "minimum": 300,
    "maximum": null,
    "page": 92,
    "source": "S092-26",
    "review": false
  },
  "RYD-1010": {
    "label": "T4 العمائر (سكني ومختلط)",
    "minimum": 400,
    "maximum": null,
    "page": 93,
    "source": "S093-02",
    "review": false
  },
  "RYD-1028": {
    "label": "T4 الفلل المنفصلة",
    "minimum": 400,
    "maximum": null,
    "page": 93,
    "source": "S093-15",
    "review": false
  },
  "RYD-1034": {
    "label": "T5.1 سكني / تجاري / ترفيهي / مكتبي",
    "minimum": 400,
    "maximum": null,
    "page": 93,
    "source": "S093-19",
    "review": false
  },
  "RYD-1037": {
    "label": "T5.2 سكني / مكتبي / تجاري",
    "minimum": 600,
    "maximum": null,
    "page": 93,
    "source": "S093-22",
    "review": false
  },
  "RYD-1040": {
    "label": "T6.1 سكني / تجاري / ترفيهي / مكتبي",
    "minimum": 1600,
    "maximum": null,
    "page": 93,
    "source": "S093-25",
    "review": false
  }
};

export function reviewState(row){
  if(row.status!=='needs_review')return row.status;
  if(row.reason==='Spatial check incomplete')return 'incomplete';
  if(['Unknown drawing unit','Reference layer incomplete','Unconfirmed parcel layer'].includes(row.reason))return 'missing';
  return 'verify';
}
const stateLabels={pass:'مطابق للحد',fail:'أقل من الحد',missing:'بيانات ناقصة',verify:'يحتاج تحققًا',incomplete:'نتيجة غير مكتملة'};
function judgment(row){
  const label=stateLabels[reviewState(row)];
  return row.status==='needs_review'?label+' · '+describeReview(row):label;
}
function contextText(result,i){
  const c=result.review?.context?.rows?.[i];
  if(!c) return '';
  return (c.outside==null?'':' · خارج الموقع '+formatArea(c.outside)+' م²')+
    (c.road_overlap==null?'':' · تداخل الطرق '+formatArea(c.road_overlap)+' م² · تلامس '+formatArea(c.road_contact)+' م');
}
const kindLabel={annotation:'تعليقات أو عناصر غير مخصصة للقطع',site:'حدود موقع',road:'طرق',park:'مساحات خضراء',block:'بلوكات',building:'مبانٍ',parcel:'قطع',unknown:'غير محدد'};
export function validateReview(result,body,invalid){
  const v=result.review,a=result.analysis,code=body.get('profile'),rule=profiles[code];
  if(v?.version!==2 || !Object.hasOwn(kindLabel,v.kind) || !a.relationships ||
     !result.geometry_review || !Array.isArray(v.rings) || v.rings.length!==a.results.length ||
     v.parcel_confirmed!==(body.get('parcel_confirmed')==='true')) invalid();
  if(code){
    if(!rule||rule.review||body.get('scope_confirmed')!=='true'||v.rule?.id!==code||
      v.rule.section!=='3.2.8'||v.rule.route!=='MP'||v.rule.year!==2026||v.rule.edition!=='1.0'||
      Object.entries(rule).some(([k,value])=>v.rule[k]!==value)||a.rule_reference!==code||
      a.min_area_m2!==rule.minimum) invalid();
  }else if(v.rule!==null) invalid();
  const scale=Number(body.get('meters_per_unit'));
  if(v.unit_hint!==null && (!Number.isFinite(v.unit_hint)||v.unit_hint<=0||Math.abs(v.unit_hint-scale)>scale*1e-9)) invalid();
  if((!v.unit_hint||!v.parcel_confirmed||!['parcel','unknown'].includes(v.kind))&&
      (a.counts.pass||a.counts.fail)) invalid();
  if(v.gaps!==null && (!Number.isSafeInteger(v.gaps?.count)||v.gaps.count<0||
      !Number.isFinite(v.gaps.area_m2)||v.gaps.area_m2<0)) invalid();
  const site=body.get('site_layer'),road=body.get('road_layer'),ctx=v.context;
  if(site||road){
    if(!['checked','incomplete'].includes(ctx?.status))invalid();
    if(ctx.status==='incomplete'){
      if(a.counts.pass||a.counts.fail) invalid();
    }else{
      if(!Array.isArray(ctx.rows)||ctx.rows.length!==a.results.length) invalid();
      for(const [i,c] of ctx.rows.entries()){
        for(const [key,enabled] of [['outside',site],['road_overlap',road],['road_contact',road]]){
          if(enabled?(!Number.isFinite(c?.[key])||c[key]<0):c?.[key]!==null) invalid();
        }
        if((c.outside||c.road_overlap||c.road_contact===0)&&a.results[i].status!=='needs_review')invalid();
      }
    }
  }else if(ctx!=null)invalid();
  if(v.auxiliary){
    let count=0;
    if(!Array.isArray(v.auxiliary.paths)||v.auxiliary.paths.length>300||typeof v.auxiliary.partial!=='boolean')invalid();
    for(const path of v.auxiliary.paths){
      if(!Array.isArray(path)||path.length<2||(count+=path.length)>8000||
        !path.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)))invalid();
    }
  }
  let budget=60000;
  for(const [index,ring] of v.rings.entries()){
    if(ring===null) continue;
    if(!Array.isArray(ring)||ring.length<4||ring.length>500||(budget-=ring.length)<0||
      !ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8))||
      ring[0].some((n,i)=>n!==ring.at(-1)[i])) invalid();
    const row=a.results[index],area=row.area_m2??row.measured_area_m2;
    if(area!=null && Math.abs(checkArea(ring)-area)>Math.max(1e-7,area*1e-8)) invalid();
  }
}
function checkArea(ring){
  const [x,y]=ring[0];
  let twice=0;
  for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[c,d]=ring[i];
    twice+=(a-x)*(d-y)-(c-x)*(b-y);
  }
  return Math.abs(twice)/2;
}
function referenceText(rule){
  if(!rule) return 'مقارنة بحد يدوي غير موثق من الدليل.';
  return 'دليل ضوابط وموجهات إعداد مخططات تقسيمات الأراضي بمدينة الرياض · نسخة 1.0 لسنة 2026 · المخطط العام · 3.2.8 · ص '+rule.page+
    ' · '+rule.source+' · '+rule.id+' · '+rule.label+' · الحد الأدنى '+rule.minimum+
    ' م². هذا مرجع المساحة. راجع تفاصيل بقية البنود. لم يُتحقق من سريان النسخة.';
}

// Independent deterministic reviewers; no external model access or CAD transmission.
export function audit(result){
  const {analysis:a,review:v,geometry_review:g}=result;
  const pairs=a.results.reduce((n,r)=>n+(r.conflicts?.length||0),0)/2;
  const omitted=Object.values(g.excluded).reduce((n,x)=>n+x,0);
  const reviewers=[
    ['مرجع المساحة',()=>v.rule?null:'حد يدوي يتطلب توثيقًا'],
    ['نوع الطبقة',()=>v.parcel_confirmed&&v.kind==='parcel'?null:'راجع التصنيف المستنتج من الاسم · '+kindLabel[v.kind]],
    ['وحدة الإدراج',()=>v.unit_hint?null:'الوحدة غير مثبتة في الرسم'],
    ['تغطية العناصر',()=>omitted||g.line_count||result.skipped_polylines?'فحص جزئي، راجع المستبعدات والخطوط':null],
    ['سلامة المضلعات',()=>a.relationships.evaluated_features.length===a.results.length?null:'توجد أشكال لم تدخل الفحص المكاني'],
    ['العلاقات المكانية',()=>v.context?.status==='incomplete'?'طبقات مرجعية ناقصة':
      v.context?.rows?.some(c=>c.outside||c.road_overlap||c.road_contact===0)?'راجع حدود الموقع واتصال الطرق':!a.relationships.complete?'لم يكتمل الفحص':pairs?'أزواج متعارضة '+pairs:null],
    ['الفراغات المغلقة',()=>!v.gaps?'تعذر التقييم':v.gaps.count?'فراغات محتملة '+v.gaps.count+' بمساحة '+formatArea(v.gaps.area_m2)+' م². قد تكون مقصودة':null],
    ['إعادة حساب المساحة',()=>v.rings.every((ring,i)=>ring&&a.results[i].area_m2!=null&&
      Math.abs(checkArea(ring)-a.results[i].area_m2)<=Math.max(1e-7,a.results[i].area_m2*1e-8))?null:'تعذر التحقق المستقل من كل المساحات'],
    ['مراجعة الحد',()=>a.counts.fail?'قطع أقل من الحد '+a.counts.fail:a.counts.needs_review?'بعض النتائج معلقة':null],
    ['تغطية الرسم',()=>v.rings.every(Boolean)?null:'بعض الأشكال غير صالحة أو تجاوزت حد العرض']
  ];
  return reviewers.map(([name,run])=>{
    try {const note=run();return {name,note:note||'اجتاز الفحص',ok:!note};}
    catch{return {name,note:'تعذر إكمال التدقيق',ok:false};}
  });
}

function drawPlan(doc,$,result){
  const container=$('plot'),rings=result.review.rings;
  container.replaceChildren();
  $('drawing').hidden=!rings.some(Boolean);
  if($('drawing').hidden) return;
  const ns='http://www.w3.org/2000/svg',make=tag=>doc.createElementNS(ns,tag);
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const ring of rings) for(const [x,y] of ring||[]){
    left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
  }
  const svg=make('svg'),width=right-left,height=top-bottom;
  const pad=Math.max(width,height)*.04||1;
  let zoom=1,center=[width/2,height/2];
  function view(){
    const w=(width+2*pad)/zoom,h=(height+2*pad)/zoom;
    svg.setAttribute('viewBox',[center[0]-w/2,center[1]-h/2,w,h].join(' '));
  }
  function reset(){zoom=1;center=[width/2,height/2];view();}
  $('zoom-in').onclick=()=>{zoom=Math.min(64,zoom*2);view();};
  $('zoom-out').onclick=()=>{zoom=Math.max(1,zoom/2);if(zoom===1)reset();else view();};
  $('zoom-reset').onclick=reset;

  for(const [i,ring] of rings.entries()){
    if(!ring) continue;
    const row=result.analysis.results[i],shape=make('polygon'),title=make('title');
    shape.setAttribute('points',ring.map(([x,y])=>(x-left)+','+(top-y)).join(' '));
    const matrix=result.review.checks;
    const state=matrix?parcelState(matrix,i):reviewState(row);
    shape.setAttribute('fill',({pass:'#167865',fail:'#b03242',verify:'#dc7921',missing:'#e6bb21',incomplete:'#26354a'})[state]);
    title.textContent='صف '+(i+1)+' · '+(matrix?verdicts[state]:stateLabels[state]);
    shape.append(title);
    shape.onclick=()=>{
      const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
      center=[(Math.min(...xs)+Math.max(...xs))/2-left,top-(Math.min(...ys)+Math.max(...ys))/2];
      zoom=Math.max(2,zoom);view();
      $('verdict').value='';$('row-number').value=String(i+1);
      $('row-number').dispatchEvent(new Event('input'));
      $('row-total').scrollIntoView({block:'center'});
    };
    svg.append(shape);
  }
  for(const points of result.review.auxiliary?.paths||[]){
    const line=make('polyline');
    line.setAttribute('points',points.map(([x,y])=>(x-left)+','+(top-y)).join(' '));
    svg.append(line);
  }
  reset();container.append(svg);
}

// Minimal uncompressed OOXML package. Text cells never become spreadsheet formulas.
function zipParts(parts){
  const encoder=new TextEncoder(),blocks=[],directory=[];
  const pack=(...fields)=>new Uint8Array(fields.flatMap(([n,k])=>Array.from({length:k},(_,i)=>(n>>>(8*i))&255)));
  let offset=0;
  for(const [name,text] of Object.entries(parts)){
    const data=encoder.encode(text),key=encoder.encode(name);
    let crc=0xffffffff;
    for(const b of data){
      crc^=b;
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const header=pack([20,2],[0,2],[0,2],[0,2],[33,2],[~crc,4],[data.length,4],[data.length,4],[key.length,2],[0,2]);
    blocks.push(pack([0x04034b50,4]),header,key,data);
    directory.push(pack([0x02014b50,4],[20,2]),header,pack([0,2],[0,2],[0,2],[0,4],[offset,4]),key);
    offset+=30+key.length+data.length;
  }
  const count=Object.keys(parts).length;
  return new Blob([...blocks,...directory,pack([0x06054b50,4],[0,4],[count,2],[count,2],
    [directory.reduce((n,d)=>n+d.length,0),4],[offset,4],[0,2])],
    {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

export function workbook(result,metadata,checks){
  const esc=x=>String(x??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/gu,'')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const a=result.analysis;

  const tables=[
    ['المراجعة',[['البند','القيمة'],...metadata,...checks.map(c=>[c.name,c.note])]],
    ['القطع',[['صف الفحص','المساحة م²','الحد م²','النقص م²','النتيجة','التفصيل','المرجع','خارج الموقع م²','تداخل الطرق م²','تلامس الطرق م'],
      ...a.results.map(r=>[r.feature_index+1,r.area_m2??r.measured_area_m2,a.min_area_m2,r.deficit_m2,
        stateLabels[reviewState(r)],r.status==='needs_review'?describeReview(r) :'',a.rule_reference,
        result.review?.context?.rows?.[r.feature_index]?.outside,
        result.review?.context?.rows?.[r.feature_index]?.road_overlap,
        result.review?.context?.rows?.[r.feature_index]?.road_contact])]],
    ['التعارضات',[['الصف','الصف الآخر','العلاقة'],
      ...a.results.flatMap(r=>(r.conflicts||[]).filter(c=>r.feature_index<c.feature_index)
        .map(c=>[r.feature_index+1,c.feature_index+1,conflictText(c)]))]]
  ];
  const m=result.review?.checks;
  if(m){
    tables[0][1].push(['مؤشرات الأحكام',ruleSummary(m)]);
    tables.push(['تطبيق الاشتراطات',[['صف الفحص','معرف البند','الاشتراط','المطلوب','المرصود','الوحدة','الحكم','الدليل أو السبب','القسم','الصفحة','المصدر'],
      ...m.rows.flatMap((row,i)=>row.map(x=>{
        const r=m.rules[x.id];
        return [i+1,x.id,provisionNames[r.key],requiredText(r),typeof x.value==='boolean'?recorded(x,r):x.value,
          r.unit,verdicts[x.state],ruleNote(x,r),r.section,r.page,r.source];
      }))]]);
  }
  const base='http://schemas.openxmlformats.org/',ns=base+'spreadsheetml/2006/main',
        rel=base+'officeDocument/2006/relationships',mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const relations=links=>'<Relationships xmlns="'+base+'package/2006/relationships">'+links.map(([type,target],i)=>
    '<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
  const files={
    '[Content_Types].xml':'<Types xmlns="'+base+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="'+mime+'sheet.main+xml"/>'+
      tables.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="'+mime+'worksheet+xml"/>').join('')+'</Types>',
    '_rels/.rels':relations([['officeDocument','xl/workbook.xml']]),
    'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+tables.map(([name],i)=>
      '<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
    'xl/_rels/workbook.xml.rels':relations(tables.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']))
  };
  tables.forEach(([,rows],i)=>{
    files['xl/worksheets/sheet'+(i+1)+'.xml']='<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>'+
      rows[0].map((_,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+(i===0&&j===1?95:j===5?60:24)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+
      rows.map((row,n)=>'<row r="'+(n+1)+'">'+row.map(x=>Number.isFinite(x)?'<c><v>'+x+'</v></c>':'<c t="inlineStr"><is><t>'+esc(x)+'</t></is></c>').join('')+'</row>').join('')+
      '</sheetData><autoFilter ref="A1:'+String.fromCharCode(64+rows[0].length)+rows.length+'"/></worksheet>';
  });
  return zipParts(files);
}

function setupReport(doc,$){
  let agents=null;
  const selector=$('profile');
  for(const [id,p] of Object.entries(profiles)){
    const option=doc.createElement('option');
    option.value=id;option.disabled=p.review;
    option.textContent=p.label+(p.review?' · معلّق للتحقق':' · '+p.minimum+' م²');
    selector.append(option);
  }
  function update(){
    const rule=profiles[selector.value];
    if($('sheet-panel')){
      $('sheet-panel').hidden=!rule;$('sheet-file').value='';$('sheet-export').checked=false;
    }
    $('scope-label').hidden=!rule;
    $('in-scope').required=!!rule;
    $('in-scope').checked=false;
    $('confirmed').checked=false;
    for(const id of ['min','reference']) $(id).readOnly=!!rule;
    $('min').value=rule?String(rule.minimum):'';
    $('reference').value=rule?selector.value:'';
    $('basis').textContent=referenceText(rule?{...rule,id:selector.value}:null);
  }
  selector.addEventListener('change',update);
  function prepare(body){
    const code=selector.value;
    if(code&&(!profiles[code]||profiles[code].review||!$('in-scope').checked||!$('parcels').checked))
      throw new Error('أكّد نطاق الدليل ونوع الطبقة لتطبيق فئة القطع.');
    const site=$('site-layer').value.trim(),road=$('road-layer').value.trim();
    const names=[site,road,body.get('parcel_layer')].filter(Boolean).map(n=>n.toLowerCase());
    if((site||road)&&(!/\.dxf$/i.test(body.get('file').name)||new Set(names).size!==names.length||
      names.some(n=>/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(n))))
      throw new Error('استخدم ملف DXF وأسماء طبقات مستقلة وواضحة للموقع والطرق والقطع.');
    if(site)body.set('site_layer',site);
    if(road)body.set('road_layer',road);
    if(road&&$('roads-complete')?.checked)body.set('roads_complete','true');
    if(code&&$('sheet-export')?.checked)body.set('export_sheet','true');
    body.set('rule_matrix','2');
    body.set('review_v2','true');body.set('profile',code);
    body.set('scope_confirmed',String($('in-scope').checked));
    body.set('parcel_confirmed',String($('parcels').checked));
  }
  function discard(){
    if($('sheet-save')){$('sheet-save').hidden=true;$('sheet-save').onclick=null;}
    agents?.dispose();agents=null;
    if($('matrix')){$('matrix').hidden=true;$('rates').textContent='';}
    $('evidence').hidden=true;
    for(const id of ['checks','plot','confidence','citation','advice'])$(id).replaceChildren();
    for(const id of ['zoom-in','zoom-out','zoom-reset','excel','pdf']) $(id).onclick=null;
  }
  function render(result,body){
    const v=result.review,a=result.analysis,checks=audit(result);
    if($('sheet-save')&&body.get('export_sheet')==='true'&&safeBlankSheet(v.parcel_sheet)){
      const button=$('sheet-save');button.hidden=false;
      button.onclick=()=>{
        const link=doc.createElement('a');
        const url=URL.createObjectURL(new Blob(['\ufeff',v.parcel_sheet],{type:'text/csv;charset=utf-8'}));
        link.href=url;link.download='Masar-parcels.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      };
    }
    const when=new Date().toISOString();
    if(v.checks){
      $('matrix').hidden=false;
      $('rates').textContent=ruleSummary(v.checks);
    }
    if($('legend'))$('legend').textContent=v.checks?'أسوأ حالة للبنود المفحوصة · أحمر مخالفة · داكن غير مكتمل · برتقالي للتحقق · أصفر نقص أدلة · أخضر اجتياز البنود المحسومة دون معلّقات':'فحص المساحة · أخضر مطابق للحد · أحمر أقل من الحد · برتقالي للمراجعة · أصفر نقص بيانات · داكن غير مكتمل';
    const citation=referenceText(v.rule)+(v.context?
      ' · الموقع '+(body.get('site_layer')||'غير محدد')+' · الطرق '+(body.get('road_layer')||'غير محددة')+
      (v.context.status==='checked'?' · التلامس لا يثبت صلاحية المدخل.':' · لم يكتمل التحقق من الطبقات المرجعية.'):' لم تُطلب مقارنة بطبقات الموقع والطرق.')+
      (v.auxiliary?' معاينة تقريبية لعناصر مساعدة خارج الحكم'+(v.auxiliary.partial?' (جزئية).':'.'):'');
    const source=body.get('file').name;
    $('citation').textContent=citation;
    const warnings=checks.filter(c=>!c.ok).length;
    $('confidence').textContent=(v.checks?'فحص أولي لبنود القطع · ':'فحص أولي للمساحة فقط · ')+kindLabel[v.kind]+' بحسب اسم الطبقة · '+result.reader+
      ' · '+when+' · '+(warnings?warnings+' من 10 فحوص آلية تتطلب الانتباه':'اجتازت البيانات الفحوص العشرة ضمن النطاق المحدد');
    for(const c of checks){
      const item=doc.createElement('li');
      item.textContent=c.name+' — '+c.note;item.dataset.ok=String(c.ok);$('checks').append(item);
    }
    const advice=[];
    if(v.checks?.summary.counts.fail)advice.push('راجع صفوف المخالفات في تفاصيل البنود، حتى عند اجتياز حد المساحة.');
    if(v.checks?.summary.counts.missing)advice.push('استكمل أدلة البنود المعلقة قبل تفسير نسبة الالتزام.');
    if(v.context?.status==='incomplete')advice.push('تحقق من إغلاق الطبقات المرجعية ونوع عناصرها وعددها.');
    if(!v.unit_hint) advice.push('اضبط وحدة الإدراج في الملف قبل إعادة الفحص.');
    if(!v.parcel_confirmed||!['parcel','unknown'].includes(v.kind)) advice.push('تحقق من طبقة حدود القطع.');
    if(a.counts.fail) advice.push('راجع أبعاد القطع الأقل من الحد ومقدار النقص قبل إعادة توزيع المساحات.');
    if(a.counts.needs_review) advice.push('راجع صفوف التعارض أو النقص على الرسم الأصلي.');
    if(v.gaps?.count) advice.push('طابق الفراغات مع حدود الطرق والخدمات قبل اعتبارها أخطاء.');
    $('advice').textContent=advice.join(' ')||'استكمل تدقيق بقية الاشتراطات قبل أي اعتماد.';
    drawPlan(doc,$,result);
    agents=bindAgents($,doc,result,checks);
    $('pdf').onclick=()=>{
      $('all-rows').click();$('zoom-reset').click();
      const folded=[...$('rows').querySelectorAll('details:not([open])')];
      folded.forEach(d=>d.open=true);
      window.print();
      folded.forEach(d=>d.open=false);
    };
    $('excel').onclick=()=>{
      const meta=[['النطاق',v.checks?'فحص بنود القطع المدعومة':'فحص مساحة أولي فقط'],['الملف',source],['الطبقة',result.selected_layer],
        ['وحدة بالمتر',Number(body.get('meters_per_unit'))],['الوقت UTC',when],['القارئ',result.reader],
        ['الدليل',citation],['مرجع الفحص',a.rule_reference],['إجمالي الفحص',$('summary').textContent],
        ['تفاصيل الفحص',$('scope').textContent],['التوصيات',$('advice').textContent]];
      const link=doc.createElement('a'),url=URL.createObjectURL(workbook(result,[...meta,...agents.notes],checks));
      link.href=url;link.download='Masar-review.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    $('evidence').hidden=false;
  }
  return {update,prepare,discard,render};
}


export async function readCatalog(file){
  if(!file||file.size>6000000)throw new Error('اختر ملف الفهرس المعتمد لهذه النسخة.');
  const data=await file.arrayBuffer();
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  if(hex!=='dbabea9aa24b9572a3be54a85023ba24c92c9afa02c24e21d13211fe7dcfba1b')
    throw new Error('الملف لا يطابق نسخة الفهرس المرتبطة بهذه القواعد. لم يتم استيراده.');
  const catalog=JSON.parse(new TextDecoder().decode(data));
  const cases=new Map(catalog.tables.conditions.map(c=>[c.case_id,c.condition]));
  const logic=new Map(catalog.tables.logic.map(x=>[x.rule_id,x]));
  return catalog.tables.rules.map(r=>({...r,logic:logic.get(r.rule_id),guards:r.case_ids.map(id=>cases.get(id)).filter(Boolean)}));
}

// Additional comparisons on individual verified catalog cards. These remain
// separate from geometric coverage because their measurements are user supplied.
export function numericEligible(r){
  const logic=r.logic;
  if(!r.binding||logic?.mode!=='TEST'||logic.rule_id!==r.rule_id||logic.route!==r.route||
    r.case_ids?.length||r.exceptions||logic.numeric_guards?.length||logic.exception_gate||
    r.formula||r.notes||!r.unit||!['>=','<=','>','=','BETWEEN'].includes(r.operator))return false;
  if(Array.isArray(r.value))return ['=','BETWEEN'].includes(r.operator)&&r.value.every(Number.isFinite)&&
    (r.operator==='='?r.value.length>0:r.value.length===2&&r.min_inclusive&&r.max_inclusive);
  return r.operator!=='BETWEEN'&&Number.isFinite(r.value);
}
export function numericDecision(r,raw,route,confirmed){
  if(!numericEligible(r)||!confirmed||!['MP','FP'].includes(route)||
    !['ALL',route].includes(r.route))return 'verify';
  const text=String(raw).trim().replace(/[٠-٩۰-۹]/gu,d=>String(d.charCodeAt(0)&15)).replace('٫','.');
  if(!text)return 'missing';
  if(!/^\d+(?:\.\d+)?$/.test(text))return 'verify';
  const n=Number(text),target=r.value;
  if(!Number.isFinite(n)||n>1e9||(r.unit==='عدد'&&!Number.isSafeInteger(n))||(r.unit==='%'&&n>100))return 'verify';
  const pass=r.operator==='BETWEEN'?n>=target[0]&&n<=target[1]:
    r.operator==='='?(Array.isArray(target)?target.includes(n):n===target):
    r.operator==='>='?n>=target:r.operator==='>'?n>target:n<=target;
  return pass?'pass':'fail';
}
function comparisonCard(doc,card,r,route){
  const box=doc.createElement('fieldset'),legend=doc.createElement('legend');
  legend.textContent='اختبار قياس يدوي مستقل عن نسب المخطط';
  box.className='policy';box.append(legend);
  const label=doc.createElement('label'),value=doc.createElement('input'),confirm=doc.createElement('input');
  label.textContent='القياس بوحدة '+r.unit;
  value.inputMode='decimal';value.maxLength=24;value.autocomplete='off';label.append(value);box.append(label);
  confirm.type='checkbox';
  const scope=doc.createElement('label');
  scope.append(confirm);
  scope.append(' راجعت شرط الانطباق ووحدة القياس ولا يوجد استثناء معلوم.');
  box.append(scope);
  const outcome=doc.createElement('p');
  outcome.setAttribute('role','status');
  const refresh=()=>{
    const state=numericDecision(r,value.value,route,confirm.checked);
    outcome.textContent=state==='verify'?'تحقق من القياس والنطاق قبل المقارنة.':state==='missing'?'أدخل القياس.':
      verdicts[state]+' حسب القيمة المدخلة فقط · '+r.rule_id+' · ص '+r.page_pdf;
  };
  value.oninput=()=>{confirm.checked=false;refresh();};confirm.onchange=refresh;
  box.append(outcome);card.append(box);
}

export function searchRules(rows,query,route,binding){
  const clean=s=>s.toLowerCase().replace(/[أإآ]/gu,'ا').replace(/[ً-ْـ]/gu,'').replace(/[٠-٩]/gu,n=>String(n.charCodeAt(0)-1632));
  const words=clean(query.trim()).split(/\s+/);
  return rows.filter(r=>{
    if(binding&&!r.binding||route&&r.route!==route&&r.route!=='ALL')return false;
    const key=clean([r.rule_id,r.description,r.category,r.subcategory,r.source_text,r.section].join(' '));
    return words.every(w=>key.includes(w));
  });
}
function bindCatalog(doc){
  const $=id=>doc.getElementById(id),list=$('catalog-items');
  let rows=[],page=0,version=0;
  function show(){
    let filtered=searchRules(rows,$('catalog-query').value,$('catalog-route').value,$('binding-only').checked);
    if($('numeric-only').checked) filtered=filtered.filter(numericEligible);
    const start=page*10;
    list.replaceChildren();
    $('catalog-total').textContent=rows.length?(filtered.length?'البنود '+(start+1)+' إلى '+Math.min(start+10,filtered.length)+' من '+filtered.length:'لا توجد نتائج'):'';
    $('previous').disabled=!page;$('next').disabled=start+10>=filtered.length;
    for(const r of filtered.slice(start,start+10)){
      const card=doc.createElement('details'),title=doc.createElement('summary');
      title.textContent=[r.rule_id,r.subcategory,r.description,r.force,'ص '+r.page_pdf].join(' · ');
      card.append(title);
      for(const line of [r.source_text,r.applies_when,r.exceptions,...r.guards,r.required_data,r.source_id]){
        if(!line)continue;
        const p=doc.createElement('p');p.textContent=line;card.append(p);
      }
      if(profiles[r.rule_id]&&!profiles[r.rule_id].review){
        const use=doc.createElement('button');use.type='button';use.textContent='استخدام فئة المساحة للفحص';
        use.onclick=()=>{
          const select=$('profile');select.value=r.rule_id;
          select.dispatchEvent(new Event('input',{bubbles:true}));
          select.dispatchEvent(new Event('change',{bubbles:true}));
          select.focus();
        };
        card.append(use);
      }
      if(numericEligible(r)&&$('catalog-route').value)comparisonCard(doc,card,r,$('catalog-route').value);
      list.append(card);
    }
  }
  function clear(){
    version++;rows=[];page=0;$('catalog-file').value='';$('catalog-query').value='';
    $('catalog-route').value='';$('binding-only').checked=false;$('numeric-only').checked=false;show();
  }
  $('catalog-file').onchange=async()=>{
    const file=$('catalog-file').files[0];clear();const id=version;
    if(!file)return;
    try{const loaded=await readCatalog(file);if(id===version){rows=loaded;show();}}
    catch(e){if(id===version)$('catalog-total').textContent=e.message;}
  };
  $('remove-catalog').onclick=clear;
  $('clear').addEventListener('click',clear);
  $('previous').onclick=()=>{if(page>0){page--;show();}};
  $('next').onclick=()=>{page++;show();};
  for(const key of ['catalog-query','catalog-route','binding-only','numeric-only'])$(key).oninput=()=>{page=0;show();};
}
export const parcelRules={
  "RYD-0935": {"profile": "common", "key": "road_edges", "op": ">=", "target": 1, "unit": "عدد", "page": 86, "section": "3.2.7 ب", "source": "S086-01", "cases": []},
  "RYD-0941": {"profile": "common", "key": "rear_sides", "op": "=", "target": 1, "unit": "عدد", "page": 86, "section": "3.2.7 ب", "source": "S086-05", "cases": []},
  "RYD-0942": {"profile": "common", "key": "inner_many", "op": "REQUIRED", "target": true, "unit": null, "page": 86, "section": "3.2.7 ب", "source": "S086-06", "cases": []},
  "RYD-0943": {"profile": "common", "key": "inner_triangle", "op": "REQUIRED", "target": true, "unit": null, "page": 86, "section": "3.2.7 ب", "source": "S086-07", "cases": []},
  "RYD-0948": {"profile": "common", "key": "rectangle", "op": "REQUIRED", "target": true, "unit": null, "page": 87, "section": "3.2.7 ب", "source": "S087-01", "cases": ["EX-18"]},
  "RYD-0949": {"profile": "common", "key": "angle_max", "op": "<=", "target": 120, "unit": "°", "page": 87, "section": "3.2.7 ب", "source": "S087-02", "cases": ["EX-18", "CF-25"]},
  "RYD-0950": {"profile": "common", "key": "angle_min", "op": ">=", "target": 60, "unit": "°", "page": 87, "section": "3.2.7 ب", "source": "S087-03", "cases": ["EX-18", "CF-25"]},
  "RYD-0951": {"profile": "common", "key": "entrances", "op": ">=", "target": 1, "unit": "عدد", "page": 87, "section": "3.2.7 ب", "source": "S087-04", "cases": []},
  "RYD-0952": {"profile": "common", "key": "collector_direct", "op": "PROHIBITED", "target": false, "unit": null, "page": 87, "section": "3.2.7 ب", "source": "S087-05", "cases": []},
  "RYD-0953": {"profile": "common", "key": "junction_direct", "op": "PROHIBITED", "target": false, "unit": null, "page": 87, "section": "3.2.7 ب", "source": "S087-06", "cases": []},
  "RYD-0975": {"profile": "RYD-0975", "key": "plot_area", "op": ">=", "target": 1000, "unit": "م²", "page": 92, "section": "3.2.8", "source": "S092-07", "cases": []},
  "RYD-0976": {"profile": "RYD-0975", "key": "plot_width", "op": ">=", "target": 25, "unit": "م", "page": 92, "section": "3.2.8", "source": "S092-08", "cases": []},
  "RYD-0977": {"profile": "RYD-0975", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-0978": {"profile": "RYD-0975", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-0990": {"profile": "RYD-0990", "key": "plot_area", "op": ">=", "target": 300, "unit": "م²", "page": 92, "section": "3.2.8", "source": "S092-17", "cases": []},
  "RYD-0991": {"profile": "RYD-0990", "key": "plot_width", "op": ">=", "target": 10, "unit": "م", "page": 92, "section": "3.2.8", "source": "S092-18", "cases": []},
  "RYD-0992": {"profile": "RYD-0990", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-0993": {"profile": "RYD-0990", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-0995": {"profile": "RYD-0995", "key": "plot_area", "op": ">=", "target": 300, "unit": "م²", "page": 92, "section": "3.2.8", "source": "S092-20", "cases": []},
  "RYD-0996": {"profile": "RYD-0995", "key": "plot_width", "op": ">=", "target": 12, "unit": "م", "page": 92, "section": "3.2.8", "source": "S092-21", "cases": []},
  "RYD-0997": {"profile": "RYD-0995", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-0998": {"profile": "RYD-0995", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-1000": {"profile": "RYD-1000", "key": "plot_area", "op": ">=", "target": 300, "unit": "م²", "page": 92, "section": "3.2.8", "source": "S092-23", "cases": []},
  "RYD-1001": {"profile": "RYD-1000", "key": "plot_width", "op": ">=", "target": 12.5, "unit": "م", "page": 92, "section": "3.2.8", "source": "S092-24", "cases": []},
  "RYD-1002": {"profile": "RYD-1000", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-1003": {"profile": "RYD-1000", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-1005": {"profile": "RYD-1005", "key": "plot_area", "op": ">=", "target": 300, "unit": "م²", "page": 92, "section": "3.2.8", "source": "S092-26", "cases": []},
  "RYD-1006": {"profile": "RYD-1005", "key": "plot_width", "op": ">=", "target": 15, "unit": "م", "page": 92, "section": "3.2.8", "source": "S092-27", "cases": []},
  "RYD-1007": {"profile": "RYD-1005", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-1008": {"profile": "RYD-1005", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 92, "section": "3.2.8", "source": "S092-09", "cases": []},
  "RYD-1010": {"profile": "RYD-1010", "key": "plot_area", "op": ">=", "target": 400, "unit": "م²", "page": 93, "section": "3.2.8", "source": "S093-02", "cases": []},
  "RYD-1011": {"profile": "RYD-1010", "key": "plot_width", "op": "BETWEEN", "target": [20, 65], "unit": "م", "page": 93, "section": "3.2.8", "source": "S093-03", "cases": []},
  "RYD-1012": {"profile": "RYD-1010", "key": "units", "op": ">=", "target": 3, "unit": "عدد", "page": 93, "section": "3.2.8", "source": "S093-04", "cases": []},
  "RYD-1013": {"profile": "RYD-1010", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 93, "section": "3.2.8", "source": "S093-05", "cases": []},
  "RYD-1014": {"profile": "RYD-1010", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 93, "section": "3.2.8", "source": "S093-05", "cases": []},
  "RYD-1028": {"profile": "RYD-1028", "key": "plot_area", "op": ">=", "target": 400, "unit": "م²", "page": 93, "section": "3.2.8", "source": "S093-15", "cases": []},
  "RYD-1029": {"profile": "RYD-1028", "key": "plot_width", "op": ">=", "target": 15, "unit": "م", "page": 93, "section": "3.2.8", "source": "S093-16", "cases": []},
  "RYD-1030": {"profile": "RYD-1028", "key": "units", "op": "=", "target": 1, "unit": "عدد", "page": 93, "section": "3.2.8", "source": "S093-17", "cases": []},
  "RYD-1031": {"profile": "RYD-1028", "key": "subdivision", "op": "PROHIBITED", "target": false, "unit": null, "page": 93, "section": "3.2.8", "source": "S093-05", "cases": []},
  "RYD-1032": {"profile": "RYD-1028", "key": "partition", "op": "PROHIBITED", "target": false, "unit": null, "page": 93, "section": "3.2.8", "source": "S093-05", "cases": []},
  "RYD-1034": {"profile": "RYD-1034", "key": "plot_area", "op": ">=", "target": 400, "unit": "م²", "page": 93, "section": "3.2.8", "source": "S093-19", "cases": []},
  "RYD-1035": {"profile": "RYD-1034", "key": "plot_width", "op": ">=", "target": 20, "unit": "م", "page": 93, "section": "3.2.8", "source": "S093-20", "cases": []},
  "RYD-1037": {"profile": "RYD-1037", "key": "plot_area", "op": ">=", "target": 600, "unit": "م²", "page": 93, "section": "3.2.8", "source": "S093-22", "cases": []},
  "RYD-1038": {"profile": "RYD-1037", "key": "plot_width", "op": ">=", "target": 20, "unit": "م", "page": 93, "section": "3.2.8", "source": "S093-23", "cases": []},
  "RYD-1040": {"profile": "RYD-1040", "key": "plot_area", "op": ">=", "target": 1600, "unit": "م²", "page": 93, "section": "3.2.8", "source": "S093-25", "cases": []},
  "RYD-1041": {"profile": "RYD-1040", "key": "plot_width", "op": ">=", "target": 40, "unit": "م", "page": 93, "section": "3.2.8", "source": "S093-26", "cases": []}
};
const innerKeys=['inner_many','inner_triangle'];
const expandedKeys=['rear_sides',...innerKeys];
const provisionNames={rear_sides:'عدد الجوانب الخلفية للقطعة غير المنتظمة',inner_many:'المستطيل الداخلي لأكثر من أربعة أضلاع',inner_triangle:'المستطيل الداخلي للمثلث',plot_area:'مساحة القطعة',plot_width:'عرض القطعة',units:'عدد الوحدات',road_edges:'حدود متصلة بالطريق',
  rectangle:'مستطيل أو مربع',angle_min:'أصغر زاوية داخلية',angle_max:'أكبر زاوية داخلية',entrances:'عدد المداخل',
  collector_direct:'مدخل مباشر على طريق تجميعي',junction_direct:'مدخل مباشر عند تقاطع أو إشارة',
  partition:'الفرز',subdivision:'التجزئة'};
const verdicts={pass:'مطابق للبند',fail:'غير مطابق للبند',verify:'يحتاج تحققًا',missing:'دليل ناقص',incomplete:'فحص غير مكتمل',excluded:'مستبعد لعدم الانطباق'};
const reasons={sides:'عدد أضلاع القطعة خارج نطاق البند',inner_conflict:'راجع الحدود أو تعدد الأشكال في طبقة MASAR_INNER',uncertain_turn:'نقطة شبه مستقيمة ضمن 0.05° من الاستقامة. راجع الرأس في ملف الرسم',geometry:'راجع صلاحية الحدود والتعارضات المكانية',scope:'تحقق من الوحدة ونوع الطبقة',
  ambiguous:'بيانات متعارضة أو تسمية ملتبسة',partial:'تلامس جزئي مع الطريق',irregular:'يلزم تحديد الواجهة للقطعة غير المنتظمة',
  reference:'تعذر فحص الطبقة المرجعية',spatial:'تعذر إكمال الفحص المكاني',
  'EX-18':'يطبق فحص الزوايا على الشكل غير المنتظم','CF-25':'تعارض عند الحد بين النص والرسم',regular:'القطعة مستطيلة أو مربعة'};
const declarations=['rear_sides','entrances','units','partition','subdivision','collector_direct','junction_direct'];
function evidenceFor(r){
  if(innerKeys.includes(r.key))return 'فحص شكل المضلع داخل القطعة في طبقة MASAR_INNER';
  if(declarations.includes(r.key))return 'بيان صريح من MASAR_FACTS في DXF';
  if(r.key==='road_edges')return 'أضلاع كاملة متصلة بحرم الطريق';
  if(r.key==='plot_width')return 'أقصر واجهة كاملة لقطعة مستطيلة بعد تأكيد اكتمال الطرق';
  return 'حساب من حدود المضلع';
}
function requiredText(r){
  if(r.op==='REQUIRED')return 'مطلوب';
  if(r.op==='PROHIBITED')return 'ممنوع';
  return (r.op==='BETWEEN'?r.target.join(' – '):r.op+' '+r.target)+' '+r.unit;
}
function recorded(item,r){
  if(item.value==null)return '—';
  if(typeof item.value==='boolean')return item.value?'نعم':'لا';
  return String(item.value)+' '+r.unit;
}
function validDecision(r,item){
  const n=item.value;
  if(n==null)return !['pass','fail'].includes(item.state);
  if(typeof r.target==='boolean'){
    if(typeof n!=='boolean')return false;
  }else if(!Number.isFinite(n)||n<0||(r.unit==='عدد'&&!Number.isSafeInteger(n)))return false;
  if(!['pass','fail'].includes(item.state))return true;
  if(r.cases.includes('CF-25')&&Math.abs(n-r.target)<=1e-7)return false;
  const ok=r.op==='BETWEEN'?n>=r.target[0]&&n<=r.target[1]:r.op==='>='?n>=r.target:r.op==='<='?n<=r.target:n===r.target;
  return ok===(item.state==='pass');
}
// Independent orientation-aware reconstruction for checking backend angle claims.
function checkCorners(ring){
  const turns=[];
  for(let i=0;i<ring.length-1;i++){
    const [a,b]=ring[i===0?ring.length-2:i-1],[x,y]=ring[i],[c,d]=ring[i+1];
    const dot=(x-a)*(c-x)+(y-b)*(d-y),cross=(x-a)*(d-y)-(y-b)*(c-x);
    if(dot>0&&Math.abs(cross)<=Math.abs(dot)*1e-12)continue;
    turns.push(Math.atan2(cross,dot)*180/Math.PI);
  }
  const sign=turns.reduce((n,x)=>n+x,0)>0?1:-1;
  const angles=turns.map(t=>180-t*sign);
  return {sides:angles.length,rectangle:angles.length===4&&angles.every(a=>Math.abs(a-90)<1e-8),
    angle_min:Math.min(...angles),angle_max:Math.max(...angles),
    ambiguous:angles.some(a=>Math.abs(180-a)<=0.05)};
}

export function checkMatrix(result,body,invalid){
  const v=result.review,m=v.checks,profile=body.get('profile');
  if(!profile){if(m)invalid();return;}
  const expanded=body.get('rule_matrix')==='2';
  if(!m||m.version!==(expanded?2:1)||m.profile!==profile||!m.rules||!m.summary?.counts||!Array.isArray(m.rows)||
     m.rows.length!==result.analysis.results.length||m.roads_complete!==Boolean(body.get('road_layer')&&body.get('roads_complete')==='true'))invalid();
  const codes=Object.keys(parcelRules).filter(id=>(expanded||!expandedKeys.includes(parcelRules[id].key))&&['common',profile].includes(parcelRules[id].profile));
  if(codes.length!==Object.keys(m.rules).length)invalid();
  for(const id of codes){
    const r=m.rules[id];
    if(!r||Object.entries(parcelRules[id]).some(([key,value])=>JSON.stringify(r[key])!==JSON.stringify(value)))invalid();
  }
  const count={pass:0,fail:0,verify:0,incomplete:0,missing:0,excluded:0};
  for(const [i,row] of m.rows.entries()){
    if(!Array.isArray(row)||row.length!==codes.length||new Set(row.map(x=>x?.id)).size!==codes.length)invalid();
    const a=result.analysis.results[i],ring=v.rings[i],ctx=v.context?.rows?.[i];
    const shape=ring?checkCorners(ring):null;
    for(const item of row){
      if(!item||!codes.includes(item.id)||!Object.hasOwn(count,item.state)||!validDecision(m.rules[item.id],item))invalid();
      const r=m.rules[item.id];
      const fromSheet=item.declaration_source==='sheet'||item.declaration_source==='cad_and_sheet';
      if(item.declaration_source!==undefined&&(!fromSheet||!declarations.includes(r.key)||!body.get('parcel_sheet')||item.feature_index!==i))invalid();
      if(item.handles!==undefined&&(
        result.reader!=='dxf'||(!declarations.includes(r.key)&&!innerKeys.includes(r.key))||!Array.isArray(item.handles)||
        !item.handles.length||item.handles.length>4||
        item.handles.some(h=>typeof h!=='string'||!/^[0-9A-F]{1,16}$/.test(h))))invalid();
      const extra=expandedKeys.includes(r.key);
      const applies=shape&&!shape.ambiguous&&(r.key==='rear_sides'?!shape.rectangle:
        r.key==='inner_many'?shape.sides>4:shape.sides===3);
      if(item.state==='excluded'){
        if(!shape||shape.ambiguous)invalid();
        if(extra){
          if(applies||item.value!==null||item.reason!==(r.key==='rear_sides'?'regular':'sides'))invalid();
        }else if(r.key==='rectangle'){
          if(shape.rectangle||item.reason!=='EX-18')invalid();
        }else if(!['angle_min','angle_max'].includes(r.key)||!shape.rectangle||item.reason!=='regular')invalid();
      }
      if(['pass','fail'].includes(item.state)){
        if(!v.unit_hint||!v.parcel_confirmed||!['parcel','unknown'].includes(v.kind)||!ring||
           !result.analysis.relationships.complete||a.issues?.length||ctx?.outside||ctx?.road_overlap||v.context?.status==='incomplete')invalid();
        if(extra&&(!applies||(result.reader!=='dxf'&&!fromSheet)||(innerKeys.includes(r.key)&&item.handles?.length!==1)))invalid();
        if(shape.ambiguous&&['angle_min','angle_max','rectangle','road_edges','plot_width'].includes(r.key))invalid();
        if(r.key==='rectangle'&&(!shape.rectangle||item.value!==true))invalid();
        if(['angle_min','angle_max'].includes(r.key)&&(shape.rectangle||Math.abs(item.value-shape[r.key])>1e-7))invalid();
        if(r.key==='plot_width'&&!shape.rectangle)invalid();
        if(r.key==='plot_area'&&Math.abs(item.value-checkArea(ring))>Math.max(1e-7,item.value*1e-8))invalid();
        if(r.key==='plot_width'&&(!m.roads_complete||!ctx||ctx.partial_edge||ctx.shortest_edge!==item.value))invalid();
        if(r.key==='road_edges'&&(!ctx||ctx.partial_edge||ctx.full_edges!==item.value||(!item.value&&!m.roads_complete)))invalid();
        if(declarations.includes(r.key)&&result.reader!=='dxf'&&!fromSheet)invalid();
      }
      count[item.state]++;
    }
  }
  const decided=count.pass+count.fail,applicable=m.rows.length*codes.length-count.excluded;
  const s=m.summary;
  if(Object.keys(count).some(k=>count[k]!==s.counts[k])||s.decided!==decided||s.applicable!==applicable)invalid();
  for(const [ratio,n,d] of [[s.compliance,count.pass,decided],[s.coverage,decided,applicable]]){
    if(d?(!Number.isFinite(ratio)||Math.abs(ratio-100*n/d)>0.005001):ratio!==null)invalid();
  }
}
function rate(n){return n===null?'غير محسوبة':n+'%';}
export function ruleSummary(m){
  const s=m.summary,n=s.counts;
  return 'الالتزام بين الأحكام المحسومة '+rate(s.compliance)+' ('+n.pass+' من '+s.decided+') · تغطية الفحص '+rate(s.coverage)+
    ' ('+s.decided+' من '+s.applicable+') · مخالفات '+n.fail+' · نقص أدلة '+n.missing+' · للتحقق '+n.verify+
    ' · غير مكتملة '+n.incomplete+' · مستبعدة '+n.excluded;
}
function parcelState(m,i){
  const row=m.rows[i];
  return ['fail','incomplete','verify','missing','pass'].find(k=>row.some(x=>x.state===k))||'verify';
}
function ruleNote(x,r){
  const note=(x.declaration_source? (x.declaration_source==="sheet"?"إفادة من الجدول":"إفادة من الرسم والجدول")+(x.state==="verify"?" · راجع التعارض":""):"")||reasons[x.reason]||((x.state==='missing'||x.state==='verify')?'يلزم '+evidenceFor(r):evidenceFor(r));
  return x.handles?.length?note+' · معرّفات عناصر DXF (حتى 4) '+x.handles.map(h=>'#'+h).join('، '):note;
}
function appendProvisions(doc,cell,m,i){
  const panel=doc.createElement('details'),title=doc.createElement('summary');
  const row=m.rows[i],fail=row.filter(x=>x.state==='fail').length,open=row.filter(x=>['verify','missing','incomplete'].includes(x.state)).length;
  title.textContent='تفاصيل البنود · مخالفات '+fail+' · معلّقة '+open;
  panel.append(title);
  const details=doc.createElement('div');
  for(const x of row){
    const r=m.rules[x.id],p=doc.createElement('p');
    p.dataset.rule=x.state;
    p.textContent=provisionNames[r.key]+' · '+verdicts[x.state]+' · المطلوب '+requiredText(r)+' · المرصود '+recorded(x,r)+
      ' · '+ruleNote(x,r)+' · '+x.id+' · ص '+r.page+' · '+r.source;
    details.append(p);
  }
  panel.append(details);cell.append(panel);
}

if(typeof document!=='undefined'){
  bindReview(document,window.location);
  bindCatalog(document);
}

// Each reviewer has a fresh, local session. Only aggregate facts are provided.
// Model votes are advisory and never modify areas, geometry or compliance counts.
const roles=[
 ['Rule provenance','Flag if no scoped catalog rule is linked.'],
 ['Parcel identity','Flag if the layer is not identified as parcel or parcel confirmation is false.'],
 ['Drawing scale','Flag a missing unit hint.'],
 ['Extraction coverage','Flag excluded elements or separate line segments.'],
 ['Geometry validation','Flag when evaluated polygons are fewer than the submitted polygons.'],
 ['Topology','Flag conflicts, failed spatial checks or a failed reference comparison.'],
 ['Enclosed spaces','Flag missing gap checks or interior voids.'],
 ['Independent measurement','Flag if the measured area sample differs from the recomputed area or coverage is partial.'],
 ['Area conformity','Flag if any parcels fall below the minimum or require manual review.'],
 ['Map completeness','Flag any missing mapped polygons.']
];
export async function runReviewers(model,result,signal,onVote){
  const options={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
  if(!model?.availability||await model.availability(options)!=='available')
    throw new Error('لا يوجد نموذج محلي جاهز في هذا المتصفح. لم يُرسل شيء ولم يبدأ تنزيل.');
  const {analysis:a,review:v,geometry_review:g}=result;
  const sample=a.results.findIndex((r,i)=>r.area_m2!=null&&v.rings[i]);
  const facts=[
    {scopedRule:!!v.rule},
    {layerKind:v.kind,confirmed:v.parcel_confirmed},
    {unitHint:v.unit_hint},
    {excluded:Object.values(g.excluded).reduce((n,k)=>n+k,0),lines:g.line_count,skipped:result.skipped_polylines},
    {evaluated:a.relationships.evaluated_features.length,submitted:a.results.length},
    {conflictedRows:a.results.filter(r=>r.conflicts?.length).length,complete:a.relationships.complete,
      reference:v.context?.status||'not requested',referenceConcerns:v.context?.rows?.filter(c=>c.outside||c.road_overlap||c.road_contact===0).length||0},
    {voids:v.gaps?.count??null},
    {area:sample<0?null:a.results[sample].area_m2,recomputed:sample<0?null:checkArea(v.rings[sample]),
     partial:a.results.some((r,i)=>r.area_m2==null||!v.rings[i])},
    {below:a.counts.fail,manual:a.counts.needs_review},
    {missing:v.rings.filter(x=>!x).length}
  ];
  for(const [i,[name,task]] of roles.entries()){
    if(signal.aborted)return;
    let session,vote='UNAVAILABLE';
    try{
      const deadline=AbortSignal.any([signal,AbortSignal.timeout(30000)]);
      session=await model.create({...options,signal:deadline});
      const answer=await session.prompt('Role: '+name+'. '+task+
        ' Return only FLAG for a concern, CLEAR for no concern, or UNKNOWN if insufficient evidence. Facts: '+JSON.stringify(facts[i]),
        {signal:deadline});
      const token=answer.trim().toUpperCase();
      if(['FLAG','CLEAR','UNKNOWN'].includes(token))vote=token;
    }catch{vote='UNAVAILABLE';}
    finally{session?.destroy?.();}
    if(signal.aborted)return;
    onVote(i,vote);
  }
}

function bindAgents($,doc,result,checks){
  const run=$('run-agents'),stop=$('stop-agents'),status=$('agent-status'),list=$('agent-list');
  let controller;
  const notes=[];
  const abort=()=>{
    controller?.abort();controller=null;
    run.disabled=false;stop.hidden=true;
  };
  stop.onclick=()=>{abort();status.textContent='توقفت المراجعة. النتائج الظاهرة جزئية.';};
  run.onclick=async()=>{
    if(controller)return;
    const current=new AbortController();
    controller=current;notes.length=0;list.replaceChildren();
    run.disabled=true;stop.hidden=false;
    status.textContent='التحقق من توفر النموذج محليًا…';
    let done=0,different=0;
    try{
      await runReviewers(globalThis.LanguageModel,result,current.signal,(i,vote)=>{
        if(current!==controller)return;
        const decided=vote==='FLAG'||vote==='CLEAR';
        const conflict=decided&&((vote==='CLEAR')!==checks[i].ok);
        if(decided)done++;
        if(conflict)different++;
        const note=({FLAG:'يتطلب انتباهًا',CLEAR:'لا ملاحظة ضمن النطاق',UNKNOWN:'دليل غير كافٍ',UNAVAILABLE:'تعذر الحصول على رأي صالح'})[vote]+
          (conflict?' · يختلف عن الفحص البرمجي، راجع الأدلة':'');
        const item=doc.createElement('li');
        item.textContent=checks[i].name+' — '+note;list.append(item);
        notes.push(['رأي محلي · '+checks[i].name,note]);
        status.textContent='نُفّذ '+(i+1)+' من 10 · آراء محددة '+done+' · اختلافات '+different;
      });
    }catch{if(controller===current)status.textContent='النموذج المحلي غير جاهز في هذا المتصفح. لم تبدأ مراجعة الوكلاء.';}
    finally{if(controller===current)abort();}
  };
  return {notes,dispose(){abort();run.onclick=null;stop.onclick=null;status.textContent='';list.replaceChildren();}};
}
