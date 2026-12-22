(function(){
  /* ---------- contact details: fill these in and they appear across the page ---------- */
  /* روابط التواصل الأساسية في assets/site-footer.js (يحمّل قبل هذا الملف). نفس بيانات الاتصال هناك. */
  var CONTACT={whatsapp:"966569184730",email:""}; /* whatsapp: international digits only, e.g. 9665XXXXXXXX */
  function $id(i){return document.getElementById(i)}
  function waLink(text){return window.__daWaLink?window.__daWaLink(text):(CONTACT.whatsapp?"https://wa.me/"+CONTACT.whatsapp.replace(/\D/g,"")+(text?"?text="+encodeURIComponent(text):""):"")}
  function mailLink(text){return CONTACT.email?"mailto:"+CONTACT.email+"?subject="+encodeURIComponent("طلب خدمة: العالم الرقمي")+(text?"&body="+encodeURIComponent(text):""):""}
  function reachLinks(text,small){var c=small?" btn-sm":"",out=[];
    var w=waLink(text),m=mailLink(text);
    if(w){var a=document.createElement("a");a.className="btn btn-primary"+c;a.href=w;a.target="_blank";a.rel="noopener noreferrer";a.textContent="واتساب";out.push(a)}
    if(m){var b=document.createElement("span");b.className="chip";b.style.userSelect="all";b.dir="ltr";b.textContent=CONTACT.email;out.push(b)}
    return out}
  function fillReach(el,text,small){el.textContent="";reachLinks(text,small).forEach(function(a){el.appendChild(a)})}
  fillReach($id("reach"),"السلام عليكم، اطلعت على خدمات العالم الرقمي وأبي أناقش احتياج منشأتي.");

  var form=$id("req"),sending=false;
  /* الوصول من صفحة ثانية (الأدوات، الأنظمة، دراسات الجدوى) بنوع خدمة أو رسالة جاهزة: ?pkg=...&msg=... */
  (function(){
    var qs=new URLSearchParams(location.search),pkg=qs.get("pkg"),msg=qs.get("msg");
    if(!pkg&&!msg)return;
    var sel=$id("f-type");
    if(pkg&&sel){var opt=[].find.call(sel.options,function(o){return o.value===pkg});if(opt)sel.value=pkg}
    if(msg)$id("f-msg").value=msg.slice(0,2000);
    try{history.replaceState(null,"",location.pathname+location.hash)}catch(e){}
    var c=$id("contact");if(c)setTimeout(function(){c.scrollIntoView({behavior:"smooth",block:"start"});var nm=$id("f-name");if(nm)nm.focus({preventScroll:true})},300);
  })();
  function looksLikeContact(s){return /^[+\d][\d\s-]{7,16}$/.test(s)||/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)}
  form.addEventListener("submit",async function(e){
    e.preventDefault();if(sending)return;
    var name=$id("f-name").value.trim().slice(0,80),msg=$id("f-msg").value.trim().slice(0,2000),ct=$id("f-contact").value.trim().slice(0,80);
    $id("e-name").textContent=name?"":"اكتب اسمك عشان نعرف نخاطبك.";
    $id("e-contact").textContent=!ct?"اكتب جوالك أو إيميلك عشان نرد عليك.":(looksLikeContact(ct)?"":"اكتب رقم جوال أو إيميل صحيح.");
    $id("e-msg").textContent=msg?"":"اكتب وصف مختصر للي تحتاجه.";
    if(!name||!msg||!ct||!looksLikeContact(ct))return;
    var txt="السلام عليكم،\nالاسم: "+name+
      "\nالتواصل: "+ct+
      "\nالجهة: "+($id("f-org").value.trim().slice(0,120)||"—")+
      "\nنوع الخدمة: "+$id("f-type").value+
      "\nالموعد المتوقع: "+$id("f-time").value+
      "\nالتفاصيل: "+msg;
    $id("out-text").textContent=txt;$id("copy-status").textContent="";
    var sent=false;
    if(window.__daLeads){sending=true;$id("send").disabled=true;$id("send").textContent="جاري الإرسال…";
      try{await window.__daLeads(txt);sent=true}catch(x){}
      sending=false;$id("send").disabled=false;$id("send").textContent="أرسل الطلب"}
    $id("out-title").textContent=sent?"وصلنا طلبك، شكراً لك":"طلبك جاهز";
    $id("out-note").textContent=sent?"نرد عليك على "+ct+" في أقرب وقت. هذي نسخة من طلبك:":
      (CONTACT.whatsapp?"فتحنا لك واتساب بطلبك جاهزًا، اضغط إرسال هناك ليصلنا. وإن لم يفتح، استخدم الزر تحت:":"انسخ الطلب وأرسله لنا:");
    fillReach($id("out-reach"),sent?"":txt,true);
    if(!sent&&CONTACT.whatsapp){window.open(waLink(txt),"_blank","noopener")}
    $id("copy").hidden=sent;
    $id("out").hidden=false;
    if(sent){$id("f-msg").value=""}
  });
  $id("copy").addEventListener("click",function(){
    var pre=document.getElementById("out-text"),s=document.getElementById("copy-status");
    function fallback(){var r=document.createRange();r.selectNodeContents(pre);var sel=getSelection();sel.removeAllRanges();sel.addRange(r);s.textContent="حدّدنا النص، انسخه يدوياً."}
    try{navigator.clipboard.writeText(pre.textContent).then(function(){s.textContent="انتسخ الطلب."},fallback)}catch(err){fallback()}
  });
})();
