import { Pool, type PoolClient } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { config } from './config';
import type { AuthPort, Profile, Verification } from './auth-core';

let pool: Pool | undefined;
export function database() {
  if (!pool) {
    const c = config();
    pool = new Pool({ connectionString: c.database, max: 2, idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000, query_timeout: 8000, allowExitOnIdle: true,
      ssl: { rejectUnauthorized: true, ...(c.ca ? { ca: c.ca } : {}) } });
    pool.on('error', () => { /* never log credentials or driver messages */ });
  }
  return pool;
}
export async function transaction<T>(work: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  let destroy = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { destroy = true; }
    throw error;
  } finally { client.release(destroy); }
}
const fields = 'id,login,nome,perfil,email,ativo';
async function audit(tx: Pool | PoolClient, type: string, actor: string | null) {
  await tx.query('SELECT wc.registrar_auditoria_acesso($1,$2)', [type, actor]);
}
async function verify(email: string, password: string): Promise<Verification> {
  const c = config();
  const client = createClient(c.supabase, c.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error',
      signal: AbortSignal.timeout(8000), cache: 'no-store' }) },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { kind: error.status === 429 ? 'limited'
    : [400,401,403,422].includes(error.status || 0) ? 'invalid' : 'unavailable' };
  if (!data.user || !data.session) return { kind: 'unavailable' };
  // Supabase verified the credentials. Discard and revoke the transient Auth session.
  // The Wilson session is separate, opaque, server-side and fixed to 30 minutes.
  const id = data.user.id;
  const { error: revoke } = await client.auth.signOut({ scope: 'local' });
  if (revoke) return { kind: 'unavailable' };
  return { kind: 'ok', id };
}
export const cloudPort: AuthPort = {
  async reserveAttempt() {
    const result = await database().query<{ tentativas: number }>(`
      INSERT INTO wc.cloud_tentativas_login(singleton,janela,tentativas) VALUES(true,statement_timestamp(),1)
      ON CONFLICT(singleton) DO UPDATE SET
        tentativas=CASE WHEN wc.cloud_tentativas_login.janela <= statement_timestamp()-interval '60 seconds'
          THEN 1 ELSE least(7,wc.cloud_tentativas_login.tentativas+1) END,
        janela=CASE WHEN wc.cloud_tentativas_login.janela <= statement_timestamp()-interval '60 seconds'
          THEN statement_timestamp() ELSE wc.cloud_tentativas_login.janela END
      RETURNING tentativas`);
    return result.rows[0].tentativas;
  },
  async profileByLogin(login) {
    return (await database().query<Profile>('SELECT '+fields+' FROM wc.usuarios WHERE login=$1', [login])).rows[0] || null;
  },
  verify,
  async openSession(id, hash, previous) {
    return transaction(async tx => {
      const profile = (await tx.query<Profile>('SELECT '+fields+" FROM wc.usuarios WHERE id=$1 AND ativo AND perfil='COMANDANTE'", [id])).rows[0];
      if (!profile) return null;
      await tx.query('DELETE FROM wc.cloud_sessoes WHERE expira_em<=CURRENT_TIMESTAMP');
      if (previous) await tx.query('DELETE FROM wc.cloud_sessoes WHERE token_hash=$1', [previous]);
      await tx.query('INSERT INTO wc.cloud_sessoes(token_hash,usuario_id) VALUES($1,$2)', [hash,id]);
      await audit(tx,'LOGIN_SUCESSO',profile.login);
      return profile;
    });
  },
  async session(hash) {
    return (await database().query<Profile>(`
      SELECT u.id,u.login,u.nome,u.perfil,u.email,u.ativo FROM wc.cloud_sessoes s
      JOIN wc.usuarios u ON u.id=s.usuario_id
      WHERE s.token_hash=$1 AND s.expira_em>CURRENT_TIMESTAMP AND u.ativo AND u.perfil='COMANDANTE'`, [hash])).rows[0] || null;
  },
  async closeSession(hash) {
    return transaction(async tx => {
      const result = await tx.query<{login:string}>(`
        DELETE FROM wc.cloud_sessoes s USING wc.usuarios u
        WHERE s.token_hash=$1 AND s.usuario_id=u.id AND s.expira_em>CURRENT_TIMESTAMP
        RETURNING u.login`, [hash]);
      if (!result.rows.length) return false;
      await audit(tx, 'LOGOUT', result.rows[0].login);
      return true;
    });
  },
  async audit(type) { await audit(database(),type,null); }
};
