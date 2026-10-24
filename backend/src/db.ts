import pg from 'pg';

export type Role = 'user' | 'creator' | 'moderator' | 'admin';

export interface Actor {
  userId: string | null;
  roles: Role[];
}

export const GUEST: Actor = { userId: null, roles: [] };

export type Tx = pg.PoolClient;

export class Db {
  readonly pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString, max: 10 });
  }

  /**
   * Request path: runs `fn` as the restricted `lefa_app` role with the actor's identity set,
   * so row level security policies and trigger actor checks apply to every statement.
   */
  async asActor<T>(actor: Actor, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE lefa_app');
      await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.roles', $2, true)", [
        actor.userId ?? '',
        actor.roles.join(','),
      ]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /** Service path: owner connection that bypasses RLS. Use only for auth bookkeeping and system writes. */
  async asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  close(): Promise<void> {
    return this.pool.end();
  }
}
