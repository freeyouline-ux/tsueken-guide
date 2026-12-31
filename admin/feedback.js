const login = document.getElementById('feedback-login');
const logout = document.getElementById('feedback-logout');
const status = document.getElementById('feedback-status');
const report = document.getElementById('feedback-report');
const category = document.getElementById('feedback-category');
const counts = document.getElementById('feedback-counts');
const list = document.getElementById('feedback-list');
const more = document.getElementById('feedback-more');
const labels = { realm: '界域追加', bug: '不具合報告', info: '情報提供', other: 'その他' };
const pageSize = 50;
const dateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit',
});

async function startFeedbackAdmin() {
  const response = await fetch('../data/skill-posts-config.json', { cache: 'no-store' });
  if (!response.ok) throw new Error();
  const config = await response.json();
  if (!config.url || !config.publishableKey) {
    status.textContent = 'Supabaseの接続設定が必要です。';
    return;
  }
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const db = createClient(config.url, config.publishableKey, {
    auth: { storageKey: 'tsueken-analytics-admin', detectSessionInUrl: false },
  });

  let offset = 0;
  let request = 0;

  function renderRow(row) {
    const card = document.createElement('article');
    card.className = 'server-notice-card';
    const meta = document.createElement('p');
    meta.className = 'server-notice-meta';
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = labels[row.category] ?? row.category;
    meta.append(badge, document.createTextNode(' ' + dateFormat.format(new Date(row.created_at))));
    const heading = document.createElement('h3');
    heading.textContent = row.title;
    const body = document.createElement('p');
    body.className = 'server-notice-body';
    body.textContent = row.body;
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '削除';
    del.addEventListener('click', async () => {
      if (!window.confirm('この投稿を削除しますか？')) return;
      del.disabled = true;
      const { error } = await db.rpc('feedback_delete', { p_id: row.id });
      if (error) {
        status.textContent = '削除できませんでした。';
        del.disabled = false;
        return;
      }
      const paths = Array.isArray(row.image_paths) ? row.image_paths : [];
      if (paths.length) {
        await db.storage.from('feedback-images').remove(paths).catch(() => {});
      }
      card.remove();
      await loadCounts();
    });
    card.append(meta, heading, body);
    const paths = Array.isArray(row.image_paths) ? row.image_paths : [];
    for (const path of paths) {
      const figure = document.createElement('p');
      figure.className = 'feedback-admin-image';
      figure.textContent = '写真を読み込み中…';
      card.append(figure);
      db.storage.from('feedback-images').createSignedUrl(path, 3600)
        .then(({ data, error }) => {
          if (error || !data?.signedUrl) {
            figure.textContent = '写真を読み込めませんでした。';
            return;
          }
          const link = document.createElement('a');
          link.href = data.signedUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          const img = document.createElement('img');
          img.src = data.signedUrl;
          img.alt = '添付写真';
          link.append(img);
          figure.replaceChildren(link);
        })
        .catch(() => { figure.textContent = '写真を読み込めませんでした。'; });
    }
    card.append(del);
    return card;
  }

  async function loadCounts() {
    const { data, error } = await db.rpc('feedback_counts');
    if (error) return;
    const byCategory = new Map(data.map(entry => [entry.category, entry.total]));
    const total = data.reduce((sum, entry) => sum + Number(entry.total), 0);
    counts.textContent = '全' + total + '件'
      + Object.entries(labels).map(([key, label]) => '／' + label + ' ' + (byCategory.get(key) ?? 0) + '件').join('');
  }

  async function loadList(reset = true) {
    const current = ++request;
    if (reset) { offset = 0; list.replaceChildren(); }
    more.hidden = true;
    status.textContent = '読み込み中…';
    const { data, error } = await db.rpc('feedback_list', {
      p_category: category.value || null,
      p_offset: offset,
    });
    if (current !== request) return;
    if (error) {
      status.textContent = error.code === '42501' ? 'このアカウントには閲覧権限がありません。'
        : '読み込めません。Supabaseの設定（feedback.sql の適用）を確認してください。';
      return;
    }
    for (const row of data) list.append(renderRow(row));
    offset += data.length;
    more.hidden = data.length < pageSize;
    status.textContent = list.childElementCount ? '' : 'この区分の投稿はまだありません。';
  }

  async function loadReport(session) {
    ++request;
    login.hidden = Boolean(session);
    logout.hidden = !session;
    report.hidden = true;
    list.replaceChildren();
    if (!session) {
      status.textContent = '管理者アカウントでログインしてください。';
      return;
    }
    report.hidden = false;
    await loadCounts();
    await loadList();
  }

  login.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    const values = new FormData(login);
    button.disabled = true;
    status.textContent = 'ログイン中…';
    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: values.get('email'), password: values.get('password'),
      });
      if (error) throw error;
      login.reset();
      await loadReport(data.session);
    } catch {
      status.textContent = 'ログインできませんでした。メールアドレスとパスワードを確認してください。';
    } finally {
      button.disabled = false;
    }
  });
  logout.addEventListener('click', async () => {
    ++request;
    report.hidden = true;
    list.replaceChildren();
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) {
      status.textContent = 'ログアウトできませんでした。';
      return;
    }
    await loadReport(null);
  });
  category.addEventListener('change', () => loadList());
  more.addEventListener('click', () => loadList(false));
  const { data } = await db.auth.getSession();
  await loadReport(data.session);
}

startFeedbackAdmin().catch(() => { status.textContent = '受信一覧を起動できませんでした。'; });
