import { ensureCommunitySession, getCommunityClient } from './community-client.js';

const templates = {
  realm: '界域番号：\n次元名（サーバー名）：\n開始日：\n',
  bug: 'ページ・機能名：\n起きたこと：\n使っている端末・ブラウザ：\n',
  info: '内容：\n出典（ゲーム内表示・公式告知など）：\n',
  other: '',
};

const IMAGE_BUCKET = 'feedback-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1600;

const extByType = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

// 大きな写真は長辺1600pxのJPEGに縮小してから送る。GIFと小さい画像はそのまま送る。
// HEICなどブラウザが読める形式はJPEGに変換する。
async function prepareImage(file) {
  const ext = extByType[file.type];
  if (file.type === 'image/gif') {
    if (file.size > MAX_IMAGE_BYTES) throw new Error('写真が大きすぎます（1枚5MBまで）。');
    return { blob: file, ext: 'gif', type: file.type };
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (ext && file.size <= MAX_IMAGE_BYTES) return { blob: file, ext, type: file.type };
    throw new Error('読み込めない写真がありました。スクリーンショット等でお試しください。');
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && ext && file.size <= 2 * 1024 * 1024) {
    bitmap.close();
    return { blob: file, ext, type: file.type };
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('写真を変換できませんでした。');
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('写真が大きすぎます（1枚5MBまで）。');
  return { blob, ext: 'jpg', type: 'image/jpeg' };
}

export function initFeedback(panel) {
  const form = panel.querySelector('[data-feedback-form]');
  if (!form || form.dataset.ready) return;
  form.dataset.ready = '1';
  const fields = form.elements;
  const status = panel.querySelector('[data-feedback-status]');
  const submit = panel.querySelector('[data-feedback-submit]');
  const insertTemplate = panel.querySelector('[data-feedback-template]');
  const imageInput = panel.querySelector('[data-feedback-image]');
  const previews = panel.querySelector('[data-feedback-image-previews]');
  const selected = [];

  function renderPreviews() {
    previews.replaceChildren();
    previews.hidden = selected.length === 0;
    selected.forEach((item, index) => {
      const wrap = document.createElement('div');
      wrap.className = 'feedback-image-item';
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = '添付写真のプレビュー';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '外す';
      remove.addEventListener('click', () => {
        URL.revokeObjectURL(item.url);
        selected.splice(index, 1);
        renderPreviews();
      });
      wrap.append(img, remove);
      previews.append(wrap);
    });
  }

  function clearImages() {
    for (const item of selected) URL.revokeObjectURL(item.url);
    selected.length = 0;
    renderPreviews();
  }

  imageInput.addEventListener('change', () => {
    const files = [...(imageInput.files ?? [])];
    imageInput.value = '';
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        status.textContent = '画像ファイルを選んでください。';
        continue;
      }
      selected.push({ file, url: URL.createObjectURL(file) });
    }
    renderPreviews();
  });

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
    const uploadedPaths = [];
    try {
      const db = await getCommunityClient();
      if (!db) throw new Error('ご意見フォームは準備中です。');
      await ensureCommunitySession(db);
      if (selected.length) {
        const { data: sessionData } = await db.auth.getSession();
        const uid = sessionData.session?.user?.id;
        if (!uid) throw new Error('送信者を確認できません。');
        for (const [index, item] of selected.entries()) {
          status.textContent = '写真をアップロード中…（' + (index + 1) + '/' + selected.length + '）';
          const image = await prepareImage(item.file);
          const path = uid + '/' + crypto.randomUUID() + '.' + image.ext;
          const { error: uploadError } = await db.storage
            .from(IMAGE_BUCKET)
            .upload(path, image.blob, { contentType: image.type, upsert: false });
          if (uploadError) throw uploadError;
          uploadedPaths.push(path);
        }
      }
      status.textContent = '送信中…';
      const { error } = await db.rpc('feedback_submit', {
        p_category: fields.category.value,
        p_title: title,
        p_body: body,
        p_image_paths: uploadedPaths.length ? uploadedPaths : null,
      });
      if (error) throw error;
      form.reset();
      clearImages();
      status.textContent = '送信しました。ありがとうございました。';
    } catch (error) {
      if (uploadedPaths.length) {
        try {
          const db = await getCommunityClient();
          if (db) await db.storage.from(IMAGE_BUCKET).remove(uploadedPaths);
        } catch { /* 掃除に失敗しても送信エラー自体は伝える */ }
      }
      status.textContent = error.message || '送信できませんでした。';
    } finally {
      submit.disabled = false;
    }
  });
}
