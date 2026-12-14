#!/usr/bin/env node
/**
 * Creates the studio owner account (once).
 * The password is read from the environment variable CRM_OWNER_PASSWORD or from
 * standard input — never from a command-line argument (shell history / ps).
 *
 *   CRM_OWNER_EMAIL=owner@example.com node api/scripts/create-owner.js < password.txt
 */
import { createOwner } from '../src/crm/auth.js';
import { closePool } from '../src/db.js';

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0];
}

const email = process.env.CRM_OWNER_EMAIL;
const name = process.env.CRM_OWNER_NAME || 'The Drive Clinic Owner';
const password = process.env.CRM_OWNER_PASSWORD || (await readStdin());

try {
  if (!email || !password) throw new Error('Set CRM_OWNER_EMAIL and provide the password via CRM_OWNER_PASSWORD or stdin.');
  const id = await createOwner({ email, password, name, studioId: Number(process.env.DEFAULT_STUDIO_ID || 1) });
  console.log(`Owner account created (user id ${id}) for ${email}.`);
  process.exitCode = 0;
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
