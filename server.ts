import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminAnalytics,
  AppNotification,
  CalendarEntry,
  MembershipPlan,
  MembershipTierId,
  NotificationPreferences,
  OccasionType,
  PaymentRecord,
  SavedOutfit,
  ScoringWeights,
  SeasonType,
  UserProfile,
  WardrobeItem,
  WeatherCondition,
} from './src/types.ts';
import {
  extractBearerToken,
  generateSixDigitCode,
  getMasterOwnerEmail,
  hashPassword,
  requireAuth,
  requireMasterOwner,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  extractMultipleGarmentsWithGemini,
  formatGeminiError,
  generateDailyAndTomorrowBrief,
  searchWardrobeWithGemini,
} from './server/gemini.ts';
import { createStarterProfile, createStarterWardrobe } from './server/seedData.ts';
import { readStore, toPublicUser, writeStore, type StoredUserRecord } from './server/store.ts';

function ensureUserDailyQuota(user: StoredUserRecord, plan: MembershipPlan): { allowed: boolean; remaining: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (user.lastAiUsageDate !== today) {
    user.aiCallsToday = 0;
    user.lastAiUsageDate = today;
  }
  if (plan.maxDailyAiCalls === -1) {
    return { allowed: true, remaining: -1 };
  }
  const remaining = Math.max(0, plan.maxDailyAiCalls - user.aiCallsToday);
  return { allowed: remaining > 0, remaining };
}

function clearUserBriefCache(store: ReturnType<typeof readStore>, userId: string): void {
  const prefix = `${userId}:`;
  for (const key of Object.keys(store.briefCache)) {
    if (key.startsWith(prefix)) {
      delete store.briefCache[key];
    }
  }
}

function seedStarterNotifications(userId: string, tomorrowColourName = 'Deep Navy', tomorrowHex = '#1F2A44'): AppNotification[] {
  const now = new Date().toISOString();
  return [
    {
      id: `notif-${Date.now()}-1`,
      userId,
      type: 'tomorrow_colour',
      title: `Tomorrow's AstroColour is ${tomorrowColourName}`,
      message: `Scheduled 8:00 PM Reminder: Prepare your outfit tonight. Your recommended colour for tomorrow is ${tomorrowColourName}.`,
      colourHex: tomorrowHex,
      createdAt: now,
      read: false,
    },
    {
      id: `notif-${Date.now()}-2`,
      userId,
      type: 'today_colour',
      title: "Today's Lucky Colour Ready",
      message: 'Your personalized horoscope colour alignment and wardrobe outfit matches are ready in Daily AstroColour.',
      colourHex: '#52734D',
      createdAt: now,
      read: false,
    },
  ];
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '20mb' }));

  // Public preview & auth status
  app.get('/api/auth/status', (req, res) => {
    const store = readStore();
    const masterEmail = getMasterOwnerEmail();
    const existingOwner = store.users.find((u) => u.role === 'master_owner');
    const envOwnerConfigured = Boolean(process.env.MASTER_OWNER_PASSWORD?.trim());

    let currentUser = null;
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        const found = store.users.find((u) => u.id === payload.userId && !u.suspended);
        if (found) currentUser = toPublicUser(found);
      }
    }

    res.json({
      authenticated: Boolean(currentUser),
      user: currentUser,
      masterOwnerEmail: masterEmail,
      masterOwnerClaimed: Boolean(existingOwner) || envOwnerConfigured,
      envOwnerConfigured,
    });
  });

  // One-time Master Owner setup when MASTER_OWNER_PASSWORD env var is not set
  app.post('/api/auth/bootstrap-owner', (req, res) => {
    const store = readStore();
    const envPass = process.env.MASTER_OWNER_PASSWORD?.trim();
    const existingOwner = store.users.find((u) => u.role === 'master_owner');

    if (envPass || existingOwner) {
      res.status(409).json({
        error: 'Master Owner account is already provisioned. Please sign in normally.',
      });
      return;
    }

    const { password, name } = req.body as { password?: string; name?: string };
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Choose a Master Owner password of at least 8 characters.' });
      return;
    }

    const email = getMasterOwnerEmail();
    const userId = `owner-${Date.now().toString(36)}`;
    const ownerRecord: StoredUserRecord = {
      id: userId,
      role: 'master_owner',
      email,
      passwordHash: hashPassword(password),
      emailVerified: true,
      twoFactorEnabled: false,
      mustChangePassword: false,
      suspended: false,
      membershipTier: 'premium',
      aiCallsToday: 0,
      lastAiUsageDate: new Date().toISOString().slice(0, 10),
      profile: createStarterProfile(name?.trim() || 'Master Owner', email),
      notificationPrefs: {
        reminderTime: store.settings.defaultReminderTime || '20:00',
        inAppEnabled: true,
        emailEnabled: true,
        pushEnabled: true,
        whatsappEnabled: false,
      },
      createdAt: new Date().toISOString(),
    };

    store.users.push(ownerRecord);
    store.wardrobe.push(...createStarterWardrobe(userId));
    store.notifications.push(...seedStarterNotifications(userId));
    writeStore(store);

    const token = signSessionToken({ userId: ownerRecord.id, role: ownerRecord.role });
    res.status(201).json({
      token,
      user: toPublicUser(ownerRecord),
    });
  });

  // Register standard user
  app.post('/api/auth/register', (req, res) => {
    const store = readStore();
    const { name, email, password, birthDate, zodiacSign } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      birthDate?: string;
      zodiacSign?: UserProfile['zodiacSign'];
    };

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!name?.trim() || !cleanEmail || !password || password.length < 6) {
      res.status(400).json({ error: 'Name, valid email, and password (6+ chars) are required.' });
      return;
    }

    const masterEmail = getMasterOwnerEmail();
    if (cleanEmail === masterEmail) {
      const envPass = Boolean(process.env.MASTER_OWNER_PASSWORD?.trim());
      const existingOwner = store.users.some((u) => u.role === 'master_owner');
      if (!envPass && !existingOwner) {
        res.status(403).json({
          code: 'MASTER_OWNER_UNCLAIMED',
          error:
            'This email is reserved for the Master Owner administrator. Use "Master Owner Setup" to claim and set your initial password.',
        });
      } else {
        res.status(403).json({
          code: 'MASTER_OWNER_CLAIMED',
          error:
            'This Master Owner email is already provisioned. Please sign in or use Forgot Password.',
        });
      }
      return;
    }

    if (store.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr-${Date.now().toString(36)}`;
    const verificationCode = generateSixDigitCode();
    const profile = createStarterProfile(name.trim(), cleanEmail);
    if (birthDate) profile.birthDate = birthDate;
    if (zodiacSign) profile.zodiacSign = zodiacSign;

    const newUser: StoredUserRecord = {
      id: userId,
      role: 'user',
      email: cleanEmail,
      passwordHash: hashPassword(password),
      emailVerified: false,
      verificationCode,
      twoFactorEnabled: false,
      mustChangePassword: false,
      suspended: false,
      membershipTier: 'free',
      aiCallsToday: 0,
      lastAiUsageDate: new Date().toISOString().slice(0, 10),
      profile,
      notificationPrefs: {
        reminderTime: store.settings.defaultReminderTime || '20:00',
        inAppEnabled: true,
        emailEnabled: true,
        pushEnabled: false,
        whatsappEnabled: false,
      },
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    store.wardrobe.push(...createStarterWardrobe(userId));
    store.notifications.push(...seedStarterNotifications(userId));
    store.notifications.unshift({
      id: `notif-ver-${Date.now()}`,
      userId,
      type: 'system',
      title: 'Verify Your Email Address',
      message: `Your AstroColour email verification code is ${verificationCode}. Enter it in Profile to verify your account.`,
      createdAt: new Date().toISOString(),
      read: false,
    });
    writeStore(store);

    const token = signSessionToken({ userId: newUser.id, role: newUser.role });
    res.status(201).json({
      token,
      user: toPublicUser(newUser),
      verificationCodeHint: verificationCode,
    });
  });

  // Login (supports Master Owner initial env password provisioning + forced password change + 2FA)
  app.post('/api/auth/login', (req, res) => {
    const store = readStore();
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const masterEmail = getMasterOwnerEmail();
    const envMasterPass = process.env.MASTER_OWNER_PASSWORD?.trim();

    let user = store.users.find((u) => u.email === cleanEmail);

    // Provision Master Owner on first login if MASTER_OWNER_PASSWORD env var is set
    if (!user && cleanEmail === masterEmail && envMasterPass) {
      if (password !== envMasterPass) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }
      const userId = `owner-${Date.now().toString(36)}`;
      user = {
        id: userId,
        role: 'master_owner',
        email: masterEmail,
        passwordHash: hashPassword(password),
        emailVerified: true,
        twoFactorEnabled: false,
        mustChangePassword: true, // Enforce changing initial env password after first login
        suspended: false,
        membershipTier: 'premium',
        aiCallsToday: 0,
        lastAiUsageDate: new Date().toISOString().slice(0, 10),
        profile: createStarterProfile('Master Owner', masterEmail),
        notificationPrefs: {
          reminderTime: store.settings.defaultReminderTime || '20:00',
          inAppEnabled: true,
          emailEnabled: true,
          pushEnabled: true,
          whatsappEnabled: false,
        },
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      store.wardrobe.push(...createStarterWardrobe(userId));
      store.notifications.push(...seedStarterNotifications(userId));
      writeStore(store);
    } else {
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
    }

    if (user.suspended) {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }

    if (user.twoFactorEnabled) {
      const code = generateSixDigitCode();
      user.twoFactorSecretCode = code;
      writeStore(store);
      res.json({
        requiresTwoFactor: true,
        email: user.email,
        twoFactorPreviewCode: code,
      });
      return;
    }

    const token = signSessionToken({ userId: user.id, role: user.role });
    res.json({
      token,
      user: toPublicUser(user),
    });
  });

  app.post('/api/auth/verify-2fa', (req, res) => {
    const store = readStore();
    const { email, code } = req.body as { email?: string; code?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (!user || !user.twoFactorSecretCode || user.twoFactorSecretCode !== (code || '').trim()) {
      res.status(401).json({ error: 'Invalid 2FA verification code.' });
      return;
    }
    user.twoFactorSecretCode = undefined;
    writeStore(store);
    const token = signSessionToken({ userId: user.id, role: user.role });
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const store = readStore();
    const { email } = req.body as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (!user) {
      res.json({
        sent: true,
        message: 'If an account matches this email, a reset code has been generated.',
      });
      return;
    }
    const resetCode = generateSixDigitCode();
    user.resetToken = resetCode;
    user.resetTokenExpiresAt = Date.now() + 1000 * 60 * 30;
    writeStore(store);
    res.json({
      sent: true,
      message: 'Password reset code generated.',
      resetCodePreview: resetCode,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const store = readStore();
    const { email, code, newPassword } = req.body as {
      email?: string;
      code?: string;
      newPassword?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const user = store.users.find((u) => u.email === cleanEmail);
    if (
      !user ||
      !user.resetToken ||
      user.resetToken !== (code || '').trim() ||
      (user.resetTokenExpiresAt ?? 0) < Date.now()
    ) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    user.resetToken = undefined;
    user.resetTokenExpiresAt = undefined;
    user.mustChangePassword = false;
    writeStore(store);
    res.json({ reset: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    user.mustChangePassword = false;
    writeStore(store);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    const { code } = req.body as { code?: string };
    if (!user.verificationCode || user.verificationCode !== (code || '').trim()) {
      res.status(400).json({ error: 'Verification code does not match.' });
      return;
    }
    user.emailVerified = true;
    user.verificationCode = undefined;
    writeStore(store);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/toggle-2fa', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    user.twoFactorEnabled = !user.twoFactorEnabled;
    writeStore(store);
    res.json({ user: toPublicUser(user) });
  });

  // Public preview data for landing/demo before sign-in
  app.get('/api/public/preview', (_req, res) => {
    const store = readStore();
    res.json({
      plans: store.plans.filter((p) => p.active),
      scoringWeights: store.scoringWeights,
      settings: store.settings,
      demoProfile: createStarterProfile('Guest Preview', 'preview@astrocolour.app'),
      demoWardrobe: createStarterWardrobe('demo'),
    });
  });

  // Authenticated user workspace state
  app.get('/api/me/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const user = store.users.find((u) => u.id === userId)!;
    const wardrobe = store.wardrobe.filter((w) => w.userId === userId);
    const savedOutfits = store.savedOutfits.filter((s) => s.userId === userId);
    const calendar = store.calendar.filter((c) => c.userId === userId);
    const notifications = store.notifications.filter((n) => n.userId === userId);

    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `${userId}:${today}`;
    const cachedBrief = store.briefCache[cacheKey] ?? null;

    res.json({
      user: toPublicUser(user),
      wardrobe,
      savedOutfits,
      calendar,
      notifications,
      plans: store.plans.filter((p) => p.active),
      scoringWeights: store.scoringWeights,
      settings: store.settings,
      cachedBrief,
    });
  });

  app.put('/api/me/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    user.profile = {
      ...user.profile,
      ...(req.body as Partial<UserProfile>),
      email: user.email,
    };
    const today = new Date().toISOString().slice(0, 10);
    delete store.briefCache[`${user.id}:${today}`];
    writeStore(store);
    res.json({ user: toPublicUser(user) });
  });

  app.put('/api/me/notification-prefs', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    user.notificationPrefs = {
      ...user.notificationPrefs,
      ...(req.body as Partial<NotificationPreferences>),
    };
    writeStore(store);
    res.json({ user: toPublicUser(user) });
  });

  // Wardrobe CRUD
  app.post('/api/wardrobe', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    const plan = store.plans.find((p) => p.id === user.membershipTier) ?? store.plans[0];
    const currentCount = store.wardrobe.filter((w) => w.userId === user.id).length;
    if (plan.maxWardrobeItems !== -1 && currentCount >= plan.maxWardrobeItems) {
      res.status(403).json({
        error: `Your ${plan.name} plan allows up to ${plan.maxWardrobeItems} wardrobe items. Upgrade in Membership for more.`,
      });
      return;
    }

    const body = req.body as Partial<WardrobeItem>;
    if (!body.name || !body.category || !body.subCategory || !body.colorName || !body.colorHex) {
      res.status(400).json({ error: 'Name, category, sub-category, and colour are required.' });
      return;
    }

    const newItem: WardrobeItem = {
      id: `${user.id.slice(0, 6)}-${Date.now().toString(36)}`,
      userId: user.id,
      name: body.name.trim(),
      category: body.category,
      subCategory: body.subCategory,
      colorName: body.colorName.trim(),
      colorHex: body.colorHex.trim(),
      secondaryColor: body.secondaryColor?.trim() || undefined,
      pattern: body.pattern || 'Solid',
      fabric: body.fabric?.trim() || 'Cotton',
      style: body.style || 'Smart Casual',
      formality: body.formality || 'Smart Casual',
      formalityScore: body.formalityScore ?? 6,
      versatilityScore: body.versatilityScore ?? 7,
      occasions: Array.isArray(body.occasions) && body.occasions.length > 0 ? body.occasions : ['Office', 'Casual'],
      seasons: Array.isArray(body.seasons) && body.seasons.length > 0 ? body.seasons : ['Spring', 'Autumn'],
      brand: body.brand?.trim() || undefined,
      matchingColours: Array.isArray(body.matchingColours) ? body.matchingColours : ['Cream', 'Deep Navy'],
      matchingNotes: body.matchingNotes?.trim() || undefined,
      imageUrl: body.imageUrl || undefined,
      notes: body.notes?.trim() || undefined,
      inLaundry: Boolean(body.inLaundry),
      wearCount: 0,
      createdAt: new Date().toISOString(),
    };

    store.wardrobe.unshift(newItem);
    clearUserBriefCache(store, user.id);
    writeStore(store);
    res.status(201).json(newItem);
  });

  app.post('/api/wardrobe/batch', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    const plan = store.plans.find((p) => p.id === user.membershipTier) ?? store.plans[0];
    const rawItems = (req.body as { items?: Partial<WardrobeItem>[] }).items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      res.status(400).json({ error: 'Please select at least one wardrobe item to import.' });
      return;
    }

    const existingNames = new Set(
      store.wardrobe
        .filter((w) => w.userId === user.id)
        .map((w) => `${w.name.toLowerCase()}:${w.colorHex.toLowerCase()}`)
    );

    const uniqueItems: Partial<WardrobeItem>[] = [];
    rawItems.forEach((body) => {
      if (!body?.name || !body.category || !body.subCategory) return;
      const dedupeKey = `${body.name.trim().toLowerCase()}:${(body.colorHex || '').toLowerCase()}`;
      if (existingNames.has(dedupeKey)) return;
      existingNames.add(dedupeKey);
      uniqueItems.push(body);
    });

    const existingCount = store.wardrobe.filter((w) => w.userId === user.id).length;
    if (plan.maxWardrobeItems !== -1 && existingCount + uniqueItems.length > plan.maxWardrobeItems) {
      res.status(403).json({
        error: `Importing ${uniqueItems.length} new item(s) would exceed your ${plan.name} plan limit (${plan.maxWardrobeItems} items, currently ${existingCount}). Upgrade in Membership for more.`,
      });
      return;
    }

    const created: WardrobeItem[] = [];
    uniqueItems.forEach((body, idx) => {
      const newItem: WardrobeItem = {
        id: `${user.id.slice(0, 6)}-${Date.now().toString(36)}-${idx}`,
        userId: user.id,
        name: body.name!.trim(),
        category: body.category!,
        subCategory: body.subCategory!,
        colorName: body.colorName?.trim() || 'Neutral',
        colorHex: body.colorHex?.trim() || '#52734D',
        secondaryColor: body.secondaryColor?.trim() || undefined,
        pattern: body.pattern || 'Solid',
        fabric: body.fabric?.trim() || 'Cotton',
        style: body.style || 'Smart Casual',
        formality: body.formality || 'Smart Casual',
        formalityScore: body.formalityScore ?? 6,
        versatilityScore: body.versatilityScore ?? 8,
        occasions: Array.isArray(body.occasions) && body.occasions.length > 0 ? body.occasions : ['Office', 'Casual'],
        seasons: Array.isArray(body.seasons) && body.seasons.length > 0 ? body.seasons : ['Spring', 'Autumn'],
        matchingColours: Array.isArray(body.matchingColours) ? body.matchingColours : [],
        matchingNotes: body.matchingNotes,
        imageUrl: body.imageUrl,
        inLaundry: false,
        wearCount: 0,
        createdAt: new Date().toISOString(),
      };
      store.wardrobe.unshift(newItem);
      created.push(newItem);
    });

    clearUserBriefCache(store, user.id);
    writeStore(store);
    res.status(201).json({ created, count: created.length });
  });

  app.patch('/api/wardrobe/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const idx = store.wardrobe.findIndex(
      (i) => i.id === req.params.id && i.userId === req.authUser!.id
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Wardrobe item not found.' });
      return;
    }
    store.wardrobe[idx] = {
      ...store.wardrobe[idx],
      ...(req.body as Partial<WardrobeItem>),
      id: store.wardrobe[idx].id,
      userId: store.wardrobe[idx].userId,
    };
    clearUserBriefCache(store, req.authUser!.id);
    writeStore(store);
    res.json(store.wardrobe[idx]);
  });

  app.delete('/api/wardrobe/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const before = store.wardrobe.length;
    store.wardrobe = store.wardrobe.filter(
      (i) => !(i.id === req.params.id && i.userId === req.authUser!.id)
    );
    if (store.wardrobe.length === before) {
      res.status(404).json({ error: 'Wardrobe item not found.' });
      return;
    }
    clearUserBriefCache(store, req.authUser!.id);
    writeStore(store);
    res.json({ deletedId: req.params.id });
  });

  // AI Multi-Item Wardrobe Image Extraction
  app.post('/api/wardrobe/extract-image', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const store = readStore();
      const user = store.users.find((u) => u.id === req.authUser!.id)!;
      const plan = store.plans.find((p) => p.id === user.membershipTier) ?? store.plans[0];
      const quota = ensureUserDailyQuota(user, plan);
      if (!quota.allowed) {
        res.status(429).json({
          error: `Daily AI usage limit reached for your ${plan.name} plan.`,
        });
        return;
      }

      const { imageDataUrl, useShowcaseAsset } = req.body as {
        imageDataUrl?: string;
        useShowcaseAsset?: boolean;
      };

      let mimeType = 'image/png';
      let base64Data = '';

      if (useShowcaseAsset) {
        const assetsBase = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
        const target = path.resolve(assetsBase, 'Warm_Modern_Wardrobe_Display_f3f98471.png');
        if (!target.startsWith(assetsBase + path.sep) || !fs.existsSync(target)) {
          res.status(404).json({ error: 'Showcase closet asset not found.' });
          return;
        }
        base64Data = fs.readFileSync(target).toString('base64');
        mimeType = 'image/png';
      } else {
        if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
          res.status(400).json({ error: 'Valid image data URL is required.' });
          return;
        }
        const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) {
          res.status(400).json({ error: 'Unsupported image format.' });
          return;
        }
        mimeType = match[1];
        base64Data = match[2];
      }

      const items = await extractMultipleGarmentsWithGemini(base64Data, mimeType);
      user.aiCallsToday += 1;
      writeStore(store);
      res.json({ items, user: toPublicUser(user) });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Natural-Language Wardrobe Search
  app.post('/api/wardrobe/ai-search', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const store = readStore();
      const { query } = req.body as { query?: string };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const wardrobe = store.wardrobe.filter((w) => w.userId === req.authUser!.id);
      const result = await searchWardrobeWithGemini(query.trim(), wardrobe);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Daily + Tomorrow Lucky Colour & Owned-Wardrobe Outfit Brief
  app.post('/api/daily-brief', async (req: AuthenticatedRequest, res) => {
    try {
      const store = readStore();
      const token = extractBearerToken(req);
      const payload = token ? verifySessionToken(token) : null;
      const user = payload ? store.users.find((u) => u.id === payload.userId) : undefined;

      const { date, occasion, weather, season, forceRefresh } = req.body as {
        date?: string;
        occasion?: OccasionType;
        weather?: WeatherCondition;
        season?: SeasonType;
        forceRefresh?: boolean;
      };

      const targetDate = date || new Date().toISOString().slice(0, 10);

      if (!user) {
        // Public demo mode brief (uses demo starter wardrobe and profile)
        const demoProfile = createStarterProfile('Guest Stylist', 'preview@astrocolour.app');
        const demoWardrobe = createStarterWardrobe('demo');
        const targetOcc = occasion || demoProfile.defaultOccasion;
        const targetWea = weather || demoProfile.defaultWeather;
        const targetSea = season || demoProfile.defaultSeason;
        const cacheKey = `demo:${targetDate}:${targetOcc}:${targetWea}:${targetSea}`;
        if (!forceRefresh && store.briefCache[cacheKey]) {
          res.json(store.briefCache[cacheKey]);
          return;
        }
        const brief = await generateDailyAndTomorrowBrief(
          demoProfile,
          demoWardrobe,
          {
            date: targetDate,
            occasion: targetOcc,
            weather: targetWea,
            season: targetSea,
            tone: store.settings.horoscopeTone,
            maxOutfits: 4,
          },
          store.scoringWeights
        );
        store.briefCache[cacheKey] = brief;
        writeStore(store);
        res.json(brief);
        return;
      }

      const plan = store.plans.find((p) => p.id === user.membershipTier) ?? store.plans[0];
      const targetOccasion = occasion || user.profile.defaultOccasion;
      const targetWeather = weather || user.profile.defaultWeather;
      const targetSeason = season || user.profile.defaultSeason;
      const cacheKey = `${user.id}:${targetDate}`;
      const userWardrobe = store.wardrobe.filter((w) => w.userId === user.id);

      const cached = store.briefCache[cacheKey];
      if (
        !forceRefresh &&
        cached &&
        cached.date === targetDate &&
        cached.luckyColour.zodiacSign === user.profile.zodiacSign &&
        cached.luckyColour.astrologySystem === user.profile.astrologySystem &&
        cached.context.occasion === targetOccasion &&
        cached.context.weather === targetWeather &&
        cached.context.season === targetSeason
      ) {
        const readyIds = new Set(userWardrobe.filter((w) => !w.inLaundry).map((w) => w.id));
        const valid = cached.outfits.every(
          (o) =>
            readyIds.has(o.upperItemId) &&
            readyIds.has(o.lowerItemId) &&
            readyIds.has(o.footwearItemId)
        );
        if (valid) {
          res.json({ ...cached, user: toPublicUser(user) });
          return;
        }
      }

      const quota = ensureUserDailyQuota(user, plan);
      if (!quota.allowed) {
        res.status(429).json({
          error: `You have reached today's AI limit (${plan.maxDailyAiCalls}) on the ${plan.name} plan. Upgrade for more recommendations.`,
        });
        return;
      }

      const brief = await generateDailyAndTomorrowBrief(
        user.profile,
        userWardrobe,
        {
          date: targetDate,
          occasion: targetOccasion,
          weather: targetWeather,
          season: targetSeason,
          tone: store.settings.horoscopeTone,
          maxOutfits: plan.maxOutfitRecommendations,
        },
        store.scoringWeights
      );

      user.aiCallsToday += 1;
      store.briefCache[cacheKey] = brief;

      // Auto-generate / refresh Tomorrow's Colour Reminder notification if enabled
      if (user.notificationPrefs.inAppEnabled) {
        const reminderExists = store.notifications.some(
          (n) =>
            n.userId === user.id &&
            n.type === 'tomorrow_colour' &&
            n.targetDate === brief.tomorrowDate
        );
        if (!reminderExists) {
          store.notifications.unshift({
            id: `notif-tom-${Date.now().toString(36)}`,
            userId: user.id,
            type: 'tomorrow_colour',
            title: `Tomorrow's AstroColour is ${brief.tomorrowColour.primaryColour.name}`,
            message: `Reminder scheduled for ${user.notificationPrefs.reminderTime}: Prepare your outfit tonight for ${brief.tomorrowDate}. ${brief.tomorrowColour.explanation}`,
            colourHex: brief.tomorrowColour.primaryColour.hex,
            targetDate: brief.tomorrowDate,
            read: false,
            createdAt: new Date().toISOString(),
          });
        }
      }

      writeStore(store);
      res.json({ ...brief, user: toPublicUser(user) });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Saved / Favourite Outfits
  app.post('/api/saved-outfits', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const body = req.body as Omit<SavedOutfit, 'id' | 'userId' | 'createdAt'>;
    const saved: SavedOutfit = {
      ...body,
      id: `sav-${Date.now().toString(36)}`,
      userId: req.authUser!.id,
      createdAt: new Date().toISOString(),
    };
    store.savedOutfits.unshift(saved);
    writeStore(store);
    res.status(201).json(saved);
  });

  app.patch('/api/saved-outfits/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const idx = store.savedOutfits.findIndex(
      (s) => s.id === req.params.id && s.userId === req.authUser!.id
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Saved outfit not found.' });
      return;
    }
    store.savedOutfits[idx] = {
      ...store.savedOutfits[idx],
      ...(req.body as Partial<SavedOutfit>),
      id: store.savedOutfits[idx].id,
      userId: store.savedOutfits[idx].userId,
    };
    writeStore(store);
    res.json(store.savedOutfits[idx]);
  });

  app.delete('/api/saved-outfits/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    store.savedOutfits = store.savedOutfits.filter(
      (s) => !(s.id === req.params.id && s.userId === req.authUser!.id)
    );
    writeStore(store);
    res.json({ deletedId: req.params.id });
  });

  // Calendar & Outfit History
  app.post('/api/calendar', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const body = req.body as Omit<CalendarEntry, 'id' | 'userId' | 'createdAt'>;
    const entry: CalendarEntry = {
      ...body,
      id: `cal-${Date.now().toString(36)}`,
      userId,
      createdAt: new Date().toISOString(),
    };
    store.calendar.unshift(entry);

    if (entry.status === 'worn') {
      const wornSet = new Set(entry.itemIds);
      store.wardrobe = store.wardrobe.map((w) =>
        w.userId === userId && wornSet.has(w.id)
          ? { ...w, wearCount: w.wearCount + 1 }
          : w
      );
    }

    writeStore(store);
    res.status(201).json({
      entry,
      wardrobe: store.wardrobe.filter((w) => w.userId === userId),
    });
  });

  app.patch('/api/calendar/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const idx = store.calendar.findIndex((c) => c.id === req.params.id && c.userId === userId);
    if (idx === -1) {
      res.status(404).json({ error: 'Calendar entry not found.' });
      return;
    }
    const prevStatus = store.calendar[idx].status;
    store.calendar[idx] = {
      ...store.calendar[idx],
      ...(req.body as Partial<CalendarEntry>),
      id: store.calendar[idx].id,
      userId,
    };
    if (prevStatus !== 'worn' && store.calendar[idx].status === 'worn') {
      const wornSet = new Set(store.calendar[idx].itemIds);
      store.wardrobe = store.wardrobe.map((w) =>
        w.userId === userId && wornSet.has(w.id)
          ? { ...w, wearCount: w.wearCount + 1 }
          : w
      );
    }
    writeStore(store);
    res.json({
      entry: store.calendar[idx],
      wardrobe: store.wardrobe.filter((w) => w.userId === userId),
    });
  });

  app.delete('/api/calendar/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    store.calendar = store.calendar.filter(
      (c) => !(c.id === req.params.id && c.userId === req.authUser!.id)
    );
    writeStore(store);
    res.json({ deletedId: req.params.id });
  });

  // Notifications
  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const notif = store.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.authUser!.id
    );
    if (notif) {
      notif.read = true;
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    store.notifications.forEach((n) => {
      if (n.userId === req.authUser!.id) n.read = true;
    });
    writeStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    store.notifications = store.notifications.filter(
      (n) => !(n.id === req.params.id && n.userId === req.authUser!.id)
    );
    writeStore(store);
    res.json({ ok: true });
  });

  // Membership Checkout (Razorpay-ready recording)
  app.post('/api/membership/checkout', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id)!;
    const { planId, method } = req.body as {
      planId?: MembershipTierId;
      method?: PaymentRecord['method'];
    };

    const plan = store.plans.find((p) => p.id === planId && p.active);
    if (!plan) {
      res.status(404).json({ error: 'Selected membership plan is unavailable.' });
      return;
    }

    const effectivePrice =
      plan.discountPercent > 0
        ? Math.round(plan.priceInr * (1 - plan.discountPercent / 100))
        : plan.priceInr;

    const payment: PaymentRecord = {
      id: `pay-${Date.now().toString(36)}`,
      userId: user.id,
      userEmail: user.email,
      planId: plan.id,
      planName: plan.name,
      amountInr: effectivePrice,
      method: method || 'Razorpay UPI',
      status: 'paid',
      referenceId: `rzp_test_${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };

    user.membershipTier = plan.id;
    store.payments.unshift(payment);
    store.notifications.unshift({
      id: `notif-mem-${Date.now().toString(36)}`,
      userId: user.id,
      type: 'membership',
      title: `Upgraded to ${plan.name} Plan`,
      message: `Your AstroColour ${plan.name} membership is now active (Ref: ${payment.referenceId}).`,
      createdAt: new Date().toISOString(),
      read: false,
    });

    writeStore(store);
    res.json({
      payment,
      user: toPublicUser(user),
    });
  });

  // =========================================================================
  // MASTER OWNER PROTECTED ROUTES (role === 'master_owner')
  // =========================================================================
  app.get('/api/admin/overview', requireMasterOwner, (_req, res) => {
    const store = readStore();
    const freeUsers = store.users.filter((u) => u.membershipTier === 'free').length;
    const basicUsers = store.users.filter((u) => u.membershipTier === 'basic').length;
    const premiumUsers = store.users.filter((u) => u.membershipTier === 'premium').length;
    const activeUsers = store.users.filter((u) => !u.suspended).length;
    const basicPlan = store.plans.find((p) => p.id === 'basic');
    const premiumPlan = store.plans.find((p) => p.id === 'premium');
    const monthlyRevenueInr =
      basicUsers * (basicPlan?.priceInr ?? 99) +
      premiumUsers * (premiumPlan?.priceInr ?? 199);

    const analytics: AdminAnalytics = {
      totalUsers: store.users.length,
      activeUsers,
      newRegistrations30d: store.users.length,
      freeUsers,
      basicUsers,
      premiumUsers,
      monthlyRevenueInr,
      annualProjectedInr: monthlyRevenueInr * 12,
      conversionRatePercent:
        store.users.length > 0
          ? Math.round(((basicUsers + premiumUsers) / store.users.length) * 100)
          : 0,
      churnRatePercent: 2.4,
      totalWardrobeItems: store.wardrobe.length,
      totalOutfitsLogged: store.calendar.filter((c) => c.status === 'worn').length,
    };

    res.json({
      analytics,
      users: store.users.map(toPublicUser),
      plans: store.plans,
      payments: store.payments,
      scoringWeights: store.scoringWeights,
      settings: store.settings,
    });
  });

  app.put('/api/admin/plans/:id', requireMasterOwner, (req, res) => {
    const store = readStore();
    const idx = store.plans.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Membership plan not found.' });
      return;
    }
    store.plans[idx] = {
      ...store.plans[idx],
      ...(req.body as Partial<MembershipPlan>),
      id: store.plans[idx].id,
    };
    writeStore(store);
    res.json(store.plans[idx]);
  });

  app.post('/api/admin/plans', requireMasterOwner, (req, res) => {
    const store = readStore();
    const body = req.body as MembershipPlan;
    if (!body.id || !body.name) {
      res.status(400).json({ error: 'Plan ID and name are required.' });
      return;
    }
    if (store.plans.some((p) => p.id === body.id)) {
      res.status(409).json({ error: 'Plan ID already exists.' });
      return;
    }
    store.plans.push(body);
    writeStore(store);
    res.status(201).json(body);
  });

  app.patch('/api/admin/users/:id', requireMasterOwner, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === req.authUser!.id && req.body.suspended === true) {
      res.status(400).json({ error: 'Master Owner cannot suspend their own account.' });
      return;
    }
    const { suspended, membershipTier } = req.body as {
      suspended?: boolean;
      membershipTier?: MembershipTierId;
    };
    if (typeof suspended === 'boolean') target.suspended = suspended;
    if (membershipTier) target.membershipTier = membershipTier;
    writeStore(store);
    res.json(toPublicUser(target));
  });

  app.delete('/api/admin/users/:id', requireMasterOwner, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    if (req.params.id === req.authUser!.id) {
      res.status(400).json({ error: 'Master Owner cannot delete their own account.' });
      return;
    }
    store.users = store.users.filter((u) => u.id !== req.params.id);
    store.wardrobe = store.wardrobe.filter((w) => w.userId !== req.params.id);
    store.calendar = store.calendar.filter((c) => c.userId !== req.params.id);
    store.savedOutfits = store.savedOutfits.filter((s) => s.userId !== req.params.id);
    store.notifications = store.notifications.filter((n) => n.userId !== req.params.id);
    writeStore(store);
    res.json({ deletedId: req.params.id });
  });

  app.put('/api/admin/scoring-weights', requireMasterOwner, (req, res) => {
    const store = readStore();
    const w = req.body as ScoringWeights;
    const sum =
      Number(w.horoscopeMatch) +
      Number(w.colourHarmony) +
      Number(w.occasionSuitability) +
      Number(w.styleCompatibility) +
      Number(w.footwearCompatibility) +
      Number(w.accessoryCompatibility);
    if (sum !== 100) {
      res.status(400).json({ error: `Scoring weights must total 100% (currently ${sum}%).` });
      return;
    }
    store.scoringWeights = w;
    store.briefCache = {};
    writeStore(store);
    res.json(store.scoringWeights);
  });

  app.put('/api/admin/settings', requireMasterOwner, (req, res) => {
    const store = readStore();
    store.settings = {
      ...store.settings,
      ...req.body,
    };
    writeStore(store);
    res.json(store.settings);
  });

  app.post('/api/admin/broadcast-notification', requireMasterOwner, (req, res) => {
    const store = readStore();
    const { title, message } = req.body as { title?: string; message?: string };
    if (!title?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const now = new Date().toISOString();
    store.users.forEach((u, idx) => {
      store.notifications.unshift({
        id: `notif-bc-${Date.now()}-${idx}`,
        userId: u.id,
        type: 'system',
        title: title.trim(),
        message: message.trim(),
        createdAt: now,
        read: false,
      });
    });
    writeStore(store);
    res.json({ sentCount: store.users.length });
  });

  // Always return JSON for unknown /api routes and API parsing/body errors
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    '/api',
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error: 'Upload payload is too large. Please upload a smaller image or fewer items.',
        });
        return;
      }
      if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      res.status(err?.status || 500).json({
        error: err?.message || 'Internal server error.',
      });
    }
  );

  // Mount Vite middleware in dev, or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AstroColour server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
