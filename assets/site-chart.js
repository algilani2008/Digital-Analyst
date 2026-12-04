(function(){
  var months=["ديس","نوف","أكت","سبت","أغس","يول","يون","ماي","أبر","مار","فبر","ينا"].reverse();
  var enMonths=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var data={
    visits:{v:[4200,4800,5100,4900,5600,6200,6900,7400,7100,8000,8600,9300],fmt:function(n){return n.toLocaleString("en-US")},step:2000,max:10000},
    conv:{v:[1.8,2.0,2.1,1.9,2.3,2.4,2.6,2.8,2.7,3.0,3.1,3.3],fmt:function(n){return n.toFixed(1)+"%"},step:1,max:4}
  };
  var svg=document.getElementById("chart"),W=440,H=200,pl=40,pr=12,pt=14,pb=28,ns="http://www.w3.org/2000/svg";
  function el(t,a){var e=document.createElementNS(ns,t);for(var k in a)e.setAttribute(k,a[k]);return e}
  function draw(key){
    var d=data[key],n=d.v.length,iw=W-pl-pr,ih=H-pt-pb;
    // RTL time axis: first month on the right
    function x(i){return document.documentElement.dir==="ltr"?pl+(i/(n-1))*iw:W-pr-(i/(n-1))*iw}
    function y(v){return pt+ih-(v/d.max)*ih}
    svg.innerHTML="";
    for(var g=0;g<=d.max+1e-9;g+=d.step){
      svg.appendChild(el("line",{x1:pl,x2:W-pr,y1:y(g),y2:y(g),stroke:"var(--line)","stroke-width":1}));
      var t=el("text",{x:pl-6,y:y(g)+4,"text-anchor":"end"});t.textContent=key==="conv"?g+"%":(g/1000)+"k";svg.appendChild(t);
    }
    [0,3,6,9,11].forEach(function(i){var t=el("text",{x:x(i),y:H-8,"text-anchor":"middle"});t.textContent=(document.documentElement.lang==="en"?enMonths:months)[i];svg.appendChild(t)});
    var pts=d.v.map(function(v,i){return x(i)+","+y(v)});
    var grad=el("linearGradient",{id:"ga",x1:0,y1:0,x2:0,y2:1});
    grad.appendChild(el("stop",{offset:"0","stop-color":"var(--accent)","stop-opacity":".22"}));
    grad.appendChild(el("stop",{offset:"1","stop-color":"var(--accent)","stop-opacity":"0"}));
    var defs=el("defs",{});defs.appendChild(grad);svg.appendChild(defs);
    svg.appendChild(el("polygon",{points:pts.join(" ")+" "+x(n-1)+","+y(0)+" "+x(0)+","+y(0),fill:"url(#ga)"}));
    svg.appendChild(el("polyline",{class:"line-path",points:pts.join(" "),fill:"none",stroke:"var(--accent)","stroke-width":2.5,"stroke-linejoin":"round","stroke-linecap":"round"}));
    var lx=x(n-1),ly=y(d.v[n-1]);
    svg.appendChild(el("circle",{cx:lx,cy:ly,r:5,fill:"var(--data)",stroke:"var(--surface)","stroke-width":2}));
    var lab=el("text",{x:lx+8,y:ly-8,"text-anchor":"start",style:"fill:var(--fg);font-weight:600"});lab.textContent=d.fmt(d.v[n-1]);svg.appendChild(lab);
    var first=d.v[0],last=d.v[n-1];
    document.getElementById("k3").textContent="+"+Math.round((last-first)/first*100)+"%";
  }
  document.querySelectorAll(".tabs button[data-k]").forEach(function(b){
    b.addEventListener("click",function(){
      document.querySelectorAll(".tabs button[data-k]").forEach(function(o){o.setAttribute("aria-pressed",String(o===b))});
      draw(b.dataset.k);
    });
  });
  draw("visits");
  new MutationObserver(function(){draw(document.querySelector(".tabs [data-k][aria-pressed=true]").dataset.k)}).observe(document.documentElement,{attributeFilter:["dir"]});

})();
