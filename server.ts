import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type {
  OccasionType,
  ScoringWeights,
  SeasonType,
  UserProfile,
  WardrobeItem,
  WeatherCondition,
} from './src/types.ts';
import { verifyFirebaseBearerToken } from './server/firebaseAuth.ts';
import {
  extractMultipleGarmentsWithGemini,
  formatGeminiError,
  generateDailyAndTomorrowBrief,
  searchWardrobeWithGemini,
} from './server/gemini.ts';
import { createStarterProfile } from './server/seedData.ts';
import { DEFAULT_SETTINGS, DEFAULT_WEIGHTS, type SystemSettings } from './src/utils/starterData.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '20mb' }));

  // Public health & service readiness check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'astrocolour' });
  });

  // AI Multi-Item Wardrobe Image Extraction (Firebase ID token protected)
  app.post('/api/wardrobe/extract-image', async (req, res) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req);
      if (!decoded) {
        res.status(401).json({ error: 'Authentication required to extract garments.' });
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
      res.json({ items });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Natural-Language Wardrobe Search (Firebase ID token protected)
  app.post('/api/wardrobe/ai-search', async (req, res) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req);
      if (!decoded) {
        res.status(401).json({ error: 'Authentication required to run AI wardrobe search.' });
        return;
      }

      const { query, wardrobe } = req.body as {
        query?: string;
        wardrobe?: WardrobeItem[];
      };

      if (!query?.trim()) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }

      const items = Array.isArray(wardrobe) ? wardrobe : [];
      const result = await searchWardrobeWithGemini(query.trim(), items);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Daily + Tomorrow Lucky Colour & Owned-Wardrobe Outfit Brief
  app.post('/api/daily-brief', async (req, res) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req);
      const {
        date,
        occasion,
        weather,
        season,
        profile,
        wardrobe,
        scoringWeights,
        tone,
        maxOutfits,
      } = req.body as {
        date?: string;
        occasion?: OccasionType;
        weather?: WeatherCondition;
        season?: SeasonType;
        profile?: UserProfile;
        wardrobe?: WardrobeItem[];
        scoringWeights?: ScoringWeights;
        tone?: SystemSettings['horoscopeTone'];
        maxOutfits?: number;
      };

      const targetDate =
        typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? date
          : new Date().toISOString().slice(0, 10);

      const useAuthedContext = Boolean(decoded && profile);
      const activeProfile = useAuthedContext
        ? profile!
        : createStarterProfile('Guest Stylist', 'preview@astrocolour.app');
      const activeWardrobe = Array.isArray(wardrobe) ? wardrobe : [];
      const activeWeights = scoringWeights || DEFAULT_WEIGHTS;
      const activeTone = tone || DEFAULT_SETTINGS.horoscopeTone;
      const activeMaxOutfits =
        typeof maxOutfits === 'number' && maxOutfits >= 1 && maxOutfits <= 10
          ? maxOutfits
          : 4;

      const brief = await generateDailyAndTomorrowBrief(
        activeProfile,
        activeWardrobe,
        {
          date: targetDate,
          occasion: occasion || activeProfile.defaultOccasion,
          weather: weather || activeProfile.defaultWeather,
          season: season || activeProfile.defaultSeason,
          tone: activeTone,
          maxOutfits: activeMaxOutfits,
        },
        activeWeights
      );

      res.json(brief);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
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

startServer();
