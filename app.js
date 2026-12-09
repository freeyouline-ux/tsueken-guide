'use strict';
async function loadSiteData(){
 const paths={
  "config": "site-config.json",
  "servers": "servers.json",
  "timeline": "timeline.json",
  "recurring": "recurring-events.json",
  "skills": "skills.json",
  "classes": "classes.json",
  "skillGrowth": "skill-growth.json",
  "skillShapes": "skill-range-shapes.json",
  "equipmentOptions": "equipment-options.json",
  "equipmentSets": "equipment-sets.json",
  "equipmentAppearances": "equipment-appearances.json",
  "destiny": "destiny.json",
  "monsters": "monsters.json"
};
 const results=await Promise.all(Object.entries(paths).map(async([key,name])=>{
  let response;try{response=await fetch(new URL('data/'+name,document.baseURI),{cache:'no-store'});}catch{throw new Error(name+' を読み込めません。ZIPを展開し、start-local.bat で起動するか、フォルダー一式をWebサーバーに配置してください。');}
  if(!response.ok)throw new Error(name+' の読み込みに失敗しました（HTTP '+response.status+'）。');
  try{return [key,await response.json()];}catch{throw new Error(name+' のJSON形式を確認してください。');}
 }));return Object.fromEntries(results);
}
async function startHanataba(){
 const files=await loadSiteData();

const DATA={...files.config,events:files.timeline}, $=s=>document.querySelector(s), MS=86400000;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stamp=s=>Date.parse(s+'T00:00:00Z'),add=(s,n)=>new Date(stamp(s)+n*MS).toISOString().slice(0,10),pretty=s=>s?new Intl.DateTimeFormat('ja-JP',{timeZone:'UTC',month:'2-digit',day:'2-digit',weekday:'short',year:'numeric'}).format(new Date(stamp(s))):'条件達成時・日付未確定';
const labels=['ノーマル','ハード','ナイトメア','ヘル','アビス'],power=v=>typeof v==='number'?(v>=1e9?+(v/1e9).toFixed(3)+'B':v>=1e6?+(v/1e6).toFixed(3)+'M':v>=1e3?+(v/1e3).toFixed(3)+'K':String(v)):v==='X'?'対象外':v==='－'?'制限なし':v??'未記載';
const hiddenSeasons=new Set(['S7']);
const seasonIsVisible=season=>!hiddenSeasons.has(season);
const visibleSeasonAt=date=>{const season=phaseAt(date);return seasonIsVisible(season)?season:'all';};
const foldedSeasons=new Set(['S0','S1','S2','S4','S5','S6','S7']);
let selected=null,active='S3',events=[];

const defaultServerId = '9002901';
const serverStorageKey = 'hanataba.server.v1';
const servers = new Map(files.servers.servers.map(server => [server.id, server]));
const serverSelect = $('#site-server-select');
let currentServer = servers.get(defaultServerId);
try {
  currentServer = servers.get(localStorage.getItem(serverStorageKey)) || currentServer;
} catch (error) {
  console.warn('サーバーの選択を読み込めませんでした。', error);
}

const starts = {};
let phaseStarts = {};
const estimateOffsets = {
  S6: Math.round((stamp(DATA.starts.S6) - stamp(DATA.starts.S5)) / MS),
  S7: Math.round((stamp(DATA.starts.S7) - stamp(DATA.starts.S6)) / MS),
};

function phaseAt(date) {
  return Object.keys(phaseStarts).filter(season => phaseStarts[season] <= date).at(-1) || 'S0';
}

function updateServerSchedule() {
  const { id, realm, openDate, openTime, seasonStarts } = currentServer;
  const isHanataba = id === defaultServerId;
  Object.assign(starts, isHanataba ? DATA.starts : {
    S0: openDate,
    S1: openDate,
    S2: seasonStarts.S2,
    S3: seasonStarts.S3,
    S4: seasonStarts.S4,
    S5: seasonStarts.S5,
    S6: seasonStarts.S6 || add(seasonStarts.S5, estimateOffsets.S6),
  });
  if (!isHanataba) starts.S7 = seasonStarts.S7 || add(starts.S6, estimateOffsets.S7);
  phaseStarts = { ...starts, S1: isHanataba ? add(starts.S1, 11) : seasonStarts.S1 };
  const forecast = ['S6', 'S7'].filter(season => seasonIsVisible(season) && (isHanataba ? DATA.forecastSeasons[season] : !seasonStarts[season]));
  serverSelect.value = id;
  $('#site-realm').textContent = realm;
  $('#server-open-date').textContent = openDate.replaceAll('-', '/') + (openTime ? ' ' + openTime : '');
  $('#server-schedule-note').textContent = forecast.length ? forecast.join('・') + 'の開始日は推定です。' : '';
}

const serverGroups = new Map();
for (const server of servers.values()) {
  if (!serverGroups.has(server.realm)) {
    const group = document.createElement('optgroup');
    group.label = server.realm;
    serverGroups.set(server.realm, group);
    serverSelect.append(group);
  }
  serverGroups.get(server.realm).append(new Option(server.name + ' · ' + server.id, server.id));
}
updateServerSchedule();

$('#reference').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function makeRecurringEvents(){
 const source=files.recurring,schedule=source.schedule,definitions=source.definitions;
 const base=schedule.anchorDate||add(starts[schedule.anchorSeason],schedule.anchorDay-1),result=source.events.filter(e=>!e.weekly).map(e=>({...e,date:e.day?add(starts[e.season],e.day-1):null}));
 for(let period=schedule.firstPeriod;period<=schedule.lastPeriod;period++){
  const date=add(base,(period-schedule.firstPeriod)*schedule.intervalDays),season=phaseAt(date),day=Math.round((stamp(date)-stamp(starts[season]))/MS)+1;
  const known=source.events.filter(e=>e.weekly&&e.period===period),rotation=definitions.cycle,cycleName=rotation.sequence[((period-rotation.anchorPeriod)%rotation.sequence.length+rotation.sequence.length)%rotation.sequence.length];
  const treasure=known.find(e=>e.type==='秘宝')||{id:1000000+period*2,name:definitions.treasure.name+' 第'+period+'期',type:'秘宝',period,reward:'未設定',provisional:true};
  const cycle=known.find(e=>e.type==='イベント')||{id:1000001+period*2,name:cycleName,type:'イベント',period,provisional:true};
  result.push({...treasure,date,season,day},{...cycle,date,season,day});
 }return result;
}
function formatUnlockRequirements(note){
 return note.split('。')
  .map(sentence=>sentence.split(/\s*\/\s*/).filter(item=>!item.includes('未記載')).join(' / '))
  .map(sentence=>sentence.split('、').filter(item=>!/[×x]\s*[0０](?:個)?\s*$/.test(item)).join('、'))
  .filter(Boolean).join('。');
}
function rebuild(){
 const scheduled=DATA.events.filter(e=>!e.limited&&(!e.fixedDate||e.fixedDate>=starts.S0)).map(e=>{
  const season=e.fixedDate?phaseAt(e.fixedDate):e.season;
  const seasonDate=e.day?add(starts[season],e.day-1):null;
  const date=e.fixedDate||(e.availableFrom&&(!seasonDate||e.availableFrom>seasonDate)?e.availableFrom:seasonDate);
  const day=date&&(e.fixedDate||date!==seasonDate)?Math.floor((stamp(date)-stamp(starts[season]))/MS)+1:e.day;
  const note=e.type==='転職・解放'&&e.note?formatUnlockRequirements(e.note):e.note;
  return {...e,season,day,date,note};
 });
 const recurring=makeRecurringEvents().map(e=>({...e,id:2000000+e.period*2+Number(e.type==='イベント')}));
 events=[...scheduled,...recurring].filter(e=>seasonIsVisible(e.season));
}
function timelineEventName(e){return e.period?weeklyName(e):e.name;}
function timelineEventReward(e){return e.reward||(e.period&&e.type==='イベント'?CYCLE_REWARDS[e.name]:'');}
function scheduleLabel(e){return e.provisional&&Number(e.season.slice(1))<6?'仮':'';}
function tags(e){return `<span class="tag">${esc(e.type)}</span>${scheduleLabel(e)?'<span class="tag gold">'+scheduleLabel(e)+'</span>':''}`;}
const showEventNoteHeading=e=>!['ダンジョン','マップ','ガチャ'].includes(e.type);
function eventDisplayNote(value){return String(value||'').replace(/[（(]原文[^）)]*[）)]/g,'').split('。').filter(s=>s&&!/Excel|Web掲載|資料間|仮定|予測|仮計算|推定|先行|海外版|正式日程待ち|原文で/.test(s)).join('。');}
const hasPowerRequirement=value=>value!=null&&value!=='X';
const dungeonArtworkIds=new Set([0,1,2,3,5,6,7,9,11,13,14,15,17,19,21,23,24,25,26,28,30,31,33,34,36,38,40,41,43,44,45,46,48,50,51,53]);
const mapArtworkIds=new Set([4,8]);
function timelineArtwork(e){
 const folder=e.type==='ダンジョン'&&dungeonArtworkIds.has(e.id)?'dungeons':e.type==='マップ'&&mapArtworkIds.has(e.id)?'maps':e.type==='幻獣追加'&&e.officialPostId?'beasts':'';
 return folder?` data-timeline-art style="--timeline-art: url(assets/${folder}/${e.id}.jpg)"`:'';
}
const recurringArtworkByName = new Map([
 ['ビンゴ抽選会', 'bingo'],
 ['フィネックの謎かけ', 'fineck'],
 ['ラッキースクラッチ', 'lucky-scratch'],
]);
function recurringArtwork(e){
 return e.type==='秘宝'?'treasure':recurringArtworkByName.get(e.name)||'';
}
function timelineArtworkAttribute(e){
 const art=recurringArtwork(e);
 return art?' data-recurring-art="'+art+'"':timelineArtwork(e);
}
function timelineArtworkImage(e){
 const art=recurringArtwork(e);
 return art?'<img class="recurring-art-image" src="assets/events/'+art+'.png" alt="" decoding="async" loading="lazy">':'';
}
function officialEventLink(e){
 if(!/^\d{19}$/.test(e.officialPostId||''))return '';
 const label=e.type==='ダンジョン'?'公式Xでダンジョン情報を見る':'公式Xで幻獣情報を見る';
 return '<p class="official-event-link"><a href="https://x.com/tsueken_JP/status/'+e.officialPostId+'" target="_blank" rel="noopener noreferrer">'+label+'</a></p>';
}
function detail(id){selected=id;const e=events.find(e=>e.id===id);if(!e){$('#detail').innerHTML='<div class="content">表示条件に合う予定がありません。</div>';return;}$('#detail').innerHTML=`<div class="cover"${timelineArtworkAttribute(e)}>${timelineArtworkImage(e)}<button class="close" aria-label="閉じる">×</button><span class="tag">${e.season} · ${esc(DATA.names[e.season])}</span><h2>${esc(timelineEventName(e))}${scheduleLabel(e)?'（'+scheduleLabel(e)+'）':''}</h2>${tags(e)}</div><div class="content">${officialEventLink(e)}${e.type==='転職・解放'&&!e.date?'':`<section><h3>時間位置</h3><div class="value">${e.day?e.season+'シーズン '+e.day+'日目<br>':''}<b>${pretty(e.date)}</b></div></section>`}${timelineEventReward(e)?`<section><h3>${e.type==='秘宝'?'5級報酬':'報酬'}</h3><div class="reward">${esc(timelineEventReward(e))}</div><p class="note">${esc(e.kind)}</p></section>`:''}${e.type==='ダンジョン'&&e.power?.some(hasPowerRequirement)?`<section><h3>戦力条件</h3><table>${labels.map((n,i)=>hasPowerRequirement(e.power[i])?`<tr><td>${n}</td><td>${power(e.power[i])}</td></tr>`:'').join('')}</table></section>`:''}${e.level?`<section><h3>キャラクターレベル</h3><div class="value">Lv${e.level}</div></section>`:''}${e.type==='転職・解放'&&!e.featureUnlock?`<section><h3>スキル・職業変更を確認</h3><div class="reference-links"><button type="button" data-open-combat="skills" data-combat-tier="${eventCombatTier(e)}">スキル一覧を開く</button><button type="button" data-open-combat="change" data-combat-tier="${eventCombatTier(e)}">職業変更の対応表を開く</button></div></section>`:''}${e.type!=='秘宝'&&eventDisplayNote(e.note)?`<section>${!showEventNoteHeading(e)?'':'<h3>条件・備考</h3>'}<div class="value">${esc(eventDisplayNote(e.note))}</div></section>`:''}</div>`;document.querySelectorAll('[data-event]').forEach(b=>b.classList.toggle('selected',+b.dataset.event===id));}
function drawReferencePosition(ref){
 const season=visibleSeasonAt(ref),beforeOpen=ref&&ref<starts.S0;
 const position=$('#position');
 position.disabled=!ref||beforeOpen||season==='all';
 position.textContent=!ref?'基準日を選択':beforeOpen?'開設前':season==='all'?'掲載範囲外':season+' '+(Math.floor((stamp(ref)-stamp(starts[season]))/MS)+1)+'日目';
 const info=$('#position-info');
 info.hidden=!ref||beforeOpen;
 const serverDay=Math.floor((stamp(ref)-stamp(currentServer.openDate))/MS)+1;
 info.textContent=info.hidden?'':'サーバ開放日数：'+serverDay+'日目'+(season==='all'?'':' · '+DATA.names[season]);
}
function placeTimelineFollowers(sorted){
 const visibleIds=new Set(sorted.map(e=>e.id));
 const followers=new Map();
 for(const e of sorted){
  if(!visibleIds.has(e.displayAfterId))continue;
  if(!followers.has(e.displayAfterId))followers.set(e.displayAfterId,[]);
  followers.get(e.displayAfterId).push(e);
 }
 return sorted.flatMap(e=>visibleIds.has(e.displayAfterId)?[]:[e,...(followers.get(e.id)||[])]);
}
function draw(){drawWeekly();const q=$('#query').value.toLowerCase(),t=$('#type').value,ref=$('#reference').value;$('#tabs').innerHTML=[['all','全シーズン'],...Object.entries(DATA.names).filter(([season])=>seasonIsVisible(season))].map(([s,n])=>`<button type="button" data-season="${s}" aria-pressed="${active===s}" class="${active===s?'active':''}">${s==='all'?'全シーズン':s+' '+n}</button>`).join('');drawReferencePosition(ref);const list=placeTimelineFollowers(events.filter(e=>(active==='all'||e.season===active)&&(t==='すべて'||e.type===t)&&(!$('#future').checked||e.type==='転職・解放'||e.date&&e.date>=ref)&&[timelineEventName(e),timelineEventReward(e),e.type==='秘宝'?'':e.note].join(' ').toLowerCase().includes(q)).sort((a,b)=>a.season.localeCompare(b.season)||Number(b.type==='転職・解放')-Number(a.type==='転職・解放')||(a.date||'9999').localeCompare(b.date||'9999')||(!a.date&&!b.date&&a.type==='転職・解放'&&b.type==='転職・解放'?(a.level??0)-(b.level??0):0)||a.id-b.id));$('#count').textContent=list.length+'件';if(!list.some(e=>e.id===selected))selected=(list.find(e=>e.date>=ref)||list[0])?.id;let last='';$('#list').innerHTML=list.map(e=>{const head=last!==e.season?`${last?'</div></details>':''}<details class="season-collapse" data-fold-season="${e.season}" ${foldedSeasons.has(e.season)?'':'open'}><summary class="seasonhead" data-season-art="${e.season}">${e.season} ${esc(DATA.names[e.season])}<span class="fold-hint">クリックで開閉</span></summary><div class="season-events">`:'';last=e.season;return head+`<div class="event"><div class="day">${e.season}<b>${e.day||(e.level?'Lv':'—')}</b>${e.day?'日目':e.level||'条件'}</div><button class="card" data-event="${e.id}"${e.type==='幻獣追加'?'':timelineArtworkAttribute(e)}>${timelineArtworkImage(e)}<div class="cardtop"${e.type==='幻獣追加'?timelineArtwork(e):''}><b>${esc(timelineEventName(e))}${scheduleLabel(e)?'（'+scheduleLabel(e)+'）':''}</b>${e.type==='転職・解放'&&!e.date?'':`<time class="date">${pretty(e.date)}</time>`}</div>${tags(e)}${e.type==='転職・解放'&&e.note?`<div class="unlock-conditions"><strong>解放条件</strong><div>${esc(e.note)}</div></div>`:''}${timelineEventReward(e)?`<div class="reward">${esc(timelineEventReward(e))}</div>`:''}${e.type!=='転職・解放'&&e.type!=='秘宝'&&eventDisplayNote(e.note)?`<div class="unlock-conditions">${!showEventNoteHeading(e)?'':'<strong>条件・備考</strong>'}<div>${esc(eventDisplayNote(e.note))}</div></div>`:''}${e.power?`<div class="powers">${e.power.map((v,i)=>!hasPowerRequirement(v)?'':`<span>${labels[i]} ${power(v)}</span>`).join('')}</div>`:''}</button></div>`;}).join('')+(list.length?'</div></details>':'')||'<div class="empty">該当する予定がありません。</div>';detail(selected);}
$('#tabs').onclick=ev=>{const b=ev.target.closest('[data-season]');if(b){active=b.dataset.season;if(active!=='all')foldedSeasons.delete(active);draw();}};$('#list').onclick=ev=>{const b=ev.target.closest('[data-event]');if(b){detail(+b.dataset.event);if(matchMedia('(max-width:760px)').matches)$('#detail').classList.add('open');}};$('#detail').onclick=ev=>{if(ev.target.closest('.close'))$('#detail').classList.remove('open');};document.onkeydown=e=>{if(e.key==='Escape')$('#detail').classList.remove('open');};for(const id of ['query','type','reference','future'])$('#'+id).addEventListener(id==='query'?'input':'change',draw);
const WEB_NAMES={'虹彩の星霊':'幻獣-虹彩の星霊','跋淵の砦':'羽の国-アビスフォート','天穹の聖約':'羽の国II古代遺物ガチャ-天穹の聖約','浄化の庭':'羽の国-浄化の庭','秩序の神殿':'羽の国-秩序の神殿','陽炎の尖塔':'羽の国-炎陽の尖塔','君臨の巣':'羽の国-君臨の巣窟'};
const CYCLE_REWARDS=files.recurring.definitions.rewards;
function weeklyName(e){if(e.type==='秘宝')return '秘宝大作戦-第'+e.period+'期';if(e.type==='イベント'&&e.period<=32){const n=e.name==='フィネックの謎かけ'?(e.period-1)/3:e.name==='ビンゴ抽選会'?(e.period+1)/3:e.period/3;return e.name+'-第'+Math.round(n)+'期';}return WEB_NAMES[e.name]||e.name;}
function weeklyInfo(e){if(e.type==='秘宝')return '秘宝：'+(e.reward||'未記載');if(e.type==='イベント')return CYCLE_REWARDS[e.name]?'報酬：'+CYCLE_REWARDS[e.name]:'';if(e.type==='ダンジョン'&&e.power)return '戦力条件：'+e.power.map((v,i)=>!hasPowerRequirement(v)?'':labels[i]+' '+power(v)).filter(Boolean).join('／');return '';}
function drawWeekly(){const ref=$('#reference').value;if(!ref)return;const weekday=new Date(stamp(ref)).getUTCDay(),monday=add(ref,-((weekday+6)%7));const md=s=>s.slice(5).replace('-','/');let result='<h2>'+esc(currentServer.name)+'（'+esc(currentServer.id)+'）の週間予定</h2><div class="week-grid">';for(let i=0;i<2;i++){const first=add(monday,i*7),last=add(first,6),items=events.filter(e=>e.date&&e.date>=first&&e.date<=last&&e.type!=='転職・解放').sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id);result+='<section class="week-col"><h3>'+(i?'来週':'今週')+'（'+md(first)+'〜'+md(last)+'）</h3>'+(items.length?'<ul>'+items.map(e=>'<li><strong>'+md(e.date)+' '+esc(weeklyName(e))+(scheduleLabel(e)?'（'+scheduleLabel(e)+'）':'')+'</strong>'+(weeklyInfo(e)?'<small>'+esc(weeklyInfo(e))+'</small>':'')+'</li>').join('')+'</ul>':'<p class="note">この週に始まる掲載済みの予定はありません。</p>')+'</section>';}$('#weekly').innerHTML=result+'</div>';}

document.querySelector('#list').addEventListener('toggle',e=>{const target=e.target;if(!target.matches('details[data-fold-season]'))return;const season=target.dataset.foldSeason;if(target.open)foldedSeasons.delete(season);else foldedSeasons.add(season);},true);

function nearestReferenceEvent(list,ref){const dated=list.filter(e=>e.date).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id);return dated.find(e=>e.date===ref)||dated.filter(e=>e.date<ref).at(-1)||dated[0];}
document.querySelector('#position').addEventListener('click',()=>{
 const ref=$('#reference').value;if(!ref)return;
 const current=visibleSeasonAt(ref);
 if(current==='all')return;
 const target=nearestReferenceEvent(events.filter(e=>e.season===current),ref);
 active=current;foldedSeasons.delete(current);$('#query').value='';$('#type').value='すべて';$('#future').checked=false;
 if(target)selected=target.id;draw();
 const node=target?document.querySelector('[data-event="'+target.id+'"]'):document.querySelector('[data-fold-season="'+current+'"] summary');
 if(node){node.focus({preventScroll:true});node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});}
});

if (currentServer.id !== defaultServerId) {
  active = visibleSeasonAt($('#reference').value);
  foldedSeasons.delete(active);
}
rebuild();draw();
const COMBAT={...files.skills,...files.skillGrowth,shapes:files.skillShapes,classes:files.classes};
const skillById=Object.fromEntries(COMBAT.skills.map(s=>[s.id,s]));
const combatClasses=COMBAT.classes,rankText={Rare:'R',Epic:'SR',Legendary:'SSR',Mythic:'UR',Divine:'LR',Immortal:'ER'};
function refillCombatClasses(){
 const tier=Number(document.querySelector('#combat-tier').value),select=document.querySelector('#combat-class'),previous=select.value;
 const entries=Object.entries(combatClasses).filter(([,c])=>c.tier===tier);
 select.innerHTML=entries.length?'<option value="all">すべて</option>'+entries.map(([id,c])=>'<option value="'+id+'">'+esc(c.name)+'</option>').join(''):'<option value="">未掲載</option>';
 select.disabled=!entries.length;if(previous==='all'&&entries.length||entries.some(([id])=>id===previous))select.value=previous;
}
function eventCombatTier(e){const match=String(e.name||'').match(/(\d+)次/);return match?Number(match[1]):Math.max(1,Number(e.season.slice(1))+2);}
function openCombatFromTimeline(mode,tier){
 tier=Math.max(1,Math.min(9,Number(tier)||1));
 document.querySelector('#combat-tier').value=String(tier);refillCombatClasses();document.querySelector('#combat-search').value='';document.querySelector('#combat-kind').value='all';combatSkills();
 document.querySelector('#change-tier').value=String(tier);refillChange();
 document.querySelector('#detail').classList.remove('open');setMainTab(mode);
 document.querySelector('#combat-page').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
function combatOptions(){document.querySelector('#combat-tier').innerHTML=Array.from({length:9},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'次職</option>').join('');refillCombatClasses();document.querySelector('#combat-rank').innerHTML=Object.entries(COMBAT.ranks).map(([id,n])=>'<option value="'+id+'">'+esc(n.replace(/Rare|Epic|Legendary|Mythic|Divine|Immortal/g,x=>rankText[x]))+'</option>').join('');document.querySelector('#change-tier').innerHTML=Array.from({length:9},(_,i)=>'<option>'+ (i+1)+'</option>').join('');document.querySelector('#change-tier').value='4';}
function classSkillIds(id){const out=[];for(let n=0;id&&combatClasses[id]&&n<10;n++){const c=combatClasses[id];for(const [g,ids] of c.groups)out.push(...ids);id=c.pre;}return [...new Set(out)];}
function combatNumber(n,percent=false){if(!Number.isFinite(n))return '—';return Number(n.toFixed(2)).toLocaleString('ja-JP')+(percent?'%':'');}
function combatScaledValue(f,key,rank,level,character){
 if(f.vals?.[rank]?.[key]!==undefined)return f.vals[rank][key];
 const factor=f.lmult?.[rank]?.[key],group=f.lgroup?.[key],curve=COMBAT.levelMap[group]?.[character],column=COMBAT.curves[curve]?.[f.lkey?.[key]||key];
 return factor!==undefined&&column?.[level]!=null?factor*column[level]:undefined;
}
function combatValueRows(s,rank,level,character){
 const f=s.facts||{},pairs=new Set(Object.values(f.pair||{})),keys=Object.keys(f.labels||{}).filter(k=>!pairs.has(k)).sort((a,b)=>(f.order?.[b]||0)-(f.order?.[a]||0));
 const rows=keys.flatMap(k=>{const value=combatScaledValue(f,k,rank,level,character);if(value===undefined)return [];const mate=f.pair?.[k],fixed=mate?combatScaledValue(f,mate,rank,level,character):undefined;return [[f.labels[k],combatNumber(value,f.pct?.[k])+(k==='CD'?'ターン':'')+(fixed!==undefined?' ＋ '+combatNumber(fixed):''),/SkillAttack|SkillCure|SkillShield/.test(k)]];});
 if(!rows.some(r=>r[0]==='クールタイム')&&s.cooldown!==undefined)rows.push(['クールタイム',combatNumber(s.cooldown)+'ターン',false]);
 return rows;
}
const combatAim={};
function combatShape(id){const a=COMBAT.shapes[id]||[],out=[];for(let i=0;i<a.length;i+=2)out.push([a[i],a[i+1]]);return out;}
function combatAreaGeometry(area,aim){
 const range=area.static?area.range:combatShape(area.r),hit=[],random=[];
 if(area.static)return {range,hit:area.hit,random,land:null};
 const [ax,ay]=aim,angle=Math.abs(ax)>=Math.abs(ay)&&ax!==0?(ax>0?-Math.PI/2:Math.PI/2):(ay<0?Math.PI:0),cos=Math.round(Math.cos(angle)),sin=Math.round(Math.sin(angle));
 const rotate=([x,y])=>{if(ax<0)x=-x;return [x*cos-y*sin,x*sin+y*cos];};
 let land=null;
 if(area.m){const [ox,oy]=rotate(area.m),distance=area.m[2],px=ax+ox,py=ay+oy;
  if(distance<0)land=[px,py];
  else if(distance>0&&!(area.m.length>4&&Math.abs(ax)+Math.abs(ay)>area.m[4])){const horizontal=Math.abs(px)>=Math.abs(py),sign=area.m[3]?1:-1;land=horizontal?[Math.sign(px)*distance*sign,0]:[0,Math.sign(py)*distance*sign];}
 }
 for(const [shape,anchor]of area.h||[]){const origin=anchor===0?aim:anchor===2?(land||[0,0]):[0,0];for(const cell of combatShape(shape)){const [x,y]=rotate(cell);hit.push([origin[0]+x,origin[1]+y]);}}
 for(const [pool,fromCaster,shape]of area.p||[]){const origin=fromCaster?[0,0]:aim;for(const p of combatShape(pool))for(const c of combatShape(shape)){const [x,y]=rotate([p[0]+c[0],p[1]+c[1]]);random.push([origin[0]+x,origin[1]+y]);}}
 return {range,hit,random,land};
}
function combatAreaHtml(s){
 if(!s.area)return '<p class="combat-muted">'+(s.kind==='秘術'?'範囲図なし。対象・発動条件は効果欄を確認できます。':'範囲図は未掲載です。対象・射程は効果欄を確認できます。')+'</p>';
 const a=s.area,range=a.static?a.range:combatShape(a.r),aim=combatAim[s.id]||range.find(([x,y])=>x===0&&y>0)||range[0]||[0,0],g=combatAreaGeometry(a,aim),all=[[0,0],...g.range,...g.hit,...g.random,...(g.land?[g.land]:[])];
 const half=Math.max(2,...all.map(([x,y])=>Math.max(Math.abs(x),Math.abs(y)))),size=half*2+1,cell=20,rangeSet=new Set(g.range.map(p=>p.join(','))),hitSet=new Set(g.hit.map(p=>p.join(','))),randomSet=new Set(g.random.map(p=>p.join(',')));let cells='';
 for(let y=half;y>=-half;y--)for(let x=-half;x<=half;x++){const key=x+','+y,isAimable=!a.static&&rangeSet.has(key),fill=hitSet.has(key)?'#ef8354':randomSet.has(key)?'#d7b549':rangeSet.has(key)?'#79b6d5':'#edf1f4';cells+='<rect x="'+((x+half)*cell+1)+'" y="'+((half-y)*cell+1)+'" width="18" height="18" rx="2" fill="'+fill+'"'+(isAimable?' data-aim="'+key+'" tabindex="0" role="button" aria-label="狙う位置 '+key+'"':'')+'>'+ '<title>'+key+(hitSet.has(key)?' 命中範囲':rangeSet.has(key)?' 射程':'')+'</title></rect>';}
 const center=([x,y])=>[(x+half)*cell+10,(half-y)*cell+10],caster=center([0,0]),target=center(aim);
 cells+='<circle cx="'+caster[0]+'" cy="'+caster[1]+'" r="6" fill="#23394d" stroke="white" stroke-width="2"/>';
 if(!a.static)cells+='<rect x="'+(target[0]-8)+'" y="'+(target[1]-8)+'" width="16" height="16" fill="none" stroke="#202d42" stroke-width="2"/>';
 if(g.land){const p=center(g.land);cells+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="#8a57ae"/>';}
 return '<div class="combat-area" data-area-id="'+s.id+'"><h4>射程・命中範囲</h4><svg viewBox="0 0 '+size*cell+' '+size*cell+'" aria-label="'+esc(s.name)+'の範囲図" style="max-width:'+Math.min(340,size*22)+'px">'+cells+'</svg><p class="combat-legend"><i style="background:#23394d"></i>自身 <i style="background:#79b6d5"></i>射程 <i style="background:#ef8354"></i>命中 '+(g.random.length?'<i style="background:#d7b549"></i>ランダム候補 ':'')+(g.land?'<i style="background:#8a57ae"></i>移動先':'')+'</p><small>'+(!a.static?'青いマスを押すと狙う位置を変更できます。':a.inferred?'効果説明から推定した範囲。':'基準位置で表示。')+'</small></div>';
}
const skillShare={active:false,tech:[],passive:[]};
function skillShareSelected(id){return skillShare.tech.includes(id)||skillShare.passive.includes(id);}
function skillShareNotice(message){document.querySelector('#skill-share-status').textContent=message;}
function skillShareToggle(id){
 const skill=skillById[id];if(!skill)return false;const key=skill.kind==='戦技'?'tech':'passive',list=skillShare[key],i=list.indexOf(id);
 if(i>=0)list.splice(i,1);else{if(list.length>=4){skillShareNotice(skill.kind+'は4つまで選べます。選択中のスキルを外してから追加してください。');return false;}list.push(id);}
 skillShareNotice('');renderSkillShare();combatSkills();return true;
}
function skillSharePayload(){return {v:1,title:document.querySelector('#skill-share-title').value.trim().slice(0,40),t:[...skillShare.tech],p:[...skillShare.passive],f:{tier:document.querySelector('#combat-tier').value,job:document.querySelector('#combat-class').value,rank:document.querySelector('#combat-rank').value,level:document.querySelector('#combat-level').value,character:document.querySelector('#combat-character').value}};}
function skillShareEncode(payload){const bytes=new TextEncoder().encode(JSON.stringify(payload));return 'HTSK1.'+btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
function skillShareDecode(input){
 let code=String(input||'').trim();if(code.length>12000)throw Error('共有内容が長すぎます。');
 if(!code.startsWith('HTSK1.')){try{code=new URL(code,location.href).hash.slice(1);code=new URLSearchParams(code).get('skills')||'';}catch{throw Error('共有URLまたは共有コードを入力してください。');}}
 if(!/^HTSK1\.[A-Za-z0-9_-]+$/.test(code))throw Error('共有URLまたは共有コードを確認してください。');
 let data;try{const base=code.slice(6).replaceAll('-','+').replaceAll('_','/');const binary=atob(base+'='.repeat((4-base.length%4)%4));data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0))));}catch{throw Error('共有内容を読み込めませんでした。');}
 if(!data||data.v!==1||!Array.isArray(data.t)||!Array.isArray(data.p))throw Error('対応していない共有形式です。');
 for(const [ids,kind]of [[data.t,'戦技'],[data.p,'秘術']])if(ids.length>4||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!skillById[id]||skillById[id].kind!==kind))throw Error('スキルの種類・個数を確認してください。戦技と秘術は各4つまでです。');
 if(!data.t.length&&!data.p.length)throw Error('スキルが選択されていません。');
 return {v:1,title:typeof data.title==='string'?data.title.slice(0,40):'',t:data.t,p:data.p,f:data.f&&typeof data.f==='object'?data.f:{}};
}
function renderSkillShare(){
 document.querySelector('#skill-share-panel').hidden=!skillShare.active;document.querySelector('#skill-share-open').setAttribute('aria-expanded',String(skillShare.active));document.querySelector('#skill-share-open').textContent=skillShare.active?'スキル共有を閉じる':'スキル共有';
 for(const [key,label]of [['tech','戦技'],['passive','秘術']])document.querySelector('#skill-share-'+key).innerHTML='<h4>'+label+' <span>'+skillShare[key].length+'/4</span></h4><ol>'+Array.from({length:4},(_,i)=>{const id=skillShare[key][i],s=skillById[id];return '<li>'+(s?'<span>'+esc(s.name)+'</span><button type="button" data-share-remove="'+id+'" aria-label="'+esc(s.name)+'を外す">×</button>':'<span class="share-empty">未選択</span>')+'</li>';}).join('')+'</ol>';
 document.querySelector('#skill-share-copy-url').disabled=!/^https?:$/.test(location.protocol);
 document.querySelector('#skill-share-local-note').hidden=/^https?:$/.test(location.protocol);
}
function skillShareUrl(payload){const url=new URL(location.href);url.hash=new URLSearchParams({skills:skillShareEncode(payload)}).toString();return url.href;}
async function skillShareCopy(mode){
 const payload=skillSharePayload();if(!payload.t.length&&!payload.p.length){skillShareNotice('共有するスキルを1つ以上選んでください。');return;}
 const code=skillShareEncode(payload),url=skillShareUrl(payload);let value=mode==='url'?url:mode==='code'?code:(payload.title||'スキル編成')+'\n戦技：'+(payload.t.map(id=>skillById[id].name).join(' ／ ')||'未選択')+'\n秘術：'+(payload.p.map(id=>skillById[id].name).join(' ／ ')||'未選択')+'\n\n'+(/^https?:$/.test(location.protocol)?url:'共有コード：'+code);
 document.querySelector('#skill-share-output').value=value;
 try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);skillShareNotice('コピーしました。');return;}}catch{}
 const area=document.querySelector('#skill-share-output');area.focus();area.select();try{if(document.execCommand('copy')){skillShareNotice('コピーしました。');return;}}catch{}
 skillShareNotice('下の共有内容を選択しました。コピーして送ってください。');
}
function skillShareApply(data){
 skillShare.tech=[...data.t];skillShare.passive=[...data.p];skillShare.active=true;document.querySelector('#skill-share-title').value=data.title;
 const f=data.f,tier=String(f.tier||'1');if(/^[1-9]$/.test(tier))document.querySelector('#combat-tier').value=tier;
 refillCombatClasses();const job=String(f.job||'all');if(job==='all'||combatClasses[job]?.tier===Number(document.querySelector('#combat-tier').value))document.querySelector('#combat-class').value=job;
 if(COMBAT.ranks[String(f.rank)])document.querySelector('#combat-rank').value=String(f.rank);
 if(Number.isFinite(Number(f.level)))document.querySelector('#combat-level').value=String(Math.max(1,Math.min(COMBAT.maxLevel,Math.trunc(Number(f.level)))));
 if(COMBAT.levelMap[1]?.[String(f.character)])document.querySelector('#combat-character').value=String(f.character);
 document.querySelector('#combat-kind').value='all';document.querySelector('#combat-search').value='';document.querySelector('#skill-share-only').checked=true;
 renderSkillShare();combatSkills();setMainTab('skills');skillShareNotice('共有されたスキル編成を読み込みました。');
}
function skillShareImport(input){try{skillShareApply(skillShareDecode(input));return true;}catch(error){skillShare.active=true;renderSkillShare();skillShareNotice(error.message);return false;}}

function skillIconHtml(id){
 const skillId=String(id);
 if(!/^\d+$/.test(skillId)||!Object.hasOwn(skillById,skillId))return '';
 return '<img class="game-icon" src="assets/skills/'+skillId+'.png" width="40" height="40" alt="" loading="lazy" decoding="async">';
}
function skillNameWithIcon(id){
 return '<span class="game-icon-label">'+skillIconHtml(id)+esc(skillById[id]?.name||id)+'</span>';
}
function combatSkills(){
 const id=document.querySelector('#combat-class').value,rank=document.querySelector('#combat-rank').value,q=document.querySelector('#combat-search').value.trim().toLowerCase(),level=Math.max(1,Math.min(COMBAT.maxLevel,Math.trunc(Number(document.querySelector('#combat-level').value)||1))),character=document.querySelector('#combat-character').value;
 const kind=document.querySelector('#combat-kind').value;
 const skillIds=skillShare.active&&document.querySelector('#skill-share-only').checked?[...skillShare.tech,...skillShare.passive]:(id==='all'?[...new Set(Object.entries(combatClasses).filter(([,c])=>c.tier===Number(document.querySelector('#combat-tier').value)).flatMap(([classId])=>classSkillIds(classId)))]:classSkillIds(id));
 const list=skillIds.map(i=>skillById[i]).filter(s=>s&&(kind==='all'||s.kind===kind)&&(!q||(s.name+' '+s.id+' '+s.effect).toLowerCase().includes(q)));
 document.querySelector('#skill-results').innerHTML=list.map(s=>{const rows=combatValueRows(s,rank,level,character);return '<article class="combat-skill"><div class="combat-card-heading"><h3 class="game-icon-label">'+skillIconHtml(s.id)+esc(s.name)+'</h3><span>'+esc(s.kind)+' · #'+s.id+'</span>'+(skillShare.active?'<button type="button" class="share-pick '+(skillShareSelected(s.id)?'chosen':'')+'" data-share-pick="'+s.id+'" aria-pressed="'+skillShareSelected(s.id)+'">'+(skillShareSelected(s.id)?'選択済み ✓':'選択')+'</button>':'')+'</div><p class="combat-effect">'+esc(s.effect||'効果説明は未確認です。')+'</p>'+(s.foreign?'<small class="combat-foreign">海外版の効果を要約</small>':'')+(rows.length?'<table class="combat-values"><tbody>'+rows.map(([label,v,important])=>'<tr'+(important?' class="combat-main-value"':'')+'><th>'+esc(label)+'</th><td>'+esc(v)+'</td></tr>').join('')+'</tbody></table>':'<p class="combat-muted">'+(s.noRankValues?'召喚・特殊効果。戦技／秘術本体のランク別数値は設定されていません。':'このランクの数値データは未掲載です。')+'</p>')+combatAreaHtml(s)+'</article>';}).join('')||(id?'<p>該当するスキルはありません。</p>':'<p>この次数のスキルデータは未掲載です。</p>');
 document.querySelector('#combat-count').textContent=list.length+'件';
}
document.querySelector('#combat-level').oninput=combatSkills;
document.querySelector('#combat-character').onchange=combatSkills;
document.querySelector('#combat-kind').onchange=combatSkills;
document.querySelector('#skill-results').addEventListener('click',event=>{const cell=event.target.closest('[data-aim]');if(!cell)return;const host=cell.closest('[data-area-id]'),id=host.dataset.areaId;combatAim[id]=cell.dataset.aim.split(',').map(Number);host.outerHTML=combatAreaHtml(skillById[id]);});
document.querySelector('#skill-results').addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-aim]')){event.preventDefault();event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});

function refillChange(){const tier=+document.querySelector('#change-tier').value,options=Object.entries(combatClasses).filter(([k,c])=>c.tier===tier).map(([k,c])=>'<option value="'+k+'">'+esc(c.name)+'</option>').join('');for(const id of ['change-from','change-to'])document.querySelector('#'+id).innerHTML=options;document.querySelector('#change-to').selectedIndex=Math.min(1,document.querySelector('#change-to').options.length-1);combatChange();}
function combatChange(){let a=document.querySelector('#change-from').value,b=document.querySelector('#change-to').value,html='';for(let n=0;n<10&&combatClasses[a]&&combatClasses[b];n++){const x=combatClasses[a],y=combatClasses[b],dest=Object.fromEntries(y.groups);html+='<h3>'+x.tier+'次 '+esc(x.name)+' ／ '+esc(y.name)+'</h3><div class="combat-change-wrap"><table class="combat-change"><thead><tr><th>種類・品質</th><th>変更前スキル</th><th>変更後候補</th></tr></thead><tbody>'+x.groups.map(([group,ids])=>{const target=a===b?ids:dest[group]||[];const text=group.split('|').map(v=>({Technique:'戦技',Charm:'秘術',...rankText}[v]||v)).join('・');return '<tr><td>'+esc(text)+'</td><td>'+ids.map(skillNameWithIcon).join('<br>')+'</td><td>'+target.map(skillNameWithIcon).join('<br>')+'<small style="display:block">'+(a===b?'共通職業のため維持':target.length===1?'候補1件':target.length?'候補'+target.length+'件（確率は未設定）':'対応未掲載')+'</small></td></tr>';}).join('')+'</tbody></table></div>';a=x.pre;b=y.pre;}document.querySelector('#change-results').innerHTML=html||'<p>この次数の職業変更データは未掲載です。</p>';}
combatOptions();combatSkills();refillChange();
document.querySelector('#combat-tier').onchange=()=>{refillCombatClasses();combatSkills();};
document.querySelector('#combat-class').onchange=combatSkills;document.querySelector('#combat-rank').onchange=combatSkills;document.querySelector('#combat-search').oninput=combatSkills;document.querySelector('#change-tier').onchange=refillChange;document.querySelector('#change-from').onchange=combatChange;document.querySelector('#change-to').onchange=combatChange;
function loadOfficialFeed() {
  const feed = document.querySelector('#official-feed');
  if (feed.dataset.started) return;
  feed.dataset.started = 'true';
  const status = document.querySelector('#official-feed-status');
  status.textContent = '公式Xの投稿を読み込んでいます…';
  const fallback = '投稿が表示されない場合は「公式Xを開く」からご確認ください。';
  const timer = setTimeout(() => { status.textContent = fallback; }, 8000);
  const sizeObserver = new ResizeObserver(entries => {
    const { height } = entries[0].contentRect;
    if (height < 80) return;
    clearTimeout(timer);
    status.textContent = '';
    sizeObserver.disconnect();
  });
  const observer = new MutationObserver(() => {
    const frame = feed.querySelector('iframe');
    if (!frame) return;
    sizeObserver.observe(frame);
    observer.disconnect();
  });
  observer.observe(feed, { childList: true, subtree: true });

  const link = document.createElement('a');
  link.className = 'twitter-timeline';
  link.href = 'https://twitter.com/tsueken_JP';
  link.dataset.lang = 'ja';
  link.dataset.height = '650';
  link.dataset.dnt = 'true';
  link.textContent = '杖と剣の伝説の公式X投稿';
  feed.append(link);

  const widget = document.createElement('script');
  widget.src = 'https://platform.twitter.com/widgets.js';
  widget.async = true;
  widget.addEventListener('error', () => {
    clearTimeout(timer);
    observer.disconnect();
    sizeObserver.disconnect();
    link.remove();
    status.textContent = fallback;
  }, { once: true });
  document.head.append(widget);
}

function renderMonsterList(){
 const {monsters,countries}=files.monsters;
 const list=$('#monster-list');
 const countryFilter=$('#monster-country');
 if(!list.hasChildNodes()){
  for(const country of new Set(Object.values(countries))) countryFilter.add(new Option(country,country));
  list.innerHTML=monsters.map(({name,dungeons}) =>
   `<details class="monster-entry"><summary>${esc(name)}</summary><div class="monster-locations"><strong>出現ダンジョン</strong><ul>${dungeons.map(dungeon => `<li>${esc(countries[dungeon])} · ${esc(dungeon)}</li>`).join("")}</ul></div></details>`
  ).join('');
 }
 const query=normalizeMonsterName($('#monster-search').value.trim());
 const country=countryFilter.value;
 let count=0;
 monsters.forEach(({name,dungeons},index)=>{
  const matches=normalizeMonsterName(name).includes(query)&&(!country||dungeons.some(dungeon=>countries[dungeon]===country));
  list.children[index].hidden=!matches;
  if(matches)count++;
 });
 $('#monster-count').textContent=count?`${count}件`:"該当する魔物はいません。";
}
function normalizeMonsterName(name){
 return name.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,kana=>String.fromCharCode(kana.charCodeAt(0)-0x60));
}
$('#monster-search').addEventListener('input',renderMonsterList);
$('#monster-country').addEventListener('change',renderMonsterList);
function setMainTab(mode){
 const officialPage = document.querySelector('#official-page');
 officialPage.hidden = mode !== 'official';
 if (mode === 'official') loadOfficialFeed();
 $('#monster-page').hidden=mode!=='monster';
 if(mode==='monster')renderMonsterList();
 const timeline=mode==='timeline';document.querySelector('#timeline-page').hidden=!timeline;
 document.querySelector('#destiny-page').hidden=mode!=='destiny';
 document.querySelector('#equipment-page').hidden=mode!=='equipment';
 document.querySelector('#relic-page').hidden=mode!=='relic';
 if(mode==='relic')loadRelicCatalogue();
 document.querySelector('#combat-page').hidden=mode!=='skills'&&mode!=='change';document.querySelector('#skill-tool').hidden=mode!=='skills';document.querySelector('#change-tool').hidden=mode!=='change';
 document.querySelectorAll('[data-skill-view]').forEach(button=>{
  const active=button.dataset.skillView===mode;
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',String(active));
 });
 document.querySelectorAll('[data-main-tab]').forEach(b=>{const on=b.dataset.mainTab===(mode==='change'?'skills':mode);b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
}
document.querySelector('.main-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-main-tab]');if(b)setMainTab(b.dataset.mainTab);});
document.querySelector('#skill-nav').addEventListener('click',event=>{
 const button=event.target.closest('[data-skill-view]');
 if(button)setMainTab(button.dataset.skillView);
});
document.querySelector('#detail').addEventListener('click',e=>{const button=e.target.closest('[data-open-combat]');if(button)openCombatFromTimeline(button.dataset.openCombat,button.dataset.combatTier);});
setMainTab('timeline');

const EQUIPMENT={...files.equipmentOptions,sets:files.equipmentSets,appearances:files.equipmentAppearances};
let equipmentView='sub';
function equipmentCell(value){return esc(value||'—');}
function equipmentEffectNote(effect){
 if(!effect)return "";
 return '<small class="equipment-effect-note"><strong>〈'+esc(effect.name)+'〉</strong> '+esc(effect.description)+'</small>';
}
function equipmentAppearanceButton(label, images){
 if(!images.length)return esc(label);
 return '<button type="button" class="equipment-image-link" aria-haspopup="dialog" data-equipment-images="'+esc(images.map(a=>a.image).join(','))+'">'+esc(label)+'</button>';
}
function equipmentAppearanceImage(appearance){
 const label=appearance.season+' '+appearance.name;
 const url='assets/equipment/'+encodeURIComponent(appearance.image);
 const post='https://x.com/tsueken_JP/status/'+encodeURIComponent(appearance.postId);
 return '<figure class="equipment-original"><figcaption>'+esc(label)+' <a href="'+post+'" target="_blank" rel="noopener">公式Twitterの投稿</a></figcaption><img src="'+url+'" decoding="async" alt="'+esc(label+'の公式告知画像')+'"></figure>';
}
function equipmentRender(){
 const season=document.querySelector('#equipment-season').value,query=document.querySelector('#equipment-query').value.trim().toLowerCase(),kind=document.querySelector('#equipment-kind').value,quality=document.querySelector('#equipment-quality').value,isSet=equipmentView==='sets';
 document.querySelector('#equipment-set-view').hidden=!isSet;document.querySelector('#equipment-sub-view').hidden=isSet;document.querySelector('#equipment-kind-label').hidden=isSet;document.querySelector('#equipment-quality-label').hidden=isSet;
 document.querySelectorAll('[data-equipment-view]').forEach(button=>{const on=button.dataset.equipmentView===equipmentView;button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on));});
 document.querySelector('#equipment-season-note').textContent=season==='S5'&&!isSet?'S5の出現情報は海外版データ。共通効果の数値は対応する日本語定義を表示しています。':(season==='S6'&&!isSet)||season==='S7'?'このシーズンの装備データは未掲載です。':'';
 const matchSeason=seasons=>season==='all'?(!seasons.length||seasons.some(seasonIsVisible)):season==='unknown'?!seasons.length:seasonIsVisible(season)&&seasons.includes(season);
 if(isSet){
 const appearances=EQUIPMENT.appearances.filter(a=>seasonIsVisible(a.season)&&(season==='all'||a.season===season));
 const bySet=new Map();
 for(const appearance of appearances){
  for(const id of appearance.setIds){
   if(!bySet.has(id))bySet.set(id,[]);
   bySet.get(id).push(appearance);
  }
 }
 const rows=EQUIPMENT.sets.filter(s=>matchSeason(s.seasons)&&(!query||[s.name,s.original,s.two,s.four,s.triggeredEffect?.description,s.referenceEffects?.name,s.referenceEffects?.two,s.referenceEffects?.four,s.referenceEffects?.triggeredEffect?.description,...(bySet.get(s.id)||[]).map(a=>a.name)].join(' ').toLowerCase().includes(query)));
  document.querySelector('#equipment-count').textContent=rows.length+'セット';
  document.querySelector('#equipment-set-body').innerHTML=rows.map(s=>'<tr><th>'+equipmentAppearanceButton(s.referenceEffects?.name||s.name,bySet.get(s.id)||[])+(s.tentativeName&&!s.referenceEffects?'<small title="日本版名称未確認">仮訳 · '+esc(s.original)+'</small>':'')+'</th><td>'+equipmentCell(s.seasons.join('・')||'未確認')+(s.levels.length?'<small>装備Lv '+s.levels.join(' / ')+'</small>':'')+'</td><td>'+equipmentCell(s.two)+(s.referenceEffects?'<small>画像の値（装備Lv未確認） '+esc(s.referenceEffects.two)+'</small>':'')+'</td><td>'+equipmentCell(s.four)+equipmentEffectNote(s.triggeredEffect)+(s.referenceEffects?'<small>画像の効果（装備Lv未確認） '+esc(s.referenceEffects.four)+'</small>'+equipmentEffectNote(s.referenceEffects.triggeredEffect):'')+'</td></tr>').join('')||'<tr><td colspan="4">該当するセット装備はありません。</td></tr>';
  const ids=new Set(rows.map(s=>s.id));
  const gallery=appearances.filter(a=>!query||a.name.toLowerCase().includes(query)||a.setIds.some(id=>ids.has(id)));
  document.querySelector('#equipment-appearance-gallery').innerHTML=gallery.map(a=>equipmentAppearanceButton(a.season+' '+a.name,[a])).join('')||'<p>該当する装備画像はありません。</p>';
 }else{const rows=EQUIPMENT.options.filter(o=>matchSeason(o.seasons)&&(kind==='all'||o.type===kind)&&(!query||[o.name,o.id,o.effect,...Object.values(o.values||{})].join(' ').toLowerCase().includes(query)));
  document.querySelector('#equipment-count').textContent=rows.length+'オプション';
  document.querySelector('#equipment-sub-body').innerHTML=rows.map(o=>'<tr><th>'+equipmentCell(o.name)+'<small>'+equipmentCell(o.typeLabel)+'</small></th><td>'+equipmentCell(o.seasons.join('・'))+'</td><td>'+equipmentCell(o.values?.[quality])+'</td><td>'+equipmentCell(o.maxValues?.[quality])+'</td><td>'+equipmentCell(o.slots)+'</td><td>'+equipmentCell(o.effect)+(season!=='all'&&o.probabilities?.[season]?'<small>出現率 '+esc(o.probabilities[season])+'</small>':'')+'</td></tr>').join('')||'<tr><td colspan="6">該当するサブオプションはありません。</td></tr>';
 }
}
const equipmentDialog=document.querySelector('#equipment-image-dialog');
document.querySelector('#equipment-set-view').addEventListener('click',event=>{
 const button=event.target.closest('[data-equipment-images]');
 if(!button)return;
 const keys=new Set(button.dataset.equipmentImages.split(','));
 equipmentDialog.querySelector('h3').textContent=button.textContent;
 equipmentDialog.querySelector('.equipment-originals').innerHTML=EQUIPMENT.appearances.filter(a=>keys.has(a.image)).map(equipmentAppearanceImage).join('');
 equipmentDialog.showModal();
});
equipmentDialog.addEventListener('close',()=>equipmentDialog.querySelector('.equipment-originals').replaceChildren());
document.querySelector('#equipment-season').innerHTML='<option value="all">全シーズン</option>'+Object.entries(EQUIPMENT.seasonNames).filter(([season])=>seasonIsVisible(season)).map(([id,name])=>'<option value="'+id+'">'+id+' '+esc(name)+'</option>').join('')+'<option value="unknown">登場シーズン未確認</option>';
document.querySelector('#equipment-season').value='S3';
for(const id of ['equipment-season','equipment-kind','equipment-quality'])document.querySelector('#'+id).addEventListener('change',equipmentRender);
document.querySelector('#equipment-query').addEventListener('input',equipmentRender);
document.querySelector('#equipment-nav').addEventListener('click',event=>{const button=event.target.closest('[data-equipment-view]');if(button){equipmentView=button.dataset.equipmentView;equipmentRender();}});
equipmentRender();

document.querySelector('#skill-share-open').addEventListener('click',()=>{skillShare.active=!skillShare.active;renderSkillShare();combatSkills();});
document.querySelector('#skill-results').addEventListener('click',event=>{const button=event.target.closest('[data-share-pick]');if(button)skillShareToggle(button.dataset.sharePick);});
document.querySelector('#skill-share-panel').addEventListener('click',event=>{const button=event.target.closest('[data-share-remove]');if(button)skillShareToggle(button.dataset.shareRemove);});
document.querySelector('#skill-share-only').addEventListener('change',combatSkills);
document.querySelector('#skill-share-copy-url').addEventListener('click',()=>skillShareCopy('url'));
document.querySelector('#skill-share-copy-text').addEventListener('click',()=>skillShareCopy('text'));
document.querySelector('#skill-share-copy-code').addEventListener('click',()=>skillShareCopy('code'));
document.querySelector('#skill-share-load').addEventListener('click',()=>skillShareImport(document.querySelector('#skill-share-input').value));
document.querySelector('#skill-share-clear').addEventListener('click',()=>{skillShare.tech=[];skillShare.passive=[];document.querySelector('#skill-share-output').value='';skillShareNotice('選択をクリアしました。');renderSkillShare();combatSkills();});
function skillShareReadHash(){const code=new URLSearchParams(location.hash.slice(1)).get('skills');if(code)skillShareImport(code);}
window.addEventListener('hashchange',skillShareReadHash);renderSkillShare();skillShareReadHash();

const DESTINY=files.destiny;
let destinyView='odds';
function destinyRows(table,query,country){
 const rows=[];let group=null;
 for(const row of table.rows){if(row.length===1&&row[0].colspan>1){group=row;continue;}
  if(country!=='all'&&table.category==='food'&&row[0].text!==country)continue;
  if(query&&!row.some(cell=>cell.text.toLowerCase().includes(query))&&!table.title.toLowerCase().includes(query))continue;
  if(group){rows.push(group);group=null;}rows.push(row);
 }return rows;
}
function destinyTable(table,rows,oddsMode){
 let headers=table.headers;if(table.id===0&&oddsMode!=='both'){const index=oddsMode==='normal'?1:2;headers=[headers[0],headers[index],headers[3]];rows=rows.map(row=>[row[0],row[index],row[3]]);}
 return '<div class="destiny-table-wrap"><table class="destiny-table"><thead><tr>'+headers.map(x=>'<th>'+esc(x||'備考')+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>{const group=row.length===1&&row[0].colspan>1,grade=/^(N|R|SR|SSR|UR|ER|イベント)/.test(row[0]?.text)&&row[0].text.length<20;return '<tr'+(group||grade?' class="destiny-group"':'')+'>'+row.map(cell=>'<td'+(group?' colspan="'+headers.length+'"':'')+'>'+esc(cell.text||'—')+'</td>').join('')+'</tr>';}).join('')+'</tbody></table></div>';
}
function destinyRender(){
 const query=document.querySelector('#destiny-query').value.trim().toLowerCase(),owner=document.querySelector('#destiny-owner').value,shop=document.querySelector('#destiny-shop').value,classId=document.querySelector('#destiny-class').value,country=document.querySelector('#destiny-country').value,mode=document.querySelector('#destiny-odds-mode').value;
 document.querySelectorAll('[data-destiny-view]').forEach(button=>{const active=button.dataset.destinyView===destinyView;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
 for(const id of ['destiny-owner-label','destiny-shop-label','destiny-class-label'])document.querySelector('#'+id).hidden=destinyView!=='shops';
 document.querySelector('#destiny-country-label').hidden=destinyView!=='food';document.querySelector('#destiny-odds-label').hidden=destinyView!=='odds';
 const tables=DESTINY.tables.filter(table=>(destinyView==='odds'?['odds','pity'].includes(table.category):table.category===destinyView)&&(destinyView!=='shops'||(owner==='all'||table.owner===owner)&&(shop==='all'||table.shop===shop)&&(classId==='all'||table.classId===classId)));
 let total=0;const output=tables.map(table=>{const rows=destinyRows(table,query,destinyView==='food'?country:'all');if(!rows.length)return '';total+=rows.filter(r=>r.length>1).length;const body=destinyTable(table,rows,mode);
  return destinyView==='shops'?'<details class="destiny-products"'+(!table.classId||classId!=='all'||query?' open':'')+'><summary>'+esc(table.owner+' · '+table.title)+' <small>'+rows.filter(r=>r.length>1).length+'件</small></summary>'+body+'</details>':'<section class="destiny-block"><h3>'+esc(table.title)+'</h3>'+body+'</section>';
 }).join('');
 document.querySelector('#destiny-results').innerHTML=output||'<p class="note">条件に一致する情報はありません。</p>';document.querySelector('#destiny-count').textContent=total+'件';
 const rules=DESTINY.rules,notes=destinyView==='odds'?[rules.cost,rules.first,rules.location,rules.event,rules.pity]:destinyView==='shops'?[rules.shops,'ショップ内の確率は、その店が選ばれた後の商品抽選の割合です。']:destinyView==='food'?[rules.food]:[rules.token];
 document.querySelector('#destiny-notes').innerHTML=notes.map(x=>'<li>'+esc(x)+'</li>').join('');
}
document.querySelector('#destiny-class').innerHTML='<option value="all">すべて</option>'+DESTINY.classes.map(c=>'<option value="'+c.id+'">'+c.tier+'次職 '+esc(c.name)+'</option>').join('');
document.querySelector('#destiny-country').innerHTML='<option value="all">すべて</option>'+DESTINY.countries.map(c=>'<option>'+esc(c)+'</option>').join('');
document.querySelector('#destiny-nav').addEventListener('click',event=>{const button=event.target.closest('[data-destiny-view]');if(button){destinyView=button.dataset.destinyView;destinyRender();}});
for(const id of ['destiny-shop','destiny-country','destiny-odds-mode'])document.querySelector('#'+id).addEventListener('change',()=>{if(id==='destiny-shop'&&document.querySelector('#destiny-shop').value!=='skills')document.querySelector('#destiny-class').value='all';destinyRender();});
document.querySelector('#destiny-owner').addEventListener('change',()=>{document.querySelector('#destiny-class').value='all';document.querySelector('#destiny-shop').value='all';destinyRender();});
document.querySelector('#destiny-class').addEventListener('change',()=>{if(document.querySelector('#destiny-class').value!=='all'){document.querySelector('#destiny-owner').value='謎の商人';document.querySelector('#destiny-shop').value='skills';}destinyRender();});
document.querySelector('#destiny-query').addEventListener('input',destinyRender);destinyRender();

serverSelect.addEventListener('change', () => {
  const next = servers.get(serverSelect.value);
  if (!next || next === currentServer) return;
  currentServer = next;
  try {
    localStorage.setItem(serverStorageKey, next.id);
    $('#server-selection-status').textContent = '';
  } catch (error) {
    $('#server-selection-status').textContent = 'サーバーの選択を保存できませんでした。';
  }
  updateServerSchedule();
  active = visibleSeasonAt($('#reference').value);
  foldedSeasons.delete(active);
  selected = null;
  $('#detail').classList.remove('open');
  rebuild();
  draw();
});

 document.querySelector('#app-loading')?.remove();
}
startHanataba().catch(error=>{
 console.error(error);const status=document.querySelector('#app-loading');if(status){status.hidden=false;status.classList.add('load-error');status.textContent=error.message;}
});
