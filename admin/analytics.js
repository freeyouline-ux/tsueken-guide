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
  'cooking': '料理',
  'notices': 'ご意見フォーム',
  'appearance': '幻装',
  'synchro': '幻獣育成シミュレーター',
  'collab': 'コラボイベント',
  'collab-railgun': '超電磁砲Tコラボ',
  'updates': '更新履歴',
  'skills-guide': 'スキルの案内ページ',
  'relic-guide': '遺物の案内ページ',
  'equipment-guide': '装備の案内ページ',
  'destiny-guide': '運命探しの案内ページ',
  'cooking-guide': '料理の案内ページ',
  'monster-guide': '魔物の案内ページ',
  'companions-guide': '仲間の案内ページ',
  'pets-guide': '幻獣の案内ページ',
  'events': 'イベント・ダンジョン一覧',
  'event-detail': 'イベント・ダンジョン詳細',
};
const formatCount = new Intl.NumberFormat('ja-JP');
// 日付は日本時間で計算する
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
  return { p_start: isoDay(addDays(today, -6)), p_end: isoDay(today) };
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
    const { data, error } = await db.rpc('guide_page_view_daily_range', periodRange());
    if (current !== request) return;
    if (error) {
      status.textContent = error.code === '42501' ? 'このアカウントには閲覧権限がありません。'
        : '集計を読み込めません。Supabaseの設定を確認してください。';
      return;
    }
    const daily = period.value !== 'all';
    const days = daily ? [...new Set(data.map(entry => entry.day))].sort() : [] ;
    const pages = [...new Set([...Object.keys(labels), ...data.map(entry => entry.page)])];
    const byKey = new Map();
    for (const entry of data) { const key = entry.day + '|' + entry.page; byKey.set(key, (byKey.get(key) ?? 0n) + BigInt(entry.views)); }
    const pageTotal = page => data.filter(e => e.page === page).reduce((sum, e) => sum + BigInt(e.views), 0n);
    pages.sort((a, b) => Number(pageTotal(b) - pageTotal(a)));
    total.textContent = '合計 ' + formatCount.format(data.reduce((sum, entry) => sum + BigInt(entry.views), 0n)) + ' 回';
    const head = document.querySelector('#analytics-rows').closest('table').querySelector('thead tr');
    head.replaceChildren();
    for (const label of ['画面', ...days.map(day => day.slice(5).replace('-', '/')), '合計']) {
      const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = label; head.append(cell);
    }
    for (const page of pages) {
      const row = rows.insertRow();
      row.insertCell().textContent = labels[page] ?? page;
      for (const day of days) row.insertCell().textContent = formatCount.format(byKey.get(day + '|' + page) ?? 0n);
      row.insertCell().textContent = formatCount.format(pageTotal(page));
    }
    if (days.length > 1) {
      const row = rows.insertRow();
      row.insertCell().textContent = '日別合計';
      for (const day of days) {
        row.insertCell().textContent = formatCount.format(data.filter(e => e.day === day).reduce((sum, e) => sum + BigInt(e.views), 0n));
      }
      row.insertCell().textContent = formatCount.format(data.reduce((sum, e) => sum + BigInt(e.views), 0n));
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
