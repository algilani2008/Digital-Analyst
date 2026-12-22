(function(){
  var KEY='dw-operations-reminders';
  var form=document.getElementById('remind-form'),list=document.getElementById('remind-list'),empty=document.getElementById('remind-empty');
  if(!form||!list)return;
  function load(){try{return JSON.parse(localStorage.getItem(KEY))||[]}catch(e){return[]}}
  function save(items){localStorage.setItem(KEY,JSON.stringify(items))}
  function daysLeft(dateStr){var t=new Date();t.setHours(0,0,0,0);var d=new Date(dateStr+'T00:00:00');return Math.round((d-t)/86400000)}
  function render(){
    var items=load().sort(function(a,b){return a.date<b.date?-1:1});
    list.innerHTML='';empty.hidden=items.length>0;
    items.forEach(function(it,i){
      var d=daysLeft(it.date),li=document.createElement('li');
      li.className=d<0?'overdue':(d<=30?'due-soon':'');
      var when=d<0?('منتهي من '+Math.abs(d)+' يوم'):d===0?'يستحق اليوم':('باقي '+d+' يوم');
      var info=document.createElement('div');
      info.innerHTML='<b></b> <span class="muted"></span><br><span></span>';
      info.querySelector('b').textContent=it.name;
      info.querySelectorAll('span')[0].textContent='· '+it.entity+' · '+it.type;
      info.querySelectorAll('span')[1].textContent='الانتهاء '+it.date+' — '+when+' — تذكير قبل '+it.lead+' يوم';
      var del=document.createElement('button');del.type='button';del.className='btn btn-ghost btn-sm';del.textContent='حذف';
      del.addEventListener('click',function(){var a=load();a.splice(i,1);save(a);render()});
      li.appendChild(info);li.appendChild(del);list.appendChild(li);
    });
  }
  form.addEventListener('submit',function(e){
    e.preventDefault();
    var items=load();
    items.push({name:document.getElementById('r-name').value.trim(),entity:document.getElementById('r-entity').value,type:document.getElementById('r-type').value,date:document.getElementById('r-date').value,lead:document.getElementById('r-lead').value});
    save(items);form.reset();render();
  });
  render();
})();
