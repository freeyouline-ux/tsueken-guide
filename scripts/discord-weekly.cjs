'use strict';

const {setTimeout: delay} = require('node:timers/promises');
const config = require('../data/site-config.json');
const timeline = require('../data/timeline.json');
const recurring = require('../data/recurring-events.json');
const {servers} = require('../data/servers.json');
const {defaultServerId, jstDate, serverSchedule, buildEvents, weeklySchedule} = require('../timeline-schedule');
const serversById = new Map(servers.map(server => [server.id, server]));
const guideUrl = 'https://freeyouline-ux.github.io/tsueken-guide/';
const emptyWeek = 'この週に始まる掲載済みの予定はありません。';

function messagesFor(server, date) {
  const schedule = serverSchedule(config, server, serversById.get(config.forecastSeasons.S6.referenceServerId));
  const weeks = weeklySchedule(buildEvents(timeline, recurring, schedule), date, recurring.definitions.rewards);
  const title = '**' + server.name + 'の週間予定**（' + server.realm + '）';
  const footer = '\n\n杖剣攻略ガイド · <' + guideUrl + '>';
  const messages = [];
  let content = title;
  for (const week of weeks) {
    const weekHeading = '\n\n**' + week.title + '**';
    let heading = weekHeading;
    const lines = week.items.length ? week.items.map(item => '• ' + item.title + (item.info ? '\n　' + item.info : '')) : [emptyWeek];
    for (const line of lines) {
      const limit = 2000 - title.length - weekHeading.length - footer.length - 1;
      const entry = line.length > limit ? line.slice(0, limit - 2).replace(/[\uD800-\uDBFF]$/, '') + '…' : line;
      if (content.length + heading.length + 1 + entry.length + footer.length > 2000) {
        messages.push(content + footer);
        content = title;
        heading = weekHeading;
      }
      content += heading + '\n' + entry;
      heading = '';
    }
  }
  messages.push(content + footer);
  return messages;
}

function subscriptionsFrom(value) {
  let rows;
  try {
    rows = JSON.parse(value);
  } catch {
    throw new Error('DISCORD_WEEKLY_SUBSCRIPTIONS のJSON形式を確認してください。');
  }
  if (!Array.isArray(rows)) throw new Error('DISCORD_WEEKLY_SUBSCRIPTIONS には配列を指定してください。');
  const seen = new Set();
  return rows.flatMap((row, index) => {
    const server = serversById.get(row?.serverId);
    if (!server) throw new Error('登録 ' + (index + 1) + ' のサーバーIDが見つかりません。');
    const match = typeof row.webhookUrl === 'string' &&
      /^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/(\d{17,22})\/([A-Za-z0-9_-]{20,})$/.exec(row.webhookUrl.trim());
    if (!match) throw new Error('登録 ' + (index + 1) + ' のDiscord Webhook URLを確認してください。');
    const [, id, token] = match;
    const key = server.id + '/' + id;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{server, url: 'https://discord.com/api/v10/webhooks/' + id + '/' + token + '?wait=true'}];
  });
}

async function sendMessage(url, content) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({content, allowed_mentions: {parse: []}}),
      });
    } catch {
      throw new Error('Discordに接続できませんでした。');
    }
    const retryAfter = Number(response.headers.get('retry-after'));
    await response.body?.cancel().catch(() => {});
    if (response.ok) return;
    if (response.status !== 429 || attempt === 2 || retryAfter < 0 || retryAfter > 15) {
      throw new Error('DiscordがHTTP ' + response.status + 'を返しました。');
    }
    await delay(Math.max(1, retryAfter) * 1000);
  }
}

async function main() {
  const [mode = 'preview', id = defaultServerId] = process.argv.slice(2);
  const date = jstDate();
  if (mode === 'preview') {
    const server = serversById.get(id);
    if (!server) throw new Error('プレビュー対象のサーバーIDが見つかりません。');
    console.log(messagesFor(server, date).join('\n\n'));
    return;
  }
  if (mode !== 'send') throw new Error('preview または send を指定してください。');
  const configValue = process.env.DISCORD_WEEKLY_SUBSCRIPTIONS?.trim();
  if (!configValue) {
    console.log('Discordの配信先は未登録です。');
    return;
  }
  for (const {server, url} of subscriptionsFrom(configValue)) {
    try {
      for (const content of messagesFor(server, date)) await sendMessage(url, content);
      console.log(server.id + ' の週間予定を送信しました。');
    } catch (error) {
      console.error(server.id + ' の配信に失敗しました。' + error.message);
      process.exitCode = 1;
    }
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
