'use strict';

function officialPostId(input) {
  try {
    const url = new URL(input.trim());
    const hosts = ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'];
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.includes(url.hostname)) return null;
    return url.pathname.match(/^\/tsueken_JP\/status\/(\d{19})(?:\/(?:photo|video)\/\d+)?\/?$/i)?.[1] || null;
  } catch {
    return null;
  }
}

async function reviewAnnouncements() {
  const status = document.querySelector('#status');
  const list = document.querySelector('#candidates');
  const save = document.querySelector('#export');
  async function read(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('データの読み込みに失敗しました（HTTP ' + response.status + '）。');
    return response.json();
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    status.textContent = '管理画面はローカルプレビューで開いてください。';
    return;
  }
  const [timeline, config, recurring] = await Promise.all([
    read('../data/timeline.json'),
    read('../data/site-config.json'),
    read('../data/recurring-events.json'),
  ]);
  const staged = new Map();
  const existingPosts = new Set(timeline.map(event => event.officialPostId));
  const usedIds = new Set([...timeline, ...recurring.events].map(event => event.id));
  let nextId = 10000;
  const candidateForm = document.querySelector('#candidate-url-form');
  const input = candidateForm.elements.postUrl;
  const urlStatus = document.querySelector('#candidate-url-status');
  const pending = new Set();
  status.textContent = '未反映の候補はありません。';
  candidateForm.hidden = false;
  function updateStatus() {
    save.disabled = staged.size === 0;
    status.textContent = '確認済み ' + staged.size + '件';
  }
  save.addEventListener('click', () => {
    const output = JSON.stringify([...timeline, ...staged.values()], null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([output], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'timeline.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  function addCandidate(id) {
    const post = { id };
    const entry = document.createElement('details');
    entry.className = 'monster-entry';
    entry.innerHTML = `
      <summary></summary>
      <p><a target="_blank" rel="noopener noreferrer">公式Xで元の告知を見る</a></p>
      <form class="announcement-form">
        <label>名前 <input name="title" required maxlength="100"></label>
        <label>種別 <select name="type" required><option value="">選択</option></select></label>
        <label>シーズン <select name="season" required><option value="">選択</option></select></label>
        <label>シーズン内の日数 <input name="day" type="number" min="1" step="1"></label>
        <label>全サーバー共通の固定日 <input name="fixedDate" type="date"></label>
        <label>備考 <textarea name="note" rows="3" maxlength="1000"></textarea></label>
        <button type="submit">確認済みに追加</button>
        <button type="button" class="undo" hidden>取り消す</button>
        <p class="review-status" role="status"></p>
      </form>`;
    entry.open = true;
    const heading = entry.querySelector('summary');
    heading.textContent = '投稿 ' + id;
    entry.querySelector('a').href = 'https://x.com/tsueken_JP/status/' + post.id;
    const form = entry.querySelector('form');
    const message = entry.querySelector('.review-status');
    const undo = entry.querySelector('.undo');
    for (const type of ['幻獣追加', 'ダンジョン', 'シーズン']) form.elements.type.add(new Option(type, type));
    for (const season of Object.keys(config.starts)) {
      if (season !== 'S7') form.elements.season.add(new Option(season + ' ' + config.names[season], season));
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const title = form.elements.title.value.trim();
      const type = form.elements.type.value;
      const season = form.elements.season.value;
      const day = form.elements.day.valueAsNumber;
      const fixedDate = form.elements.fixedDate.value;
      const note = form.elements.note.value.trim();
      if (!title || !season || Number.isInteger(day) === Boolean(fixedDate)) {
        message.textContent = '名前とシーズンを選び、日数か固定日のどちらか一方を入力してください。';
        return;
      }
      const duplicate = [...timeline, ...staged.values()].some(item =>
        item.officialPostId !== post.id && item.name === title && item.type === type && item.season === season);
      if (duplicate) {
        message.textContent = '同じシーズンに同名・同種別の予定があります。';
        return;
      }
      while (usedIds.has(nextId)) nextId++;
      const id = staged.get(post.id)?.id ?? nextId;
      usedIds.add(id);
      staged.set(post.id, { id, name: title, type, season, ...(fixedDate ? { fixedDate } : { day }), note, officialPostId: post.id });
      heading.textContent = title + ' · ' + type;
      message.textContent = '確認済みに追加しました。';
      undo.hidden = false;
      updateStatus();
    });
    undo.addEventListener('click', () => {
      staged.delete(post.id);
      undo.hidden = true;
      message.textContent = '追加を取り消しました。';
      updateStatus();
    });
    list.append(entry);
  }
  candidateForm.addEventListener('submit', event => {
    event.preventDefault();
    const id = officialPostId(input.value);
    if (!id) {
      urlStatus.textContent = '公式アカウント @tsueken_JP の投稿URLを入力してください。';
      return;
    }
    if (existingPosts.has(id) || pending.has(id)) {
      urlStatus.textContent = 'この投稿は登録済みです。';
      return;
    }
    addCandidate(id);
    pending.add(id);
    updateStatus();
    candidateForm.reset();
    urlStatus.textContent = '候補を追加しました。元の告知を確認して予定を入力してください。';
    list.lastElementChild.querySelector('[name=title]').focus();
  });
}
reviewAnnouncements().catch(error => {
  document.querySelector('#status').textContent = error.message;
});
