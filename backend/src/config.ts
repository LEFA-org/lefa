export interface Config {
  databaseUrl: string;
  port: number;
  signingSecret: string;
  storageDir: string;
  allowedOrigins: string[];
  cookieSecure: boolean;
  /** Upload size caps in bytes (open decision PRD §12 — conservative defaults). */
  maxBytes: { image: number; document: number; model: number; data: number };
  /** Local LDraw parts library (CC BY 4.0); optional. */
  ldrawDir: string | null;
  /**
   * S5 commerce. Fee rates and the PG are open decisions (PRD S5 §12): rates are basis points from env,
   * and only the sandbox provider exists until a PG contract is signed — it never moves real money.
   */
  commerce: { provider: 'sandbox' | 'disabled'; webhookSecret: string; platformFeeBps: number; pgFeeBps: number; refundWindowDays: number };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const signingSecret = env.STORAGE_SIGNING_SECRET;
  if (!signingSecret) throw new Error('STORAGE_SIGNING_SECRET is required');
  if (env.NODE_ENV === 'production' && signingSecret.startsWith('dev-')) {
    throw new Error('STORAGE_SIGNING_SECRET must be changed in production');
  }
  return {
    databaseUrl,
    port: Number(env.PORT ?? 4000),
    signingSecret,
    storageDir: env.STORAGE_DIR ?? '.storage',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    cookieSecure: env.COOKIE_SECURE === 'true',
    maxBytes: { image: 10 * 1024 * 1024, document: 50 * 1024 * 1024, model: 30 * 1024 * 1024, data: 10 * 1024 * 1024 },
    ldrawDir: env.LDRAW_DIR || null,
    commerce: {
      // The sandbox must never run in production: commerce is off there until a real provider is wired.
      provider: env.NODE_ENV === 'production' ? 'disabled' : (env.PAYMENT_PROVIDER === 'disabled' ? 'disabled' : 'sandbox'),
      webhookSecret: env.PG_WEBHOOK_SECRET ?? 'dev-only-pg-webhook-secret',
      platformFeeBps: Number(env.PLATFORM_FEE_BPS ?? 1500),
      pgFeeBps: Number(env.PG_FEE_BPS ?? 330),
      refundWindowDays: Number(env.REFUND_WINDOW_DAYS ?? 7),
    },
  };
}
