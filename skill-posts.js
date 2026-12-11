export async function initSkillPosts(panel, { getBuild, previewBuild, onPosted, jobNames, shareImage, skillDetails }) {
  const status = panel.querySelector('[role=status]');
  const response = await fetch('data/skill-posts-config.json', { cache:'no-store' });
  if (!response.ok) throw new Error('投稿機能の設定を読み込めません。');
  const config = await response.json();
  if (!config.url || !config.publishableKey) {
    status.textContent = '編成投稿は準備中です。';
    return;
  }
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const db = createClient(config.url, config.publishableKey, {
    auth: { storageKey:'tsueken-skill-posts', detectSessionInUrl:false },
  });
  const form = panel.querySelector('[data-post-form]');
  const list = panel.querySelector('[data-post-list]');
  const sort = panel.querySelector('[data-post-sort]');
  const tier = panel.querySelector('[data-post-tier]');
  const job = panel.querySelector('[data-post-job]');
  const next = panel.querySelector('[data-post-next]');
  const previous = panel.querySelector('[data-post-previous]');
  const pageLength = 20;
  let offset = 0;
  let generation = 0;

  async function rpc(name, args) {
    const { data, error } = await db.rpc('community_skill_'+name, args);
    if (error?.code==='PGRST202'&&(name==='list_jobs'||name==='publish_job'||name==='explanations')) throw new Error('Supabaseで最新の skill-posts-jobs.sql を実行してください。');
    if (error) throw error;
    return data;
  }
  async function ensureSession() {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (data.session) return;
    const result = await db.auth.signInAnonymously();
    if (result.error) throw result.error;
  }
  async function run(action) {
    if (panel.inert) return;
    panel.inert = true;
    try { await action(); }
    catch (error) {
      const activeStatus=panel.querySelector('dialog[open] [data-build-status]')||status;
      activeStatus.textContent=error.message||'通信に失敗しました。';
    }
    finally { panel.inert = false; }
  }
  function button(label, handler) {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = label;
    node.addEventListener('click', handler);
    return node;
  }
  async function write(build, action, fields = {}) {
    await ensureSession();
    await rpc('write', { build, action, ...fields });
  }
  function attachSkillDetails(preview,rowId){
    const popup=document.createElement('div');
    popup.className='skill-post-tooltip';
    popup.id='skill-post-tooltip-'+rowId;
    popup.role='tooltip';
    let active,pinned=false;
    function hide(){
      active?.removeAttribute('aria-describedby');
      active=null;
      pinned=false;
      popup.remove();
    }
    function show(trigger){
      if(active===trigger)return;
      hide();
      active=trigger;
      popup.innerHTML=skillDetails(trigger.dataset.postSkill);
      trigger.closest('.skill-build-slots').append(popup);
      trigger.setAttribute('aria-describedby',popup.id);
    }
    preview.addEventListener('pointerover',event=>{
      const trigger=event.target.closest('[data-post-skill]');
      if(event.pointerType==='mouse'&&trigger&&!pinned)show(trigger);
    });
    preview.addEventListener('pointerout',event=>{
      if(event.pointerType==='mouse'&&!pinned&&active&&!popup.parentElement?.contains(event.relatedTarget)&&document.activeElement!==active)hide();
    });
    preview.addEventListener('focusin',event=>{
      const trigger=event.target.closest('[data-post-skill]');
      if(trigger)show(trigger);
    });
    preview.addEventListener('focusout',event=>{
      if(active&&!preview.contains(event.relatedTarget))hide();
    });
    preview.addEventListener('click',event=>{
      const trigger=event.target.closest('[data-post-skill]');
      if(!trigger)return;
      if(active===trigger&&pinned){hide();return;}
      show(trigger);
      pinned=true;
    });
    preview.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&active){hide();event.stopPropagation();}
    });
  }
  function renderBuild(row, explanations) {
    const item = document.createElement('article');
    item.className='skill-post-card';
    const main=document.createElement('div');
    main.className='skill-post-main';
    const title = document.createElement('h3');
    title.textContent = row.title;
    const preview=document.createElement('div');
    preview.className='skill-build-preview';
    preview.innerHTML=previewBuild(row.share_code);
    attachSkillDetails(preview,row.id);
    main.append(title);
    const meta=document.createElement('div');
    meta.className='skill-post-meta';
    const label=jobNames(row.jobs||[]);
    if(label){const caption=document.createElement('span');caption.textContent=label;meta.append(caption);}
    meta.append(button('編成を画像で共有',()=>run(()=>shareImage(row.title,preview,label))));
    main.append(meta,preview);
    const actions=document.createElement('div');
    actions.className='skill-post-actions';
    for (const [label, count, value] of [['Good',row.good,1],['Bad',row.bad,-1]]) {
      const vote = button(label+' '+count, () => run(async () => {
        await write(row.id,'vote',{value});
        await refresh();
      }));
      vote.setAttribute('aria-pressed',String(row.my_vote===value));
      actions.append(vote);
    }
    if (row.mine) {
      const confirmation=document.createElement('div');
      confirmation.className='skill-delete-confirmation';
      confirmation.hidden=true;
      const message=document.createElement('p');
      message.setAttribute('role','status');
      message.textContent='自分の投稿を削除しますか？ 他の人の編成解説は残ります。';
      const open=button('編成を削除',()=>{confirmation.hidden=false;confirm.focus();});
      const cancel=button('キャンセル',()=>{confirmation.hidden=true;open.focus();});
      const confirm=button('削除する',()=>run(async()=>{
        try {
          await ensureSession();
          let remaining=false;
          try {remaining=await rpc('delete_build_post',{build:row.id});}
          catch(error){
            if(error.code!=='PGRST202')throw error;
            try {await rpc('write',{build:row.id,action:'delete_build'});}
            catch(legacyError){
              if(!legacyError.message?.includes('既存コメント'))throw legacyError;
              throw new Error('共有編成の削除を有効にするには、Supabaseで最新の skill-posts-jobs.sql を実行してください。');
            }
          }
          status.textContent=remaining?'自分の投稿を削除しました。他の人の解説は残っています。':'編成を削除しました。';
          await refresh();
        } catch(error) {
          message.textContent=error.code==='PGRST202'?'削除を有効にするには、Supabaseで最新の skill-posts-jobs.sql を実行してください。':error.message;
        }
      }));
      confirmation.append(message,confirm,cancel);
      actions.append(open,confirmation);
    }
    const section=document.createElement('section');
    section.className='skill-post-explanation';
    const heading=document.createElement('h4');
    heading.textContent='編成解説';
    section.append(heading);
    explanations.forEach((entry,index)=>{
      const card=document.createElement('div');
      card.className='skill-explanation-entry';
      const label=document.createElement('h5');
      label.textContent='投稿 '+(index+1);
      const body=document.createElement('p');
      body.textContent=entry.body;
      card.append(label,body);
      section.append(card);
    });
    if(!explanations.length){
      const empty=document.createElement('p');
      empty.textContent='編成解説はありません。';
      section.append(empty);
    }
    main.append(actions);
    item.append(main,section);
    return item;
  }
  async function refresh() {
    const current = ++generation;
    const rows = await rpc('list_jobs', {order_by:sort.value,page_offset:offset,filter_tier:Number(tier.value)||null,filter_job:job.value||null});
    const visible=rows.slice(0,pageLength);
    const grouped=new Map(visible.map(row=>[row.id,[]]));
    const explanations=visible.length?await rpc('explanations',{builds:[...grouped.keys()]}):[];
    if(current!==generation)return;
    for(const entry of explanations)grouped.get(entry.build_id)?.push(entry);
    list.replaceChildren(...visible.map(row=>renderBuild(row,grouped.get(row.id))));
    panel.querySelector('[data-post-empty]').hidden = rows.length>0;
    next.disabled = rows.length<=pageLength;
    previous.disabled = offset===0;
  }
  await refresh();
  panel.querySelector('[data-build-submit]').disabled=false;
  form.addEventListener('submit',event=>{
    event.preventDefault();
    run(async ()=>{
      const build=getBuild();
      await ensureSession();
      const added=await rpc('publish_job',{...build,explanation:form.elements.comment.value.trim()});
      onPosted();
      offset=0;
      await refresh();
      status.textContent=added?'編成を投稿しました。':'同じ編成に編成解説を追加しました。';
    });
  });
  for(const control of [sort,tier,job])control.addEventListener('change',()=>run(async ()=>{offset=0;await refresh();}));
  next.addEventListener('click',()=>run(async ()=>{offset+=pageLength;await refresh();}));
  previous.addEventListener('click',()=>run(async ()=>{offset=Math.max(0,offset-pageLength);await refresh();}));
  panel.querySelector('[data-post-content]').hidden=false;
}
