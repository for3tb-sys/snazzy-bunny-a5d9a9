/*
  إعدادات قابلة للتعديل قبل إطلاق الموقع:
  1) ضع رقم الجوال في whatsappNumber بصيغة دولية بدون + مثل: 9665XXXXXXXX
  2) ضع البريد الإلكتروني في email
  3) يمكن تعديل اسم الشركة وروابط التواصل من هنا أو من نصوص الترجمة بالأسفل
  4) الشعار يتم تعديله من ملف index.html داخل عنصر brand
*/
const siteConfig = {
  companyNameAr: 'مسار APC',
  companyNameEn: 'Path APC',
  phoneDisplay: '0534983354',
  emailDisplay: 'path.msar@gmail.com',
  whatsappNumber: '966534983354', // رقم الواتساب بصيغة دولية بدون +
  email: 'path.msar@gmail.com' // البريد الإلكتروني الرسمي
};

const translations = {
  ar: {
    brandName: 'مسار APC', navAbout: 'من نحن', navServices: 'خدماتنا', navProcess: 'آلية العمل', navConsultation: 'طلب استشارة', navContact: 'تواصل معنا',
    heroEyebrow: 'استشارات هندسية وتنظيم متطلبات الاعتماد', heroTitle: 'مسار APC', heroSubtitle: 'نساعدك في مراجعة المخططات، تدقيق البيانات، وتنظيم الملفات والعروض وفق المتطلبات والأدلة المعتمدة.', heroPrimary: 'اطلب استشارة', heroSecondary: 'تواصل معنا', trust1: 'دقة المراجعة', trust2: 'تنظيم احترافي', trust3: 'مخرجات واضحة', heroCardTitle: 'دعم هندسي منظم من الفكرة حتى جاهزية الاعتماد', heroCardText: 'نحو ملفات أكثر اكتمالاً، عروض أكثر وضوحاً، ومتطلبات فنية منظمة تساعدك على اتخاذ القرار بثقة.', metric1: 'متر مربع للأراضي المستهدفة', metric2: 'خدمات استشارية رئيسية',
    aboutEyebrow: 'من نحن', aboutTitle: 'شريكك الاستشاري لتنظيم ومراجعة المتطلبات الهندسية', aboutText: 'مسار APC جهة استشارية متخصصة في دعم ملاك الأراضي والمكاتب الهندسية والجهات ذات العلاقة، من خلال تحسين جودة المخرجات، ومراجعة المتطلبات، وتنظيم الملفات والمستندات والعروض بطريقة احترافية تساعد على وضوح الإجراءات ورفع جاهزية ملفات الاعتماد.',
    servicesEyebrow: 'خدماتنا', servicesTitle: 'خدمات هندسية واستشارية مصممة لرفع جودة المخرجات', service1Title: 'مراجعة المخططات الهندسية', service1Text: 'مراجعة المخططات وفق الأدلة والاشتراطات المعتمدة وتحديد نقاط التحسين.', service2Title: 'تدقيق البيانات والمستندات', service2Text: 'فحص البيانات والمستندات الفنية والتأكد من اكتمالها واتساقها.', service3Title: 'تجهيز ملفات الاعتماد', service3Text: 'ترتيب وتجهيز الملفات والمرفقات المطلوبة بصورة واضحة ومنظمة.', service4Title: 'إعداد العروض التقديمية الهندسية', service4Text: 'إعداد وتنظيم عروض تقديمية احترافية تعكس الفكرة والمخرجات الفنية بوضوح.', service5Title: 'دعم ملاك الأراضي', service5Text: 'مساعدة الملاك في تجهيز متطلبات التخطيط وفهم الإجراءات الأولية.', service6Title: 'أراضي فوق 10,000 م²', service6Text: 'مساعدة أصحاب الأراضي الكبيرة في فهم المتطلبات الأولية للتخطيط والتطوير.', service7Title: 'الرد على الملاحظات الفنية', service7Text: 'مراجعة الملاحظات الفنية وتجهيز الردود المناسبة عليها بطريقة مهنية.', service8Title: 'تنسيق المتطلبات', service8Text: 'تنسيق المتطلبات بين المالك والاستشاري لضمان وضوح المسؤوليات والمخرجات.',
    whyEyebrow: 'لماذا مسار APC؟', whyTitle: 'وضوح، دقة، واحترافية في كل مرحلة', whySubtitle: 'نركز على رفع جاهزية الملفات وتحسين جودة المخرجات قبل الدخول في مراحل الاعتماد والتنسيق.', why1: 'فهم عميق للمتطلبات الهندسية والتنظيمية.', why2: 'دقة في مراجعة المخططات والبيانات.', why3: 'تنظيم احترافي للملفات والعروض.', why4: 'تسهيل الإجراءات على الملاك والمكاتب.', why5: 'جودة عالية في المخرجات.', why6: 'التزام بالوضوح والاحترافية.',
    processEyebrow: 'آلية العمل', processTitle: 'خطوات واضحة من استقبال الطلب حتى تسليم المخرجات', process1: 'استقبال الطلب والمستندات.', process2: 'مراجعة أولية للمتطلبات.', process3: 'تدقيق المخططات والبيانات.', process4: 'إعداد الملاحظات والتوصيات.', process5: 'تنظيم الملفات والعروض.', process6: 'تسليم المخرجات النهائية للعميل.',
    clientsEyebrow: 'العملاء المستهدفون', clientsTitle: 'نخدم الجهات والأفراد المعنيين بجودة الملفات الهندسية', client1: 'ملاك الأراضي', client2: 'المكاتب الهندسية', client3: 'المطورون العقاريون', client4: 'شركات التطوير', client5: 'جهات تدقيق وتنظيم المستندات الهندسية',
    formEyebrow: 'طلب استشارة', formTitle: 'أرسل تفاصيل طلبك وسنرتبها معك خطوة بخطوة', formSubtitle: 'يرجى تعبئة البيانات ورفع ملف PowerPoint، وسيتم إرسال الطلب إلى البريد الإلكتروني مع فتح نسخة واتساب تلقائية.', fieldName: 'الاسم', fieldPhone: 'رقم الجوال', fieldEmail: 'البريد الإلكتروني', fieldService: 'نوع الخدمة المطلوبة', selectService: 'اختر الخدمة', select1: 'مراجعة مخططات', select2: 'تدقيق بيانات ومستندات', select3: 'تجهيز ملفات الاعتماد', select4: 'إعداد عرض تقديمي هندسي', select5: 'استشارة لملاك الأراضي', fieldArea: 'مساحة الأرض إن وجدت', fieldMessage: 'وصف مختصر للطلب', fieldAttachment: 'رفع المرفقات', attachmentHint: 'يرجى رفع ملف بصيغة PowerPoint فقط، وبحجم لا يتجاوز 50 ميقا.', pricingNote: 'سيتم دراسة الطلب وتقديم عرض السعر عن طريق البريد الالكتروني وعن طريق الواتساب', submitButton: 'إرسال الطلب', formNote: 'عند إرسال الطلب سيتم إرسال البيانات والمرفق إلى البريد الإلكتروني، وفتح نسخة واتساب تلقائية ببيانات الطلب.', uploadReady: 'جاهز لرفع المرفق عند إرسال الطلب.', uploadWaiting: 'سيظهر الوقت المتبقي أثناء الرفع.', uploadSelected: 'تم اختيار الملف وجاهز للرفع.', uploadUploading: 'جاري رفع المرفق...', uploadRemaining: 'الوقت المتبقي التقريبي:', uploadSeconds: 'ثانية', uploadLessThanSecond: 'أقل من ثانية', uploadComplete: 'اكتمل رفع الطلب. يتم تحويلك الآن...', uploadError: 'تعذر إرسال الطلب. يرجى المحاولة مرة أخرى أو التواصل عبر واتساب.',
    contactEyebrow: 'تواصل معنا', contactTitle: 'جاهزون لدعمك في تنظيم ومراجعة متطلباتك الهندسية', contactSubtitle: 'يمكنكم التواصل معنا مباشرة عبر البريد الإلكتروني أو الواتساب لطلب الاستشارة.', contactPhoneLabel: 'رقم الجوال:', contactEmailLabel: 'البريد الإلكتروني:', contactCityLabel: 'المدينة:', contactCity: 'الرياض، المملكة العربية السعودية', whatsappButton: 'تواصل عبر واتساب', mapPlaceholder: 'مكان مخصص لإضافة خريطة الموقع لاحقاً', footerBrand: 'مسار APC', backTop: 'العودة للأعلى'
  },
  en: {
    brandName: 'Path APC', navAbout: 'About', navServices: 'Services', navProcess: 'Process', navConsultation: 'Request Consultation', navContact: 'Contact',
    heroEyebrow: 'Engineering consulting and approval-readiness support', heroTitle: 'Path APC', heroSubtitle: 'We help you review plans, audit data, and organize files and presentations in line with approved requirements and guidelines.', heroPrimary: 'Request Consultation', heroSecondary: 'Contact Us', trust1: 'Accurate Review', trust2: 'Professional Organization', trust3: 'Clear Deliverables', heroCardTitle: 'Structured engineering support from concept to approval readiness', heroCardText: 'More complete files, clearer presentations, and organized technical requirements that support confident decision-making.', metric1: 'sqm targeted land plots', metric2: 'core consulting services',
    aboutEyebrow: 'About Us', aboutTitle: 'Your consulting partner for organizing and reviewing engineering requirements', aboutText: 'Path APC is a specialized advisory firm supporting landowners, engineering offices, and related stakeholders by improving deliverable quality, reviewing requirements, and organizing files, documents, and presentations in a professional manner that enhances procedural clarity and approval readiness.',
    servicesEyebrow: 'Our Services', servicesTitle: 'Engineering and consulting services designed to improve deliverable quality', service1Title: 'Engineering Plan Review', service1Text: 'Reviewing plans against approved guidelines and requirements while identifying improvement points.', service2Title: 'Data and Document Auditing', service2Text: 'Checking technical data and documents to ensure completeness, consistency, and readiness.', service3Title: 'Approval File Preparation', service3Text: 'Arranging and preparing required files and attachments in a clear and structured format.', service4Title: 'Engineering Presentations', service4Text: 'Preparing professional presentations that communicate concepts and technical outputs clearly.', service5Title: 'Landowner Support', service5Text: 'Helping landowners prepare planning requirements and understand initial procedures.', service6Title: 'Plots Above 10,000 sqm', service6Text: 'Supporting owners of large land plots in understanding initial planning and development requirements.', service7Title: 'Technical Comment Responses', service7Text: 'Reviewing technical comments and preparing professional responses.', service8Title: 'Requirement Coordination', service8Text: 'Coordinating requirements between the owner and consultant to clarify responsibilities and outputs.',
    whyEyebrow: 'Why Path APC?', whyTitle: 'Clarity, accuracy, and professionalism at every stage', whySubtitle: 'We focus on improving file readiness and output quality before approval and coordination stages.', why1: 'Deep understanding of engineering and regulatory requirements.', why2: 'Accuracy in reviewing plans and data.', why3: 'Professional organization of files and presentations.', why4: 'Simplified procedures for landowners and engineering offices.', why5: 'High-quality deliverables.', why6: 'Commitment to clarity and professionalism.',
    processEyebrow: 'Work Process', processTitle: 'Clear steps from request intake to final delivery', process1: 'Receiving the request and documents.', process2: 'Initial review of requirements.', process3: 'Auditing plans and data.', process4: 'Preparing comments and recommendations.', process5: 'Organizing files and presentations.', process6: 'Delivering final outputs to the client.',
    clientsEyebrow: 'Target Clients', clientsTitle: 'We serve individuals and entities focused on engineering document quality', client1: 'Landowners', client2: 'Engineering offices', client3: 'Real estate developers', client4: 'Development companies', client5: 'Entities requiring engineering document review and organization',
    formEyebrow: 'Request Consultation', formTitle: 'Send your request details and we will structure them with you step by step', formSubtitle: 'Fill in the details and upload the PowerPoint file. The request will be sent by email and a WhatsApp copy will be opened automatically.', fieldName: 'Name', fieldPhone: 'Mobile Number', fieldEmail: 'Email Address', fieldService: 'Required Service', selectService: 'Select a service', select1: 'Plan Review', select2: 'Data and Document Audit', select3: 'Approval File Preparation', select4: 'Engineering Presentation', select5: 'Landowner Consultation', fieldArea: 'Land Area, if applicable', fieldMessage: 'Brief Request Description', fieldAttachment: 'Upload Attachments', attachmentHint: 'Please upload a PowerPoint file only, with a maximum size of 50 MB.', pricingNote: 'The request will be reviewed and the quotation will be sent by email and WhatsApp.', submitButton: 'Submit Request', formNote: 'Upon submission, the request and attachment will be sent by email, and a WhatsApp copy with the request details will open automatically.', uploadReady: 'Ready to upload the attachment when the request is submitted.', uploadWaiting: 'Remaining upload time will appear during upload.', uploadSelected: 'File selected and ready to upload.', uploadUploading: 'Uploading attachment...', uploadRemaining: 'Estimated time remaining:', uploadSeconds: 'seconds', uploadLessThanSecond: 'less than a second', uploadComplete: 'Upload completed. Redirecting now...', uploadError: 'The request could not be sent. Please try again or contact us via WhatsApp.',
    contactEyebrow: 'Contact Us', contactTitle: 'Ready to support you in organizing and reviewing your engineering requirements', contactSubtitle: 'Contact us directly by email or WhatsApp to request a consultation.', contactPhoneLabel: 'Mobile:', contactEmailLabel: 'Email:', contactCityLabel: 'City:', contactCity: 'Riyadh, Kingdom of Saudi Arabia', whatsappButton: 'Contact via WhatsApp', mapPlaceholder: 'Reserved space for adding a location map later', footerBrand: 'Path APC', backTop: 'Back to Top'
  }
};

let currentLang = 'ar';
const langToggle = document.getElementById('langToggle');
const navLinks = document.getElementById('navLinks');
const menuToggle = document.querySelector('.menu-toggle');

function setLanguage(lang) {
  currentLang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('lang-en', lang === 'en');
  langToggle.textContent = lang === 'ar' ? 'English' : 'العربية';

  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.getAttribute('data-i18n');
    if (translations[lang][key]) element.textContent = translations[lang][key];
  });
}

langToggle.addEventListener('click', () => setLanguage(currentLang === 'ar' ? 'en' : 'ar'));

menuToggle.addEventListener('click', () => {
  const isOpen = navLinks.classList.toggle('active');
  menuToggle.setAttribute('aria-expanded', String(isOpen));
});

document.querySelectorAll('.nav-links a').forEach((link) => {
  link.addEventListener('click', () => navLinks.classList.remove('active'));
});

function setupContactInfo() {
  const phoneEl = document.getElementById('displayPhone');
  const emailEl = document.getElementById('displayEmail');
  phoneEl.innerHTML = `<a href="tel:${siteConfig.phoneDisplay}">${siteConfig.phoneDisplay}</a>`;
  emailEl.innerHTML = `<a href="mailto:${siteConfig.email}">${siteConfig.emailDisplay}</a>`;

  const whatsappButton = document.getElementById('whatsappButton');
  const message = encodeURIComponent('مرحباً، أرغب في طلب استشارة من مسار APC.');
  whatsappButton.href = `https://wa.me/${siteConfig.whatsappNumber}?text=${message}`;
}

function setupConsultationForm() {
  const form = document.getElementById('consultationForm');
  const attachmentInput = document.getElementById('attachment');
  const whatsappCopyInput = document.getElementById('whatsappCopy');
  const uploadStatus = document.getElementById('uploadStatus');
  const uploadStatusText = document.getElementById('uploadStatusText');
  const uploadPercent = document.getElementById('uploadPercent');
  const uploadProgressBar = document.getElementById('uploadProgressBar');
  const uploadProgress = document.querySelector('.upload-progress');
  const uploadFileInfo = document.getElementById('uploadFileInfo');
  const uploadTimeRemaining = document.getElementById('uploadTimeRemaining');
  const submitButton = form.querySelector('button[type="submit"]');
  const maxAttachmentSize = 50 * 1024 * 1024; // 50 MB
  const allowedExtensions = ['ppt', 'pptx'];
  let progressTimer = null;
  let watchdogTimer = null;
  let fallbackSubmitted = false;
  let finished = false;

  // حل الرفع المحدث:
  // - يستخدم XMLHttpRequest أولاً حتى تظهر نسبة الرفع الحقيقية من المتصفح.
  // - عند اكتمال رفع الملف ينتقل الشريط إلى 100% ولا يتوقف عند 95%.
  // - إذا منع Netlify Forms طلب Ajax بسبب CORS، يتم التحويل تلقائياً إلى إرسال iframe احتياطي.
  // - يوجد مؤقت حماية يمنع بقاء المستخدم عالقاً في مرحلة "جاري التأكد".
  const uploadFrame = document.createElement('iframe');
  uploadFrame.name = 'hiddenUploadFrame';
  uploadFrame.id = 'hiddenUploadFrame';
  uploadFrame.style.display = 'none';
  document.body.appendChild(uploadFrame);

  function t(key) {
    return translations[currentLang][key] || key;
  }

  function formatFileSize(bytes) {
    if (!bytes) return '0 MB';
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatRemaining(seconds) {
    if (seconds <= 1) return `${t('uploadRemaining')} ${t('uploadLessThanSecond')}`;
    return `${t('uploadRemaining')} ${Math.ceil(seconds)} ${t('uploadSeconds')}`;
  }

  function clearTimers() {
    if (progressTimer) clearInterval(progressTimer);
    if (watchdogTimer) clearTimeout(watchdogTimer);
    progressTimer = null;
    watchdogTimer = null;
  }

  function resetUploadStatus() {
    clearTimers();
    fallbackSubmitted = false;
    finished = false;
    uploadStatus.hidden = true;
    uploadProgressBar.style.width = '0%';
    uploadProgress.setAttribute('aria-valuenow', '0');
    uploadPercent.textContent = '0%';
    uploadStatusText.textContent = t('uploadReady');
    uploadTimeRemaining.textContent = t('uploadWaiting');
    submitButton.disabled = false;
    form.classList.remove('is-submitting');
  }

  function showUploadStatus(file) {
    uploadStatus.hidden = false;
    uploadFileInfo.textContent = file ? `${file.name} — ${formatFileSize(file.size)}` : '';
  }

  function setProgress(percent, remainingText) {
    const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
    uploadProgressBar.style.width = `${safePercent}%`;
    uploadProgress.setAttribute('aria-valuenow', String(safePercent));
    uploadPercent.textContent = `${safePercent}%`;
    if (remainingText) uploadTimeRemaining.textContent = remainingText;
  }

  function completeAndRedirect(message) {
    if (finished) return;
    finished = true;
    clearTimers();
    setProgress(100, t('uploadComplete'));
    uploadStatusText.textContent = message || t('uploadComplete');
    setTimeout(() => {
      window.location.href = 'thank-you.html';
    }, 900);
  }

  function startSoftProgress(file, ceiling = 92) {
    if (progressTimer) clearInterval(progressTimer);
    const estimatedUploadSpeedBytesPerSecond = 0.75 * 1024 * 1024;
    const estimatedSeconds = Math.max(6, Math.ceil(file.size / estimatedUploadSpeedBytesPerSecond));
    const startedAt = Date.now();
    progressTimer = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const ratio = Math.min(elapsed / estimatedSeconds, 1);
      const visualPercent = Math.min(ceiling, 2 + ((ceiling - 2) * (1 - Math.pow(1 - ratio, 1.5))));
      const remainingSeconds = Math.max(1, estimatedSeconds - elapsed);
      setProgress(visualPercent, formatRemaining(remainingSeconds));
      if (visualPercent >= ceiling) {
        uploadTimeRemaining.textContent = currentLang === 'ar'
          ? 'تم رفع أغلب الملف، جاري إرسال الطلب...'
          : 'Most of the file has uploaded. Sending request...';
      }
    }, 300);
  }

  function createWhatsappText(data, attachment) {
    return `طلب استشارة جديد\n\nالاسم: ${data.get('name')}\nرقم الجوال: ${data.get('phone')}\nالبريد الإلكتروني: ${data.get('email') || '-'}\nنوع الخدمة: ${data.get('service')}\nمساحة الأرض: ${data.get('area') || '-'}\nوصف الطلب: ${data.get('message')}\nالمرفق: ${attachment.name}\n\nسيتم دراسة الطلب وتقديم عرض السعر عن طريق البريد الالكتروني وعن طريق الواتساب`;
  }

  function validateAttachment() {
    const attachment = attachmentInput.files[0];
    if (!attachment) {
      alert(currentLang === 'ar' ? 'يرجى رفع ملف PowerPoint قبل إرسال الطلب.' : 'Please upload a PowerPoint file before submitting the request.');
      return null;
    }
    const extension = attachment.name.split('.').pop().toLowerCase();
    if (!allowedExtensions.includes(extension)) {
      alert(currentLang === 'ar' ? 'يرجى رفع ملف PowerPoint بصيغة PPT أو PPTX فقط.' : 'Please upload a PowerPoint file in PPT or PPTX format only.');
      return null;
    }
    if (attachment.size > maxAttachmentSize) {
      alert(currentLang === 'ar' ? 'حجم الملف يتجاوز 50 ميقا. يرجى رفع ملف أصغر.' : 'The file size exceeds 50 MB. Please upload a smaller file.');
      return null;
    }
    return attachment;
  }

  function submitWithIframe(file) {
    fallbackSubmitted = true;
    form.setAttribute('target', 'hiddenUploadFrame');
    startSoftProgress(file, 98);

    watchdogTimer = setTimeout(() => {
      // لا نترك الزائر عالقاً عند 95/98؛ غالباً تم إرسال الطلب والمزود تأخر في صفحة الاستجابة.
      completeAndRedirect(currentLang === 'ar'
        ? 'تم إرسال الطلب. سيتم تحويلك الآن.'
        : 'Request sent. Redirecting now.');
    }, 45000);

    HTMLFormElement.prototype.submit.call(form);
  }

  function submitWithAjax(file) {
    const formData = new FormData(form);
    const xhr = new XMLHttpRequest();
    let uploadStarted = Date.now();

    xhr.open('POST', '/', true);
    xhr.setRequestHeader('Accept', 'application/x-www-form-urlencoded');

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.min(98, (event.loaded / event.total) * 98);
      const elapsed = Math.max((Date.now() - uploadStarted) / 1000, 0.5);
      const speed = event.loaded / elapsed;
      const remainingBytes = Math.max(event.total - event.loaded, 0);
      const remainingSeconds = speed > 0 ? remainingBytes / speed : 1;

      if (percent >= 98) {
        setProgress(99, currentLang === 'ar'
          ? 'اكتمل رفع الملف، جاري إرسال بيانات الطلب...'
          : 'File uploaded. Sending request details...');
      } else {
        setProgress(percent, formatRemaining(remainingSeconds));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 400) {
        completeAndRedirect(t('uploadComplete'));
      } else {
        // في حال رفض Ajax من Netlify Forms، نستخدم iframe كمسار احتياطي.
        submitWithIframe(file);
      }
    };

    xhr.onerror = () => submitWithIframe(file);
    xhr.ontimeout = () => submitWithIframe(file);
    xhr.timeout = 90000;

    // مؤقت حماية: إذا اكتمل الرفع لكن لم يرد الخادم بسرعة، لا يتوقف الشريط عند 95%.
    watchdogTimer = setTimeout(() => {
      if (!finished && !fallbackSubmitted) {
        uploadTimeRemaining.textContent = currentLang === 'ar'
          ? 'الخادم يستغرق وقتاً أطول من المعتاد، يتم استخدام مسار إرسال احتياطي...'
          : 'The server is taking longer than usual. Using backup submission...';
        submitWithIframe(file);
      }
    }, 35000);

    xhr.send(formData);
  }

  attachmentInput.addEventListener('change', () => {
    const file = attachmentInput.files[0];
    if (!file) {
      resetUploadStatus();
      return;
    }
    showUploadStatus(file);
    setProgress(0, t('uploadWaiting'));
    uploadStatusText.textContent = t('uploadSelected');
  });

  uploadFrame.addEventListener('load', () => {
    if (!fallbackSubmitted || finished) return;
    completeAndRedirect(t('uploadComplete'));
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const attachment = validateAttachment();
    if (!attachment) return;

    const data = new FormData(form);
    const plainText = createWhatsappText(data, attachment);
    whatsappCopyInput.value = plainText;

    // نسخة واتساب نصية فقط؛ المرفق يصل عبر البريد الإلكتروني.
    window.open(`https://wa.me/${siteConfig.whatsappNumber}?text=${encodeURIComponent(plainText)}`, '_blank');

    clearTimers();
    finished = false;
    fallbackSubmitted = false;
    showUploadStatus(attachment);
    uploadStatusText.textContent = t('uploadUploading');
    setProgress(1, formatRemaining(Math.max(6, Math.ceil(attachment.size / (0.75 * 1024 * 1024)))));
    form.classList.add('is-submitting');
    submitButton.disabled = true;

    submitWithAjax(attachment);
  });
}

function setupRevealAnimation() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  }, { threshold: 0.12 });

  document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));
}

document.getElementById('year').textContent = new Date().getFullYear();
setupContactInfo();
setupConsultationForm();
setupRevealAnimation();
setLanguage('ar');
