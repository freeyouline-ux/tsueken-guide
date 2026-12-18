const login = document.getElementById('analytics-login');
const logout = document.getElementById('analytics-logout');
const status = document.getElementById('analytics-status');
const report = document.getElementById('analytics-report');
const period = document.getElementById('analytics-period');
const total = document.getElementById('analytics-total');
const rows = document.getElementById('analytics-rows');
const labels = {
  timeline: 'タイムライン', skills: 'スキル一覧', change: '職業変更',
  posts: 'みんなのスキル', relic: '遺物', equipment: '装備', destiny: '運命探し',
  monster: '魔物', companions: '仲間', pets: '幻獣', official: '公式',
};
const formatCount = new Intl.NumberFormat('ja-JP');
// 7日ごとの期間（直近7日間の前から、過去12ブロック分）を追加する
function jstToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(parts + 'T00:00:00Z');
}
function isoDay(date) { return date.toISOString().slice(0, 10); }
function addDays(date, days) { const d = new Date(date); d.setUTCDate(d.getUTCDate() + days); return d; }
function periodRange() {
  const today = jstToday();
  if (period.value === 'today') return { p_start: isoDay(today), p_end: isoDay(today) };
  if (period.value === 'all') return { p_start: null, p_end: null };
  const offset = period.value === '7' ? 0 : Number(period.value.slice(5));
  const end = addDays(today, -offset);
  return { p_start: isoDay(addDays(end, -6)), p_end: isoDay(end) };
}
{
  const today = jstToday();
  for (let i = 1; i <= 12; i++) {
    const end = addDays(today, -7 * i);
    const start = addDays(end, -6);
    const label = isoDay(start).slice(5).replace('-', '/') + '〜' + isoDay(end).slice(5).replace('-', '/') + '（7日間）';
    period.add(new Option(label, 'week:' + 7 * i));
  }
}

async function startAnalytics() {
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

  let request = 0;
  async function loadReport(session) {
    const current = ++request;
    login.hidden = Boolean(session);
    logout.hidden = !session;
    report.hidden = true;
    rows.replaceChildren();
    if (!session) {
      status.textContent = '管理者アカウントでログインしてください。';
      return;
    }
    status.textContent = '集計を読み込み中…';
    const { data, error } = await db.rpc('guide_page_view_summary_range', periodRange());
    if (current !== request) return;
    if (error) {
      status.textContent = error.code === '42501' ? 'このアカウントには閲覧権限がありません。'
        : '集計を読み込めません。Supabaseの設定を確認してください。';
      return;
    }
    total.textContent = '合計 ' + formatCount.format(data.reduce((sum, entry) => sum + BigInt(entry.views), 0n)) + ' 回';
    for (const entry of data) {
      const row = rows.insertRow();
      row.insertCell().textContent = labels[entry.page] ?? entry.page;
      row.insertCell().textContent = formatCount.format(BigInt(entry.views));
    }
    status.textContent = data.length ? '' : 'この期間の閲覧記録はまだありません。';
    report.hidden = false;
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
    rows.replaceChildren();
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) {
      status.textContent = 'ログアウトできませんでした。';
      return;
    }
    await loadReport(null);
  });
  period.addEventListener('change', async () => {
    const { data } = await db.auth.getSession();
    await loadReport(data.session);
  });
  const { data } = await db.auth.getSession();
  await loadReport(data.session);
}

startAnalytics().catch(() => { status.textContent = 'アクセス集計を起動できませんでした。'; });
