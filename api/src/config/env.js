import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../..');

// Real environment variables (Hostinger hPanel) always win. Local .env files are
// only a development convenience and are git-ignored: never commit secrets.
dotenv.config({ path: path.join(ROOT_DIR, '.env') });
dotenv.config({ path: path.join(ROOT_DIR, 'api', '.env') });

const bool = (def) =>
  z
    .string()
    .default(def)
    .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  PORT: z.union([z.string(), z.number()]).default('5000').transform((v) => (typeof v === 'number' ? v : parseInt(v, 10))),
  NODE_ENV: z.string().default('production'),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.string().default('3306').transform((v) => parseInt(v, 10)),
  DB_NAME: z.string().default('drive_clinic'),
  DB_USER: z.string().default('root'),
  DB_PASS: z.string().default(''),
  // Pool size, and how long (ms) the pool keeps an idle connection open.
  // DB_IDLE_TIMEOUT_MS must stay well below the server's wait_timeout
  // (Hostinger: 20 s); the default 10 s leaves a 10 s margin.
  DB_CONNECTION_LIMIT: z.string().default('5').transform((v) => Math.max(1, parseInt(v, 10) || 5)),
  DB_IDLE_TIMEOUT_MS: z.string().default('10000').transform((v) => Math.max(1000, parseInt(v, 10) || 10000)),
  CORS_ORIGIN: z.string().default('https://thedriveclinic.com'),
  SMTP_HOST: z.string().default('smtpout.secureserver.net'),
  SMTP_PORT: z.string().default('465').transform((v) => parseInt(v, 10)),
  SMTP_SECURE: bool('true'),
  SMTP_USER: z.string().default('Care@thedriveclinic.com'),
  SMTP_PASS: z.string().default(''),
  NOTIFICATION_EMAIL: z.string().default('Care@thedriveclinic.com, thedriveclinic@gmail.com'),
  NOTIFICATION_FROM: z.string().default('"The Drive Clinic" <Care@thedriveclinic.com>'),

  // --- CRM ---
  // Studio that public website leads/bookings belong to (Jammu = 1).
  DEFAULT_STUDIO_ID: z.string().default('1').transform((v) => parseInt(v, 10)),
  // Session lifetime: idle timeout and absolute maximum, in hours.
  SESSION_IDLE_HOURS: z.string().default('72').transform((v) => parseInt(v, 10)),
  SESSION_MAX_HOURS: z.string().default('720').transform((v) => parseInt(v, 10)),
  // Secure cookies require HTTPS. Defaults to true unless NODE_ENV=development.
  COOKIE_SECURE: z.string().optional(),
  // Run pending migrations automatically at startup (for hosts without a shell).
  AUTO_MIGRATE: bool('false'),
  // One-time owner bootstrap: used only while the users table is empty.
  // Remove CRM_OWNER_PASSWORD from the environment after the first start.
  CRM_OWNER_EMAIL: z.string().default(''),
  CRM_OWNER_PASSWORD: z.string().default(''),
  CRM_OWNER_NAME: z.string().default('The Drive Clinic Owner'),
  BCRYPT_COST: z.string().default('12').transform((v) => parseInt(v, 10)),
  // Number of reverse proxies in front of Node (Hostinger CDN) for client IPs.
  TRUST_PROXY: z.string().default('1')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

const data = parsed.data;
data.COOKIE_SECURE =
  data.COOKIE_SECURE === undefined ? data.NODE_ENV !== 'development' && data.NODE_ENV !== 'test' : data.COOKIE_SECURE === 'true';

export const env = data;
