import type { AuthConfig } from './auth-core';

export function config() {
  const url = new URL(process.env.WC_SUPABASE_URL || '');
  if (url.protocol !== 'https:' || !/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname) || url.origin !== url.href.replace(/\/$/, '')) {
    throw new Error('Invalid Supabase URL');
  }
  const key = process.env.WC_SUPABASE_PUBLISHABLE_KEY || '';
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw new Error('Expected publishable key');
  const origin = new URL(process.env.WC_APP_ORIGIN || '');
  if (origin.href !== origin.origin + '/' || origin.username || origin.password ||
    !(origin.protocol === 'https:' || (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
    throw new Error('Invalid application origin');
  }
  const db = new URL(process.env.WC_DATABASE_URL || '');
  const ref = url.hostname.split('.')[0];
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname.endsWith('.pooler.supabase.com')
    || db.port !== '6543' || decodeURIComponent(db.username) !== 'wc_cloud_app.' + ref
    || !db.password || db.pathname !== '/postgres' || db.search || db.hash) throw new Error('Restricted transaction pooler required');
  const auth: AuthConfig = { origin: origin.origin, secure: origin.protocol === 'https:' };
  return { supabase: url.origin, key, auth, database: db.href, ca: process.env.WC_DB_CA_PEM || undefined };
}
