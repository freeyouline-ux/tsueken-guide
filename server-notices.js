import { ensureCommunitySession, getCommunityAdminClient, getCommunityClient } from './community-client.js';

const templates = {
  event: {
    label: 'イベント募集',
    title: '例　週末のダンジョン周回',
    body: 'イベント内容\n日時\n集合場所\n募集人数・参加方法\n',
  },
  guild: {
    label: 'ギルド募集',
    title: 'ギルド名・募集タイトル',
    body: 'ギルド名\n募集人数\n加入条件\n活動時間\n応募方法\n',
  },
  other: {
    label: 'その他',
    title: 'お知らせのタイトル',
    body: 'お知らせの内容\n',
  },
};

const pageSize = 20;
const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit' });

function japanDate(now = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(({type, value}) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

export function monthFrom(date) {
  const result = new Date(date + 'T00:00:00Z');
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 2, 0);
  result.setUTCDate(Math.min(day, result.getUTCDate()));
  return result.toISOString().slice(0, 10);
}

export function initServerNotices(panel) {
  const find = selector => panel.querySelector(selector);
  const heading = find('h2');
  const status = find('[data-notice-status]');
  const result = find('[data-notice-result]');
  const list = find('[data-notice-list]');
  const category = find('[data-notice-category]');
  const mine = find('[data-notice-mine]');
  const open = find('[data-notice-open]');
  const previous = find('[data-notice-previous]');
  const next = find('[data-notice-next]');
  const editor = find('dialog');
  const form = editor.querySelector('form');
  const fields = form.elements;
  const formStatus = find('[data-notice-form-status]');
  const submit = find('[data-notice-submit]');
  const insertTemplate = find('[data-notice-insert-template]');
  const editorServer = find('[data-notice-editor-server]');
  const targetPicker = find('[data-notice-target]');
  let boardAdmin;
  let currentServer;
  let postServer;
  let currentTemplate;
  let customEnd = false;
  let offset = 0;
  let generation = 0;
  let writing = false;
  const drafts = new Map();

  async function findBoardAdmin() {
    const client = await getCommunityAdminClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error || !data.session) return null;
    const permission = await client.rpc('server_notice_can_publish_all');
    return permission.data === true ? client : null;
  }

  async function rpc(name, args, write = false, admin = boardAdmin) {
    const db = admin || await getCommunityClient();
    if (!db) throw new Error('サーバー内募集は準備中です。');
    if (write && !admin) await ensureCommunitySession(db);
    let response = await db.rpc('server_notice_' + name, args);
    if (name === 'list_scoped' && response.error?.code === 'PGRST202') {
      response = await db.rpc('server_notice_list', args);
    }
    if (response.error?.code === 'PGRST202') throw new Error('サーバー内募集は準備中です。');
    if (response.error) throw response.error;
    return response.data;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function render(row, today) {
    const card = element('article', '', 'server-notice-card');
    const meta = element('p', '', 'server-notice-meta');
    meta.append(
      element('span', templates[row.category].label, 'badge'),
      element('span', row.starts_on.replaceAll('-', '/') + ' ～ ' + row.ends_on.replaceAll('-', '/')),
    );
    if (row.all_servers) meta.prepend(element('span', '全サーバー', 'badge'));
    if (mine.checked) {
      meta.append(element('span', today < row.starts_on ? '公開予定' : today > row.ends_on ? '公開終了' : '公開中'));
    }
    card.append(
      meta,
      element('h3', row.title),
      element('p', row.body, 'server-notice-body'),
    );
    if (row.owned) {
      const remove = element('button', '削除');
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        if (writing || !window.confirm('この募集を削除しますか？')) return;
        const serverId = currentServer.id;
        writing = true;
        remove.disabled = true;
        result.textContent = '';
        try {
          await rpc('delete', { p_id:row.id }, true);
          if (currentServer.id === serverId) {
            result.textContent = '削除しました。';
            await load();
          }
        } catch (error) {
          if (currentServer.id === serverId) result.textContent = error.message || '削除できませんでした。';
        } finally {
          writing = false;
          remove.disabled = false;
        }
      });
      card.append(remove);
    }
    return card;
  }

  async function load() {
    const request = ++generation;
    list.replaceChildren();
    status.textContent = '読み込み中…';
    previous.disabled = next.disabled = true;
    open.disabled = true;
    try {
      const admin = await findBoardAdmin();
      if (request !== generation) return;
      boardAdmin = admin;
      const rows = await rpc('list_scoped', {
        p_server:currentServer.id,
        p_category:category.value || null,
        p_mine:mine.checked,
        p_offset:offset,
      });
      if (request !== generation) return;
      if (!rows.length && offset) {
        offset = Math.max(0, offset - pageSize);
        return load();
      }
      const today = japanDate();
      list.replaceChildren(...rows.slice(0, pageSize).map(row => render(row, today)));
      status.textContent = rows.length ? '' : mine.checked ? 'このサーバーに自分の投稿はありません。' : '公開中の募集はありません。';
      previous.disabled = offset === 0;
      next.disabled = rows.length <= pageSize;
      open.disabled = false;
    } catch (error) {
      if (request === generation) status.textContent = error.message || '募集を読み込めませんでした。';
    }
  }

  function resetList() {
    offset = 0;
    result.textContent = '';
    return load();
  }

  function showTemplate() {
    if (currentTemplate) drafts.set(currentTemplate, { title:fields.title.value, body:fields.body.value });
    currentTemplate = fields.category.value;
    const template = templates[currentTemplate];
    const draft = drafts.get(currentTemplate);
    fields.title.placeholder = template.title;
    fields.title.value = draft?.title || '';
    fields.body.placeholder = '本文を入力してください。\n' + template.body;
    fields.body.value = draft?.body || '';
    insertTemplate.disabled = Boolean(fields.body.value);
    formStatus.textContent = '';
  }

  function showServer(server) {
    const changed = currentServer?.id !== server.id;
    currentServer = server;
    heading.textContent = server.name + 'のサーバー内募集';
    if (changed) return resetList();
    return load();
  }

  open.addEventListener('click', () => {
    if (writing) return;
    postServer = currentServer;
    form.reset();
    fields.scope.options[0].textContent = postServer.name;
    targetPicker.hidden = !boardAdmin;
    editorServer.textContent = boardAdmin ? '' : '投稿先 ' + postServer.name;
    drafts.clear();
    currentTemplate = null;
    customEnd = false;
    const today = japanDate();
    fields.starts_on.value = today;
    fields.ends_on.value = monthFrom(today);
    fields.ends_on.min = today;
    showTemplate();
    editor.showModal();
    fields.title.focus();
  });
  find('[data-notice-close]').addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', event => {
    if (writing) event.preventDefault();
  });
  fields.category.addEventListener('change', showTemplate);
  fields.body.addEventListener('input', () => {
    insertTemplate.disabled = Boolean(fields.body.value.trim());
  });
  insertTemplate.addEventListener('click', () => {
    fields.body.value = templates[currentTemplate].body;
    insertTemplate.disabled = true;
    formStatus.textContent = '';
    fields.body.focus();
  });
  form.addEventListener('invalid', event => {
    if (event.target === fields.title) formStatus.textContent = 'タイトルを入力してください。';
    if (event.target === fields.body) formStatus.textContent = '本文を入力してください。';
  }, true);
  fields.starts_on.addEventListener('change', () => {
    const start = fields.starts_on.value;
    if (!start) return;
    fields.ends_on.min = [japanDate(), start].sort().at(-1);
    if (!customEnd) fields.ends_on.value = monthFrom(start);
  });
  fields.ends_on.addEventListener('input', () => { customEnd = true; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (writing) return;
    const title = fields.title.value.trim();
    const body = fields.body.value.trim();
    if (!title) {
      formStatus.textContent = 'タイトルを入力してください。';
      fields.title.focus();
      return;
    }
    if (!body || body === templates[currentTemplate].body.trim()) {
      formStatus.textContent = '本文に募集やお知らせの内容を入力してください。';
      fields.body.focus();
      return;
    }
    writing = submit.disabled = true;
    find('[data-notice-close]').disabled = true;
    formStatus.textContent = '投稿中…';
    try {
      await rpc('publish', {
        p_server:boardAdmin && fields.scope.value === 'all' ? 'all' : postServer.id, p_category:currentTemplate, p_title:title, p_body:body,
        p_start:fields.starts_on.value, p_end:fields.ends_on.value,
      }, true);
      editor.close();
      if (currentServer.id === postServer.id) {
        mine.checked = true;
        category.value = '';
        offset = 0;
        result.textContent = '投稿しました。';
        await load();
      }
    } catch (error) {
      formStatus.textContent = error.message || '投稿できませんでした。';
    } finally {
      writing = submit.disabled = false;
      find('[data-notice-close]').disabled = false;
    }
  });
  category.addEventListener('change', resetList);
  mine.addEventListener('change', resetList);
  previous.addEventListener('click', () => { offset -= pageSize; load(); });
  next.addEventListener('click', () => { offset += pageSize; load(); });
  return showServer;
}
