'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

function applyTimeline(source) {
 const root = path.resolve(__dirname, '..');
 const target = path.join(root, 'data', 'timeline.json');
 const project = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 12);
 const backups = path.join(process.env.LOCALAPPDATA || os.homedir(), 'TsuekenGuide', 'timeline-backups', project);
 fs.mkdirSync(backups, { recursive: true });
 const lock = path.join(backups, 'update.lock');
 const handle = fs.openSync(lock, 'wx');
 try {
  const pending = fs.readFileSync(source);
  const current = fs.readFileSync(target);
  if (pending.equals(current)) {
   console.log('タイムラインに変更はありません。');
   return;
  }
  const working = fs.mkdtempSync(path.join(path.dirname(target), '.timeline-'));
  const draft = path.join(working, 'timeline.json');
  try {
   fs.writeFileSync(draft, pending);
   execFileSync(process.execPath, [path.join(root, 'validate-data.cjs'), draft], { stdio: 'inherit' });
   const stamp = new Date().toISOString().replace(/[:.]/g, '-');
   const folder = fs.mkdtempSync(path.join(backups, stamp + '-'));
   const backup = path.join(folder, 'timeline.json');
   fs.writeFileSync(backup, current, { flag: 'wx' });
   console.log('バックアップ: ' + backup);
   if (!fs.readFileSync(target).equals(current)) throw new Error('別の操作でタイムラインが変更されました。');
   fs.renameSync(draft, target);
   console.log('タイムラインを適用しました。');
  } finally {
   if (fs.existsSync(draft)) fs.unlinkSync(draft);
   fs.rmdirSync(working);
  }
 } finally {
  fs.closeSync(handle);
  fs.unlinkSync(lock);
 }
}

try {
 if (!process.argv[2]) throw new Error('適用する timeline.json を指定してください。');
 applyTimeline(process.argv[2]);
} catch (error) {
 console.error(error.message);
 process.exitCode = 1;
}
