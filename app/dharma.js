// Режим выбирается до загрузки данных. В режиме ДЧ запросы к базе новичков не выполняются.
const dcMode=new URLSearchParams(location.search).get("mode")==="dc";
const modePicker=document.querySelector("#accountingMode");
modePicker.value=dcMode?"dc":"km";
modePicker.onchange=()=>{
 const next=modePicker.value;
 modePicker.value=dcMode?"dc":"km";
 location.assign(next==="dc"?"?mode=dc":"./")
};
if(dcMode)document.querySelector(".shell").inert=true;
const dcToday=()=>dateKey(new Date());
const dcDate=d=>new Date(d.slice(0,10)+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"short",year:"numeric"});
const dcMember=id=>state.people.find(p=>p.id===Number(id));
const dcDay=(day,n)=>{const d=new Date(day+"T12:00:00");d.setDate(d.getDate()+n);return dateKey(d)};
const dcOutcomes={sent:"Написали, ждём ответа",ok:"Всё хорошо",help:"Договорились помочь",later:"Связаться позже",pause:"Пауза",stop:"Не писать",resume:"Возобновить заботу"};
const dcAdmin=()=>state.user.role==="national_admin";
let dcScope="all",dcGeneration=0;
async function dcRows(table,city){
 const rows=[];
 for(let offset=0;;offset+=500){
  const query=db.from(table).select("*").eq("city_id",city);
  if(table==="dc_visits")query.order("meeting_id").order("member_id");
  else query.order("id");
  const batch=await one(query.range(offset,offset+499));
  rows.push(...batch);
  if(batch.length<500)return rows
 }
}
async function loadDharma(selected){
 const generation=++dcGeneration;
 $(".shell").inert=true;
 $(".bottom").inert=true;
 const profile=await currentProfile(),admin=profile.role==="national_admin";
 const [cities,access,roster,users]=await Promise.all([
  one(db.from("cities").select("id,name").eq("active",true).order("name")),
  one(db.from("dc_access").select("*")),one(db.rpc("city_curators")),
  admin?one(db.from("profiles").select("id,name,city_id,role,email").order("name")):[]
 ]);
 const allowed=cities.filter(c=>admin||access.some(a=>a.city_id===c.id));
 const city=[selected,profile.preferred_city_id,profile.city_id,allowed[0]?.id].map(Number).find(id=>allowed.some(c=>c.id===id));
 const [members,events,visits,contacts,schedules]=city?await Promise.all([
  ...["dc_members","dc_meetings","dc_visits","dc_contacts"].map(t=>dcRows(t,city)),
  one(db.from("dc_schedule").select("*").eq("city_id",city))
 ]):[[],[],[],[],[]];
 if(generation!==dcGeneration)return;
 currentCity=city?String(city):"";
 const byEvent=new Map(events.map(e=>[e.id,new Set()]));
 for(const v of visits)byEvent.get(v.meeting_id)?.add(v.member_id);
 for(const e of events)e.ids=byEvent.get(e.id);
 events.sort((a,b)=>b.held_on.localeCompare(a.held_on));
 contacts.sort((a,b)=>b.id-a.id);
 const people=members.map(m=>({...m,first:m.full_name,cityId:m.city_id,curatorId:m.curator_id,
  dates:events.filter(e=>e.ids.has(m.id)).map(e=>e.held_on),log:contacts.filter(c=>c.member_id===m.id)
 })).sort((a,b)=>a.first.localeCompare(b.first,"ru"));
 // При просмотре ДЧ рабочий город может отличаться от города на основном экране.
 state={people,events,schedules,cities,access,curators:roster,user:profileShape(profile),users:users.map(profileShape)};
 $("#city").innerHTML=allowed.map(c=>`<option value="${c.id}">${h(c.name)}</option>`).join("");
 $("#city").value=currentCity;$("#city").hidden=!city;
 document.body.classList.add("dc-mode");
 document.title="Дхарма-чакра · Ananda Prachar";
 dcRender();
 $(".shell").inert=false;
 $(".bottom").inert=false
}
function dcPlan(p,today=dcToday()){
 const latest=p.log[0],last=p.dates[0]||"",since=last||p.joined_on;
 const missed=state.events.filter(e=>e.held_on<=today&&e.held_on>=since&&!e.ids.has(p.id)).length;
 const base={missed,last,kind:"",reason:"Пока нет пропусков"};
 if(latest?.outcome==="stop")return {...base,reason:"Не писать",stopped:true};
 if(latest?.follow_up){
  if(latest.follow_up>today)return {...base,reason:"До "+dcDate(latest.follow_up)};
  if(latest.outcome!=="pause"||missed)return {...base,kind:latest.outcome==="help"?"help":"later",reason:"Договорились связаться · "+dcDate(latest.follow_up)}
 }
 if(!missed)return {...base,reason:p.dates.length?"Посещение отмечено":"Пока нет отметок"};
 const attempts=[];
 for(const c of p.log){
  if(c.outcome!=="sent"||dateKey(c.created_at)<since)break;
  attempts.push(c)
 }
 if(latest&&latest.outcome!=="resume"&&!latest.follow_up){
  const limit=latest.outcome==="ok"?21:7;
  if(dcDay(dateKey(latest.created_at),limit)>today)return {...base,reason:"Недавно общались"};
  if(attempts.length>=2&&latest.outcome==="sent")return {...base,reason:"Два сообщения без ответа · пауза"}
 }
 const kind=missed===1?"first":missed<4?"repeat":"long";
 return {...base,kind,reason:"Пропущено встреч подряд · "+missed}
}
function dcScripts(p){
 const name=p.first.trim().split(/\s+/)[0];
 return {
 first:["Одна встреча",`${name}, намаскар! Как ты? В этот раз не увиделись на Дхарма-чакре. Всё ли у тебя хорошо?`],
 repeat:["Несколько пропусков",`${name}, намаскар! Давно не пересекались. Как у тебя дела? Если хочешь, расскажи, что мешает приходить. Может, я могу чем-то помочь?`],
 long:["Давно не виделись",`${name}, намаскар! Вспоминаю наши встречи. Как ты сейчас? Если захочешь пообщаться, давай созвонимся или вместе сходим на Дхарма-чакру. Будет здорово увидеться!`],
 later:["Договорились связаться",`${name}, намаскар! Мы договаривались списаться примерно в эти дни. Как ты? Удобно сейчас пообщаться?`],
 help:["Предложить помощь",`${name}, намаскар! Хочу вернуться к нашему разговору. Что сейчас было бы тебе полезно? Можем созвониться и вместе решить, как лучше помочь.`],
 ok:["Всё хорошо","Спасибо за ответ! Будет здорово увидеться, когда получится. Если захочешь, напишу о следующей встрече."],
 busy:["Не подходит время","Понимаю. Когда тебе было бы удобнее? Если хочешь, можем встретиться отдельно или добраться вместе."],
 hard:["Трудный период","Спасибо за доверие. Если хочется выговориться, я рядом. Тебе сейчас важнее, просто поговорить или нужна конкретная помощь?"],
 pause:["Просит паузу","Понимаю, спасибо, что говоришь об этом. Не буду беспокоить. Если захочешь пообщаться, напиши в любое время."]
 }
}
function dcLine(p){
 const plan=dcPlan(p);
 return `<button class="dc-row" onclick="dcCard(${p.id})">${avatarMarkup(p)}<span><b>${h(p.first)}</b>${curatorLine(p)}<small>${plan.last?"Был на встрече · "+dcDate(plan.last):"Посещений пока нет"}</small></span><span class="dc-tag ${plan.kind?"due":""}">${plan.reason}</span></button>`
}
function dcRender(){
 const filter=$("#curatorFilter")?.value||"all",search=$("#search")?.value||"";
 const empty='<article class="card empty">Доступ к списку выдаёт администратор в разделе «Команда» режима Дхарма-чакры. Укажите город работы в своём профиле.</article>';
 for(const id of ["home","people","care","events","analytics"])$("#"+id).innerHTML=empty;
 $("#team #careSettings").hidden=true;
 renderTeam();
 $("#teamAddCity").hidden=true;
 $("#teamList").innerHTML=dcAdmin()?'<h2>Доступ к Дхарма-чакрам</h2><p>Разрешайте доступ только ответственным за заботу. Город работы задаётся в команде коллективных медитаций.</p>'+state.users.filter(u=>u.role!=="national_admin").map(u=>`<label class="dc-grant"><input type="checkbox" ${u.cityId?"":"disabled"} ${state.access.some(x=>x.user_id===u.id)?"checked":""} onchange="dcGrant(this,'${u.id}')"><span>${h(u.name||u.email)} · ${u.cityId?h(cityName(u.cityId)):"Без города"}</span></label>`).join(""):"";
 if(!currentCity)return;
 const people=state.people,today=dcToday(),queue=people.filter(p=>dcPlan(p).kind).sort((a,b)=>dcPlan(b).missed-dcPlan(a).missed);
 const add='<button class="primary" onclick="dcEdit()">＋ Добавить</button>';
 const meeting='<button class="primary" onclick="dcMeeting()">Отметить посещение</button>';
 const days=state.schedules.map(s=>s.weekday);
 const upcoming=Array.from({length:14},(_,i)=>dcDay(today,i-6)).filter(d=>days.includes(new Date(d+"T12:00:00").getDay())&&!state.events.some(e=>e.held_on===d));
 const pending=upcoming.filter(d=>d<=today),next=upcoming.find(d=>d>today);
 const intro='<article class="card"><h2>Добавьте участников</h2><p>В этом списке только марги выбранного города. Отметьте дату начала учёта и выберите куратора.</p>'+add+'</article>';
 $("#home").innerHTML=`<small>${h(cityName(currentCity))}</small><h1>Дхарма-чакра</h1>
 <div class="dc-stack">${people.length?"":intro}
 <article class="card"><h2>${days.length?weekdays.filter(([,d])=>days.includes(d)).map(([label])=>label).join(" · "):"Выберите дни встреч"}</h2>
 ${pending.map(d=>`<button class="dc-date" onclick="dcMeeting('${d}')">${dcDate(d)} · Отметить участников →</button>`).join("")}
 <p>${next?"Дальше по расписанию · "+dcDate(next):"Расписание можно задать в разделе «Встречи»"}</p>
 <div class="dc-buttons">${meeting}<button onclick="go('events')">Расписание</button></div></article>
 <article class="card"><h2>Забота сегодня · ${queue.length}</h2>${queue.slice(0,4).map(dcLine).join("")||"Пока нет поводов для связи"}${queue.length>4?'<button onclick="go(\'care\')">Открыть все</button>':""}</article></div>`;
 $("#people").innerHTML=`<small>Дхарма-чакра</small><div class="people-heading"><h1>Марги · ${people.length}</h1>${add}</div><div class="dc-buttons"><input type="search" id="search" placeholder="Имя или контакт" oninput="dcLists()"><select id="curatorFilter" aria-label="Куратор" onchange="dcLists()"></select></div><div id="peopleList"></div>`;
 renderCuratorFilter();
 if([...$("#curatorFilter").options].some(o=>o.value===filter))$("#curatorFilter").value=filter;
 $("#search").value=search;
 $("#care").innerHTML=`<small>Дхарма-чакра</small><h1>Забота сегодня</h1><p>Учитываем только проведённые встречи с заполненным списком. Откройте карточку, чтобы выбрать сообщение и записать ответ.</p><select aria-label="Чьи подопечные" id="dcScope" onchange="dcScope=this.value;dcLists()"><option value="all">Вся команда</option><option value="mine">Мои</option><option value="none">Без куратора</option></select><div id="dcQueue"></div>`;
 $("#dcScope").value=dcScope;
 dcLists();
 $("#events").innerHTML=`<small>Дхарма-чакра</small><h1>Встречи</h1><article class="card"><h2>Дни недели</h2><div class="weekday-grid">${weekdays.map(([label,day])=>`<label class="${days.includes(day)?"on":""}"><input type="checkbox" ${days.includes(day)?"checked":""} onchange="dcWeekday(this,${day})"><span>${label}</span></label>`).join("")}</div></article>
 <div class="dc-buttons">${meeting}</div>${state.events.map(e=>`<details class="card"><summary>${dcDate(e.held_on)} · Пришли ${e.ids.size}</summary><p>${people.filter(p=>e.ids.has(p.id)).map(p=>h(p.first)).join(", ")||"Никто не пришёл"}</p><button onclick="dcMeeting('${e.held_on}')">Изменить отметки</button></details>`).join("")}`;
 const recent=state.events.filter(e=>e.held_on>dcDay(today,-30));
 $("#analytics").innerHTML=`<small>Дхарма-чакра · 30 дней</small><h1>Аналитика</h1><article class="card"><h2>Встреч · ${recent.length}</h2><p>Уникальных участников · ${new Set(recent.flatMap(e=>[...e.ids])).size}</p><p>Всего посещений · ${recent.reduce((n,e)=>n+e.ids.size,0)}</p></article><h2>Посещения за 30 дней</h2>`+people.map(p=>`<button class="dc-row" onclick="dcCard(${p.id})"><b>${h(p.first)}</b><span>${recent.filter(e=>e.ids.has(p.id)).length}</span></button>`).join("")
}
function dcLists(){
 const q=$("#search").value.toLowerCase();
 $("#peopleList").innerHTML=state.people.filter(p=>matchesCurator(p)&&(p.first+" "+p.contact).toLowerCase().includes(q)).map(dcLine).join("")||'<p>Список пуст</p>';
 $("#dcQueue").innerHTML=state.people.filter(p=>dcPlan(p).kind&&(dcScope==="all"||(dcScope==="mine"?p.curatorId===state.user.id:!p.curatorId))).map(dcLine).join("")||'<p>Пока нет поводов для связи</p>'
}
function dcDialog(title,content,submit,save){
 let dialog=$("#dcDialog");
 if(!dialog){dialog=document.createElement("dialog");dialog.id="dcDialog";document.body.append(dialog)}
 dialog.innerHTML=`<form><button type="button" class="x" aria-label="Закрыть" onclick="dcDialogClose()">×</button><h2>${h(title)}</h2>${content}<div id="dcError" role="alert"></div><footer><button type="button" onclick="dcDialogClose()">Закрыть</button><button type="submit" class="primary">${submit}</button></footer></form>`;
 dialog.querySelector("form").onsubmit=e=>{e.preventDefault();dcSave(e.submitter,save)};
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0
}
function dcDialogClose(){$("#dcDialog").close()}
async function dcSave(button,action){
 const form=button.closest("form");
 button.disabled=true;
 try{
  const result=await action();
  if(result===false)return;
  if(form?.isConnected)dcDialogClose();
  await load(currentCity);toast("Сохранено")
 }catch(e){
  const msg=friendlyError(e);
  if(form?.isConnected)$("#dcError").textContent=msg;
  else {toast(msg);if(button.type==="checkbox")button.checked=!button.checked}
 }finally{button.disabled=false}
}
function dcGrant(box,id){
 const u=state.users.find(x=>x.id===id);
 return dcSave(box,()=>one(box.checked?db.from("dc_access").insert({user_id:id,city_id:u.cityId}):db.from("dc_access").delete().eq("user_id",id).select("user_id").single()))
}
function dcWeekday(box,weekday){
 const city_id=Number(currentCity);
 return dcSave(box,()=>one(box.checked?db.from("dc_schedule").insert({city_id,weekday}):db.from("dc_schedule").delete().match({city_id,weekday}).select("weekday").single()))
}
function dcEdit(id){
 const p=dcMember(id),{options,hint}=curatorOptions(currentCity,p?.curatorId);
 dcDialog(p?"Данные участника":"Добавить марга",`
 <p>Дхарма-чакра · ${h(cityName(currentCity))}</p>
 <label>Имя<input id="dcName" required maxlength="160" value="${h(p?.first)}"></label>
 <label>Контакт<input id="dcContact" maxlength="240" value="${h(p?.contact)}"></label>
 <label>Куратор<select id="dcCurator" ${hint?"disabled":""}>${options}</select><small>${h(hint)}</small></label>
 <label>Начало учёта<input id="dcStart" type="date" required max="${dcToday()}" value="${p?.joined_on||dcToday()}"></label>
 <label>Заметка<textarea id="dcNote" maxlength="1500">${h(p?.note)}</textarea></label>
 ${p?'<button class="danger" type="button" onclick="dcRemove(this,'+p.id+')">Удалить участника</button>':""}`,"Сохранить",async()=>{
  const full_name=$("#dcName").value.trim(),contact=$("#dcContact").value.trim();
  if(!full_name)throw Error("Укажите имя");
  if(state.people.some(x=>x.id!==id&&x.first.toLowerCase()===full_name.toLowerCase())&&!confirm("Такое имя уже есть. Сохранить ещё одну карточку?"))return false;
  const fields={full_name,contact,joined_on:$("#dcStart").value,note:$("#dcNote").value.trim()};
  if(!hint)fields.curator_id=$("#dcCurator").value||null;
  if(!p)return one(db.from("dc_members").insert({...fields,city_id:Number(currentCity)}));
  let change=db.from("dc_members").update(fields).eq("id",id);
  change=p.curatorId?change.eq("curator_id",p.curatorId):change.is("curator_id",null);
  if(!await one(change.select("id").maybeSingle()))throw Error("Назначение изменилось. Обновите страницу.")
 })
}
function dcRemove(button,id){
 if(confirm("Удалить карточку, отметки и историю общения этого участника?"))dcSave(button,()=>one(db.from("dc_members").delete().eq("id",id).select("id").single()))
}
function dcMeeting(day=dcToday()){
 const existing=state.events.find(e=>e.held_on===day);
 const selected=new Set(existing?.ids||[]);
 const args={target:Number(currentCity),day_key:day,expected_version:existing?.version||0};
 dcDialog("Дхарма-чакра",`<label>Дата встречи<input id="dcDay" type="date" required max="${dcToday()}" value="${day}"></label>
 <details open><summary id="dcTotal"></summary>
 <input id="dcSearch" type="search" placeholder="Найти участника">
 <div id="dcChecks"></div></details>
 ${existing?'<button type="button" class="danger" id="dcRemoveMeeting">Удалить встречу</button>':""}`,"Сохранить",()=>{
  if($("#dcDay").value!==day)throw Error("Проверьте выбранную дату");
  if(!selected.size&&!confirm("Сохранить проведённую встречу без участников? Всем будет засчитан пропуск."))return false;
  return one(db.rpc("dc_save_meeting",{...args,attendees:[...selected]}))
 });
 const count=()=>$("#dcTotal").textContent="Пришли · "+selected.size+" из "+state.people.length;
 const list=()=>{
  const q=$("#dcSearch").value.toLowerCase();
  $("#dcChecks").innerHTML=state.people.filter(p=>p.first.toLowerCase().includes(q)).map(p=>`<label class="dc-grant"><input type="checkbox" value="${p.id}" ${selected.has(p.id)?"checked":""}><span>${h(p.first)}${curatorLine(p)}</span></label>`).join("")||"Нет участников";
  count()
 };
 $("#dcSearch").oninput=list;
 $("#dcChecks").onchange=e=>{const box=e.target;selected[box.checked?"add":"delete"](Number(box.value));count()};
 $("#dcDay").onchange=e=>{if(e.target.value&&e.target.validity.valid)dcMeeting(e.target.value)};
 if(existing)$("#dcRemoveMeeting").onclick=e=>{if(confirm("Удалить встречу и её отметки?"))dcSave(e.target,()=>one(db.rpc("dc_save_meeting",{...args,attendees:[],remove_meeting:true})))};
 list()
}
function dcCard(id){
 const p=dcMember(id),plan=dcPlan(p),scripts=dcScripts(p);
 const choices=plan.stopped?["resume"]:["sent","ok","help","later","pause","stop"];
 dcDialog(p.first,`<button type="button" onclick="dcEdit(${id})">Изменить карточку</button>
 <p>${h(p.contact)}${curatorLine(p)}</p><p>${h(p.note)}</p>
 <details><summary>Посещения · ${p.dates.length}</summary>${p.dates.map(dcDate).join(" · ")||"Пока нет"}</details>
 <h3>${plan.reason}</h3>
 ${plan.stopped?"<p>Возобновляйте общение только по просьбе участника.</p>":`
 <details ${plan.kind?"open":""}><summary>Варианты разговора</summary>
 <label>Ситуация<select id="dcScript">${Object.entries(scripts).map(([key,[label]])=>`<option value="${key}" ${plan.kind===key?"selected":""}>${label}</option>`).join("")}</select></label>
 <textarea rows="5" id="dcText"></textarea><button type="button" id="dcCopy">Скопировать текст</button>
 <p>Исправьте обращение под себя. Если человеку неудобно говорить, предложите паузу. Сообщения отправляете вы сами.</p></details>`}
 <label>Итог<select id="dcOutcome">${choices.map(k=>`<option value="${k}">${dcOutcomes[k]}</option>`).join("")}</select></label>
 <label id="dcWhen" hidden>Вернуться к разговору<input type="date" id="dcDue" min="${dcDay(dcToday(),1)}"></label>
 <label>О чём договорились<textarea id="dcResult" maxlength="1500"></textarea></label>
 <details><summary>История общения · ${p.log.length}</summary>${p.log.map(c=>`<p>${dcDate(dateKey(c.created_at))} · ${dcOutcomes[c.outcome]} ${h(c.note)} ${c.follow_up?" · "+dcDate(c.follow_up):""}</p>`).join("")}</details>`,"Записать итог",()=>{
  return one(db.from("dc_contacts").insert({member_id:id,city_id:p.cityId,outcome:$("#dcOutcome").value,note:$("#dcResult").value.trim(),follow_up:$("#dcWhen").hidden?null:$("#dcDue").value}))
 });
 if(!plan.stopped){
  const update=()=>$("#dcText").value=scripts[$("#dcScript").value][1];
  $("#dcScript").onchange=update;update();
  $("#dcCopy").onclick=async e=>{const button=e.target;try{await navigator.clipboard.writeText($("#dcText").value);button.textContent="Скопировано"}catch{$("#dcText").select();button.textContent="Скопируйте выделенный текст"}};
  $("#dcOutcome").onchange=e=>{
   const due=["later","help","pause"].includes(e.target.value);
   $("#dcWhen").hidden=!due;$("#dcDue").required=due;
   $("#dcDue").value=due?dcDay(dcToday(),e.target.value==="pause"?30:7):""
  }
 }
}
