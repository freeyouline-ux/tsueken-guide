import { ensureCommunitySession, getCommunityClient } from './community-client.js';

const templates = {
  realm: '界域番号：\n次元名（サーバー名）：\n開始日：\n',
  bug: 'ページ・機能名：\n起きたこと：\n使っている端末・ブラウザ：\n',
  info: '内容：\n出典（ゲーム内表示・公式告知など）：\n',
  other: '',
};

export function initFeedback(panel) {
  const form = panel.querySelector('[data-feedback-form]');
  if (!form || form.dataset.ready) return;
  form.dataset.ready = '1';
  const fields = form.elements;
  const status = panel.querySelector('[data-feedback-status]');
  const submit = panel.querySelector('[data-feedback-submit]');
  const insertTemplate = panel.querySelector('[data-feedback-template]');

  insertTemplate.addEventListener('click', () => {
    const template = templates[fields.category.value] ?? '';
    if (!template) {
      status.textContent = 'この区分のテンプレートはありません。';
      return;
    }
    if (fields.body.value.trim() && !window.confirm('本文をテンプレートで置き換えますか？')) return;
    fields.body.value = template;
    fields.body.focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const title = fields.title.value.trim();
    const body = fields.body.value.trim();
    if (!title || !body) {
      status.textContent = 'タイトルと本文を入力してください。';
      return;
    }
    submit.disabled = true;
    status.textContent = '送信中…';
    try {
      const db = await getCommunityClient();
      if (!db) throw new Error('ご意見フォームは準備中です。');
      await ensureCommunitySession(db);
      const { error } = await db.rpc('feedback_submit', {
        p_category: fields.category.value,
        p_title: title,
        p_body: body,
      });
      if (error) throw error;
      form.reset();
      status.textContent = '送信しました。ありがとうございました。';
    } catch (error) {
      status.textContent = error.message || '送信できませんでした。';
    } finally {
      submit.disabled = false;
    }
  });
}
