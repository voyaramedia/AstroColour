import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { Request } from 'express';

function readProjectId(): string | undefined {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return undefined;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    if (!raw.projectId || raw.projectId === 'remixed-project-id') return undefined;
    return raw.projectId;
  } catch {
    return undefined;
  }
}

function getFirebaseAdminAuth() {
  const projectId = readProjectId();
  if (!projectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export async function verifyFirebaseBearerToken(req: Request): Promise<DecodedIdToken | null> {
  const customHeader = req.headers['x-firebase-auth'];
  let token = typeof customHeader === 'string' ? customHeader.trim() : '';
  if (!token) {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      token = header.slice(7).trim();
    }
  }
  if (!token) return null;
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) return null;
  try {
    // Only verifies ID token signature/claims (no IAM required, works on Starter Tier)
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}
