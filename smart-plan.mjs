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
  geometrySummary(result.geometry_review);
  return result;
}
function siteLayer(name) {
  const layer=name.toLowerCase().replace(/[\s_-]+/gu,'');
  return /site(?:boundary|poundary|bndy)|حدودالموقع/u.test(layer);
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

export function bindReview(document,location,send=submitPlan) {
  const $=id=>document.getElementById(id), form=$('cad-form');
  const labels={pass:'مطابق للحد المدخل',fail:'أقل من الحد المدخل',needs_review:'يحتاج مراجعة'};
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
      const match=!verdict || tr.dataset.status===verdict || tr.dataset.kinds.split(' ').includes(verdict);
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
  form.addEventListener('input',event=>{
    if(event.target===$('access')) return;
    if(event.target!==$('confirmed')) $('confirmed').checked=false;
    if(active || !$('results').hidden || !$('layer-panel').hidden) cancel('تغيّرت بيانات الفحص. راجع المدخلات وأعد الفحص.');
  });
  $('cancel').addEventListener('click',()=>cancel('توقف انتظار النتيجة. قد يستمر الخادم في معالجة ملف وصل إليه.'));
  $('clear').addEventListener('click',()=>{
    cancel('مُسحت المدخلات والنتائج من هذه الصفحة.');
    form.reset();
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
      const token=$('access').value;
      $('access').value='';
      const result=await send(apiOrigin(location),token,body,fetch,controller.signal);
      if(active!==controller) return;
      const a=result.analysis, diagnostic=geometrySummary(result.geometry_review);
      $('scope').textContent='الملف '+body.get('file').name+' | الطبقة '+result.selected_layer+
        ' | المقياس '+body.get('meters_per_unit')+' متر لكل وحدة | الحد '+a.min_area_m2+' م² | المرجع '+a.rule_reference+' — '+
        (diagnostic?' '+diagnostic:' عدد الخطوط المركبة المستبعدة '+result.skipped_polylines);
      $('summary').textContent='إجمالي الفحص · مطابق للحد: '+a.counts.pass+' | أقل من الحد: '+a.counts.fail+' | يحتاج مراجعة: '+a.counts.needs_review+contactSummary(a.relationships);
      $('rows').replaceChildren();
      for(const row of a.results){const tr=document.createElement('tr');tr.dataset.status=row.status;
        tr.dataset.number=String(row.feature_index+1);
        tr.dataset.kinds=(row.issues||[]).join(' ');
        for(const val of [row.feature_index+1,formatArea(row.area_m2??row.measured_area_m2,a.min_area_m2),
          row.status==='needs_review'?describeReview(row):labels[row.status],formatArea(row.deficit_m2)]){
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
          tr.append(td);}
        $('rows').append(tr);}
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


if(typeof document!=='undefined') bindReview(document,window.location);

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
