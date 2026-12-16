let connection;
let signIn;

export function getCommunityClient() {
  if (!connection) {
    connection = connect().catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

async function connect() {
  const response = await fetch('data/skill-posts-config.json', { cache:'no-store' });
  if (!response.ok) throw new Error('投稿機能の設定を読み込めません。');
  const config = await response.json();
  if (!config.url || !config.publishableKey) return null;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  return createClient(config.url, config.publishableKey, {
    auth: { storageKey:'tsueken-skill-posts', detectSessionInUrl:false },
  });
}

export async function ensureCommunitySession(db) {
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  if (data.session) return;
  signIn ??= db.auth.signInAnonymously().then(({ error }) => {
    if (error) throw error;
  }).finally(() => { signIn = undefined; });
  await signIn;
}
