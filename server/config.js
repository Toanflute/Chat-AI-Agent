import fs from 'node:fs';
import path from 'node:path';

function loadDotEnv() {
  const file = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

const root = process.cwd();

export const config = {
  port: Number(process.env.PORT || 8080),
  host: process.env.HOST || '0.0.0.0',
  env: process.env.NODE_ENV || 'development',
  dbPath: path.resolve(root, process.env.DB_PATH || './data/gopchat.db'),
  jwtSecret: process.env.JWT_SECRET || 'gopchat-dev-secret-change-me',
  sessionTtl: Number(process.env.SESSION_TTL || 604800),
  encryptionKey: process.env.ENCRYPTION_KEY || 'gopchat-dev-encryption-key-change-me',
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 8080}`,
  ai: {
    defaultMode: process.env.AI_DEFAULT_MODE || 'suggest',
    defaultProvider: process.env.AI_DEFAULT_PROVIDER || 'mock',
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || '',
  },
  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
  },
  meta: {
    appId: process.env.META_APP_ID || '',
    appSecret: process.env.META_APP_SECRET || '',
    verifyToken: process.env.META_VERIFY_TOKEN || 'gopchat-webhook-verify',
  },
  zalo: {
    appId: process.env.ZALO_APP_ID || '',
    appSecret: process.env.ZALO_APP_SECRET || '',
    oaId: process.env.ZALO_OA_ID || '',
  },
  tiktok: {
    clientKey: process.env.TIKTOK_CLIENT_KEY || '',
    clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
  },
  isProduction: (process.env.NODE_ENV || 'development') === 'production',
};

export const ROOT = root;
