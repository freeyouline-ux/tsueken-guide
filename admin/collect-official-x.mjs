import { readFile, writeFile, rename } from 'node:fs/promises';

export function categories(text) {
  const relevant = text.replace(/https?:\/\/\S+/g, '');
  return [
    [/幻獣/, '幻獣追加'],
    [/ダンジョン/, 'ダンジョン'],
    [/シーズン|新章/, 'シーズン'],
  ].filter(([pattern]) => pattern.test(relevant)).map(([, type]) => type);
}

async function collect(file) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) throw new Error('Set the X_BEARER_TOKEN Actions secret before running this workflow.');
  async function request(path, params = {}) {
    const url = new URL(path, 'https://api.x.com');
    url.search = new URLSearchParams(params);
    const result = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(30000),
    });
    if (!result.ok) throw new Error('X API request failed: HTTP ' + result.status);
    const body = await result.json();
    if (body.errors?.length) throw new Error('X API returned incomplete data.');
    return body;
  }
  let state = { cursor: '', candidates: [] };
  try {
    state = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const initialState = JSON.stringify(state);
  const userId = state.userId || (await request('/2/users/by/username/tsueken_JP')).data.id;
  const options = { max_results: '20', exclude: 'retweets,replies', 'tweet.fields': 'created_at' };
  if (state.cursor) options.since_id = state.cursor;
  const candidates = new Map(state.candidates.map(post => [post.id, post]));
  let cursor = state.cursor;
  do {
    const page = await request('/2/users/' + userId + '/tweets', options);
    for (const post of page.data || []) {
      if (!cursor || BigInt(post.id) > BigInt(cursor)) cursor = post.id;
      const types = categories(post.text);
      if (!types.length || candidates.has(post.id)) continue;
      candidates.set(post.id, { id: post.id, date: post.created_at, types });
    }
    options.pagination_token = state.cursor ? page.meta?.next_token : undefined;
  } while (options.pagination_token);
  const updated = { cursor, candidates: [...candidates.values()].sort((a,b) => a.id.length-b.id.length || a.id.localeCompare(b.id)).reverse(), userId };
  if (JSON.stringify(updated) === initialState) return;
  await writeFile(file + '.tmp', JSON.stringify(updated, null, 2) + '\n');
  await rename(file + '.tmp', file);
}

if (process.argv[2]) collect(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
