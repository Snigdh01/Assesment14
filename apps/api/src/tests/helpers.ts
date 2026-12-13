import type { Express } from 'express';
import request from 'supertest';
import { createTestDatabase, type Db } from '../db/index.js';
import { seedDatabase, DEMO_ACCOUNTS, DEMO_PASSWORD } from '../db/seed.js';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { hmac } from '../lib/ids.js';

export interface TestContext {
  app: Express;
  db: Db;
}

export function setup(): TestContext {
  const db = createTestDatabase();
  seedDatabase(db);
  const app = createApp(db);
  return { app, db };
}

export const PASSWORD = DEMO_PASSWORD;

export async function login(app: Express, role: 'viewer' | 'content_editor' | 'media_ops' | 'subscription_support' | 'admin') {
  const account = DEMO_ACCOUNTS.find((a) => a.role === role)!;
  const response = await request(app).post('/api/v1/auth/login').send({ email: account.email, password: PASSWORD });
  if (response.status !== 200) throw new Error(`login failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.data as {
    user: { id: string; email: string; role: string };
    tokens: { accessToken: string; refreshToken: string };
  };
}

export function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

export function signWebhook(payload: string): string {
  return `sha256=${hmac(config.paymentWebhookSecret, payload)}`;
}
