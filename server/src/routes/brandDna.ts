import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { newId } from '../db/mappers.js';
import { analyzeBrandDna } from '../services/aiAnalyzerService.js';
import {
  getOrCreateBrandDna,
  handleRouteError,
  listAccountReels,
  requireAccount,
  sendError,
  upsertBrandDna,
} from './helpers.js';

const ContentPillarSchema = z.object({
  id: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : newId('pil'))),
  name: z.string().min(1),
  description: z.string().default(''),
  targetPercent: z.number().min(0).max(100),
  color: z.string().min(1).default('#F59E0B'),
  exampleTopics: z.array(z.string()).default([]),
});

const UpdateBrandDnaSchema = z.object({
  niche: z.string().optional(),
  subNiche: z.string().optional(),
  targetAudience: z.string().optional(),
  toneOfVoice: z.string().optional(),
  valueProposition: z.string().optional(),
  contentPillars: z.array(ContentPillarSchema).optional(),
  topHashtags: z.array(z.string()).optional(),
  hookPatterns: z.array(z.string()).optional(),
  visualStyleNotes: z.string().optional(),
  postingCadenceTarget: z.number().int().min(1).max(21).optional(),
});

const AutoAnalyzeSchema = z.object({
  extraBio: z.string().optional(),
  extraCaptions: z.array(z.string()).optional(),
});

export function createBrandDnaRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/brand-dna', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(getOrCreateBrandDna(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put('/accounts/:id/brand-dna', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = UpdateBrandDnaSchema.parse(req.body);
      const current = getOrCreateBrandDna(db, account.id);
      const merged = upsertBrandDna(db, {
        ...current,
        ...body,
        accountId: account.id,
        analysisSource: 'manual',
      });
      res.json(merged);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/brand-dna/auto-analyze', async (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = AutoAnalyzeSchema.parse(req.body ?? {});
      const reels = listAccountReels(db, account.id);
      const analyzed = await analyzeBrandDna(db, {
        accountId: account.id,
        handle: account.handle,
        displayName: account.displayName,
        bio: body.extraBio?.trim() || account.bio,
        sampleCaptions: [
          ...(body.extraCaptions || []),
          ...reels.map((r) => r.caption).filter(Boolean),
        ],
        reels,
      });
      const saved = upsertBrandDna(db, analyzed);
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
