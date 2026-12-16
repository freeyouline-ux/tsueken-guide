'use strict';
function createSkillJobFilters(classes, tier, job, emptyJobLabel){
  const entries=Object.entries(classes);
  const tiers=[...new Set(entries.map(([,value])=>value.tier))].sort((a,b)=>a-b);
  tier.replaceChildren(new Option('すべて',''),...tiers.map(value=>new Option(value+'次職',value)));
  function updateJobs(selected=job.value){
    const jobs=entries.filter(([,value])=>!tier.value||value.tier===Number(tier.value));
    job.replaceChildren(new Option(emptyJobLabel,''),...jobs.map(([id,value])=>new Option(value.name,id)));
    if(jobs.some(([id])=>id===selected))job.value=selected;
  }
  tier.addEventListener('change',()=>updateJobs());
  updateJobs();
  return id=>{
    tier.value=Object.hasOwn(classes,id)?String(classes[id].tier):'';
    updateJobs(id);
  };
}

function createSkillBuildEditor({dialog, picker, skills, classes, skillsForClass, family, icon, escape, normalize}) {
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('[data-build-status]');
  const search=picker.querySelector('input');
  const profession=picker.querySelector('[data-picker-profession]');
  const results=picker.querySelector('[data-picker-results]');
  const clear=picker.querySelector('[data-picker-clear]');
  const tier=dialog.querySelector('[data-build-tier]');
  const job=dialog.querySelector('[data-build-job]');
  const setJob=createSkillJobFilters(classes,tier,job,'職業を選択');
  const rows = {t:Array(4).fill(''),p:Array(4).fill('')};
  const kinds = {t:'戦技',p:'秘術'};
  let selected, dragged;
  let choices=[];
  function render() {
    for (const [key, slots] of Object.entries(rows)) {
      dialog.querySelector('[data-build-row="'+key+'"]').innerHTML = slots.map((id, index) => {
        const skill = skills[id];
        const name = escape(skill?.name || 'スキルを選択');
        const slot = key + index;
        const moves = skill ? '<div class="skill-build-move">'+[-1,1].map(step => {
          const label = step < 0 ? '左へ' : '右へ';
          const disabled = index+step < 0 || index+step >= slots.length;
          return '<button type="button" data-move="'+slot+'" data-step="'+step+'" aria-label="'+name+'を'+label+'" '+(disabled?'disabled':'')+'>'+(step<0?'←':'→')+'</button>';
        }).join('')+'</div>' : '';
        return '<div class="skill-build-slot"><button class="skill-build-icon" type="button" data-slot="'+slot+'" draggable="'+Boolean(skill)+'" aria-label="'+name+'">'+(skill?icon(id):'＋')+'</button><span class="skill-build-slot-name">'+(skill?name:'未選択')+'</span>'+moves+'</div>';
      }).join('');
    }
  }
  function focusSlot(slot) {
    dialog.querySelector('[data-slot="'+slot+'"]').focus();
  }
  function move(from, to) {
    if (!from || !to || from===to || from[0]!==to[0]) return;
    const slots=rows[from[0]];
    const [skill]=slots.splice(Number(from[1]),1);
    slots.splice(Number(to[1]),0,skill);
    render();
    focusSlot(to);
  }
  function open(build) {
    if (build) {
      setJob(build.f?.job);
      form.elements.title.value=build.title;
      form.elements.comment.value='';
      for(const key of Object.keys(rows)) rows[key]=Array.from({length:4},(_,i)=>build[key][i]||'');
    }
    status.textContent='';
    render();
    if (!dialog.open) dialog.showModal();
  }
  function updateSelection(){
    const allowed=new Set(job.value?skillsForClass(job.value):[]);
    for(const key of Object.keys(rows))rows[key]=rows[key].map(id=>allowed.has(id)?id:'');
    status.textContent='';
    render();
  }
  tier.addEventListener('change',updateSelection);
  job.addEventListener('change',updateSelection);
  dialog.addEventListener('click',event=>{
    const mover=event.target.closest('[data-move]');
    if (mover) {
      const from=mover.dataset.move;
      move(from,from[0]+(Number(from[1])+Number(mover.dataset.step)));
      return;
    }
    const button=event.target.closest('[data-slot]');
    if (!button) return;
    if(!job.value){status.textContent='先に職業を選んでください。';job.focus();return;}
    selected=button.dataset.slot;
    const [key,index]=selected;
    picker.querySelector('h3').textContent=kinds[key]+'を選ぶ';
    clear.hidden=!rows[key][index];
    search.value='';
    const allowed=new Set(skillsForClass(job.value));
    choices=Object.values(skills).filter(skill=>
      skill.kind===kinds[key] && allowed.has(skill.id) &&
      !rows[key].some((id,i)=>i!==Number(index)&&id&&family(id)===family(skill.id)));
    const professions=[...new Set(choices.map(skill=>skill.professionName).filter(Boolean))];
    professions.sort((a,b)=>a.localeCompare(b,'ja'));
    profession.replaceChildren(new Option('すべて',''),...professions.map(name=>new Option(name,name)));
    renderOptions();
    picker.showModal();
    search.focus();
  });
  function renderOptions(){
    const [key,index]=selected;
    const query=normalize(search.value.trim());
    const matches=choices.filter(skill=>
      (!profession.value||skill.professionName===profession.value) &&
      normalize([skill.name,skill.baseName].filter(Boolean).join(' ')).includes(query));
    results.innerHTML=matches.map(skill=>
      '<button type="button" data-skill-choice="'+escape(skill.id)+'" aria-pressed="'+(rows[key][index]===skill.id)+'">'+icon(skill.id)+
      '<span class="skill-picker-text"><strong>'+escape(skill.name)+'</strong>'+
      '<small class="skill-picker-meta">'+escape([skill.professionName,skill.isSkin?'スキン':''].filter(Boolean).join(' · '))+'</small>'+
      '<span class="skill-picker-effect">'+escape(skill.effect||'効果説明は未確認です。')+'</span></span></button>'
    ).join('') || '<p>該当するスキルがありません。</p>';
    results.scrollTop=0;
  }
  function selectSkill(id){
    const [key,index]=selected;
    rows[key][index]=id;
    picker.close();
    render();
    focusSlot(selected);
  }
  search.addEventListener('input',renderOptions);
  profession.addEventListener('change',renderOptions);
  results.addEventListener('click',event=>{
    const button=event.target.closest('[data-skill-choice]');
    if(button)selectSkill(button.dataset.skillChoice);
  });
  clear.addEventListener('click',()=>selectSkill(''));
  picker.querySelector('[data-picker-close]').addEventListener('click',()=>picker.close());
  dialog.addEventListener('dragstart',event=>{
    const button=event.target.closest('[data-slot]');
    if (!button?.draggable || !event.dataTransfer) return;
    dragged=button.dataset.slot;
    event.dataTransfer.setData('text/plain',dragged);
    event.dataTransfer.effectAllowed='move';
  });
  const slotAt = event => event.target.closest('.skill-build-slot')?.querySelector('[data-slot]')?.dataset.slot;
  dialog.addEventListener('dragover',event=>{
    if (dragged && slotAt(event)?.[0]===dragged[0]) event.preventDefault();
  });
  dialog.addEventListener('drop',event=>{
    const to=slotAt(event);
    if (!dragged || to?.[0]!==dragged[0]) return;
    event.preventDefault();
    move(dragged,to);
    dragged=null;
  });
  dialog.addEventListener('dragend',()=>{dragged=null;});
  dialog.querySelector('[data-build-close]').addEventListener('click',()=>dialog.close());
  return {
    open,
    status,
    payload(){return {v:1,title:form.elements.title.value.trim(),t:[...rows.t],p:[...rows.p],f:{job:job.value}};},
    posted(){form.elements.comment.value='';dialog.close();},
  };
}
