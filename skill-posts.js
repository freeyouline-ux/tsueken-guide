export async function initSkillPosts(panel, { getBuild, previewBuild, onPosted, jobNames, shareImage }) {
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
    if (error?.code==='PGRST202'&&(name==='list_jobs'||name==='publish_job')) throw new Error('Supabaseで職業フィルタ用のSQLを実行してください。');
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
  function renderBuild(row, opened) {
    const item = document.createElement('article');
    item.className='skill-post-card';
    const main=document.createElement('div');
    main.className='skill-post-main';
    const title = document.createElement('h3');
    title.textContent = row.title;
    const preview=document.createElement('div');
    preview.className='skill-build-preview';
    preview.innerHTML=previewBuild(row.share_code);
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
    if (row.mine) actions.append(button('編成を削除', () => run(async () => {
      if (!window.confirm('この編成を削除しますか？')) return;
      await write(row.id,'delete_build');
      await refresh();
      status.textContent='編成を削除しました。';
    })));
    const details = document.createElement('details');
    details.className='skill-post-explanation';
    details.dataset.build = row.id;
    details.innerHTML='<summary>編成解説</summary><p></p>';
    const explanation=details.querySelector('p');
    details.addEventListener('toggle',async ()=>{
      if(!details.open)return;
      try {
        explanation.textContent=await rpc('explanation',{build:row.id})||'編成解説はありません。';
      } catch {
        explanation.textContent='編成解説を読み込めません。';
      }
    });
    details.open = opened.has(row.id);
    main.append(actions);
    item.append(main,details);
    return item;
  }
  async function refresh() {
    const current = ++generation;
    const rows = await rpc('list_jobs', {order_by:sort.value,page_offset:offset,filter_tier:Number(tier.value)||null,filter_job:job.value||null});
    if(current!==generation)return;
    const opened = new Set([...list.querySelectorAll('details[open]')].map(x=>x.dataset.build));
    list.replaceChildren(...rows.slice(0,pageLength).map(row=>renderBuild(row,opened)));
    panel.querySelector('[data-post-empty]').hidden = rows.length>0;
    next.disabled = rows.length<=pageLength;
    previous.disabled = offset===0;
  }
  await refresh();
  try {
    await rpc('explanation',{build:null});
  panel.querySelector('[data-build-submit]').disabled=false;
  } catch {
    status.textContent='編成解説を有効にするため、SupabaseのSQLを更新してください。';
  }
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
