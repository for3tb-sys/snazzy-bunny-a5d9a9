export function apiOrigin(location) {
  // Only the known Render origin or loopback development origin is accepted.
  return ['localhost','127.0.0.1'].includes(location.hostname)
    ? 'http://127.0.0.1:8000'
    : 'https://planning-ai-backend.onrender.com';
}
export function buildPayload(file, layer, units, minimum, reference) {
  if (!file || !/\.(dxf|dwg)$/i.test(file.name)) throw new Error('اختر ملف DWG أو DXF');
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
  if (!result.analysis || !Array.isArray(result.analysis.results) || !result.analysis.counts) throw new Error('استجابة غير متوقعة من الخادم');
  return result;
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
        for(const val of [row.feature_index+1,row.area_m2==null?'—':Number(row.area_m2).toFixed(2),labels[row.status]||'غير محدد',row.deficit_m2==null?'—':Number(row.deficit_m2).toFixed(2)]){
          const td=document.createElement('td');td.textContent=String(val);tr.append(td);}
        $('rows').append(tr);}
      $('results').hidden=false;$('status').textContent='اكتمل الفحص الأولي.';
    } catch(error){$('status').textContent=error.name==='TimeoutError'?'انتهت مهلة الخادم. حاول مرة أخرى.':error.message;}
    finally{button.disabled=false;$('access').value='';}
  });
}
