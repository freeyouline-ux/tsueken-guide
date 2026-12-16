let connection;
let adminConnection;
let signIn;

export function getCommunityClient() {
  if (!connection) {
    connection = connect('tsueken-skill-posts').catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export function getCommunityAdminClient() {
  if (!adminConnection) {
    adminConnection = connect('tsueken-analytics-admin').catch(error => {
      adminConnection = undefined;
      throw error;
    });
  }
  return adminConnection;
}

async function connect(storageKey) {
  const response = await fetch('data/skill-posts-config.json', { cache:'no-store' });
  if (!response.ok) throw new Error('投稿機能の設定を読み込めません。');
  const config = await response.json();
  if (!config.url || !config.publishableKey) return null;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  return createClient(config.url, config.publishableKey, {
    auth: { storageKey, detectSessionInUrl:false },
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
