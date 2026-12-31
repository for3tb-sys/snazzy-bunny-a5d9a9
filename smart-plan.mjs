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
  if (!Number.isFinite(Number(units)) || Number(units)<=0 || Number(units)>1000 ||
      !Number.isFinite(Number(minimum)) || Number(minimum)<=0 || Number(minimum)>1e9)
    throw new Error('تحقق من الوحدات والمساحة');
  const body = new FormData();
  body.set('file',file);body.set('parcel_layer',layer.trim());body.set('meters_per_unit',String(units));
  body.set('min_area_m2',String(minimum));body.set('rule_reference',reference.trim());return body;
}
export async function submitPlan(origin, token, body, fetcher=fetch) {
  if (!token.trim()) throw new Error('رمز الدخول مطلوب');
  if (!['https://planning-ai-backend.onrender.com','http://127.0.0.1:8000'].includes(origin))
    throw new Error('عنوان الخادم غير معتمد');
  const res=await fetcher(origin+'/smart-plan/import-cad',{method:'POST',headers:{Authorization:'Bearer '+token.trim()},body,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(150000)});
  if (!res.ok) throw new Error(({401:'رمز الدخول غير صحيح',413:'الملف كبير جدًا',415:'صيغة الملف غير مدعومة',422:'تعذر قراءة الملف أو الطبقة أو المدخلات',503:'الخادم غير جاهز أو المحول غير مفعّل'})[res.status] || 'تعذر إتمام التحليل ('+res.status+')');
  const result=await res.json();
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
  return result;
}
export function formatArea(value, minimum) {
  if (value==null) return '—';
  const rounded=value.toFixed(2);
  if (minimum!=null && (value<minimum)!==(Number(rounded)<minimum)) return String(value);
  return value>0 && rounded==='0.00' ? '< 0.01' : rounded;
}

export function reviewLabel(reason) {
  switch (reason) {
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

if (typeof document!=='undefined') {
  const $=id=>document.getElementById(id), form=$('cad-form');
  const labels={pass:'مطابق للحد المدخل',fail:'أقل من الحد المدخل',needs_review:'يحتاج مراجعة'};
  form.addEventListener('submit',async event=>{
    event.preventDefault(); const button=$('run');button.disabled=true;$('results').hidden=true;
    $('status').textContent='جارٍ الرفع والفحص؛ قد يحتاج الخادم المجاني وقتًا للاستيقاظ.';
    try {
      const body=buildPayload($('file').files[0],$('layer').value,$('unit').value,$('min').value,$('reference').value);
      const result=await submitPlan(apiOrigin(window.location),$('access').value,body);
      const a=result.analysis;$('scope').textContent='فحص المساحة فقط، باستخدام مضلعات LWPOLYLINE المغلقة والمستقيمة والوحدات المدخلة. مستبعد: '+result.skipped_polylines;
      $('summary').textContent='مطابق للحد: '+a.counts.pass+' | أقل من الحد: '+a.counts.fail+' | يحتاج مراجعة: '+a.counts.needs_review;
      $('rows').replaceChildren();
      for(const row of a.results){const tr=document.createElement('tr');tr.dataset.status=row.status;
        for(const val of [row.feature_index+1,formatArea(row.area_m2,a.min_area_m2),
          row.status==='needs_review'?reviewLabel(row.reason):labels[row.status],formatArea(row.deficit_m2)]){
          const td=document.createElement('td');td.dir='auto';if(String(val).startsWith('<'))td.dir='ltr';td.textContent=String(val);tr.append(td);}
        $('rows').append(tr);}
      $('results').hidden=false;$('status').textContent=completionText(result.skipped_polylines,a.counts.needs_review);
    } catch(error){$('status').textContent=error.name==='TimeoutError'?'انتهت مهلة الخادم. حاول مرة أخرى.':error.message;}
    finally{button.disabled=false;$('access').value='';}
  });
}

