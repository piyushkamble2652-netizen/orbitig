import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  Account,
  AgentReachDoctorStatus,
  AppSettingsPublic,
  BrandDNA,
  Competitor,
  DraftCard,
  ExportWorkspacePayload,
  HookLibraryItem,
  HubSummary,
  IngestAccountResult,
  ReelIdea,
  ReelMetric,
  ScriptDoc,
  SwipeItem,
} from '../../../shared/types.js';
import { createApp, type HubApp } from '../app.js';
import { parseDoctorOutput } from '../services/agentReachService.js';

describe('OrbitIG Instagram Central System API', () => {
  let app: HubApp;
  let server: ReturnType<HubApp['listen']>;
  let baseUrl = '';
  let tmpDir = '';

  async function api<T>(endpoint: string, init?: RequestInit): Promise<{ status: number; data: T }> {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    const data = (await res.json()) as T;
    return { status: res.status, data };
  }

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbitig-test-'));
    const dbPath = path.join(tmpDir, 'test.sqlite');
    app = createApp(dbPath);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    app.closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves health check and seeds @framecraft.studio workspace cleanly', async () => {
    const health = await api<{ ok: boolean; service: string }>('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const accountsRes = await api<Account[]>('/api/accounts');
    assert.equal(accountsRes.status, 200);
    assert.equal(accountsRes.data.length, 1);
    const demo = accountsRes.data[0];
    assert.equal(demo.handle, 'framecraft.studio');
    assert.equal(demo.followersCount, 48200);
    assert.equal(demo.dataSource, 'demo');

    const [reels, competitors, swipes, ideas, scripts, drafts, hooks] = await Promise.all([
      api<ReelMetric[]>(`/api/accounts/${demo.id}/reels`),
      api<Competitor[]>(`/api/accounts/${demo.id}/competitors`),
      api<SwipeItem[]>(`/api/accounts/${demo.id}/swipe`),
      api<ReelIdea[]>(`/api/accounts/${demo.id}/ideas`),
      api<ScriptDoc[]>(`/api/accounts/${demo.id}/scripts`),
      api<DraftCard[]>(`/api/accounts/${demo.id}/drafts`),
      api<HookLibraryItem[]>(`/api/accounts/${demo.id}/hooks`),
    ]);

    assert.equal(reels.data.length, 10);
    const viralOutliers = reels.data.filter((r) => r.outlierScore >= 2.5);
    assert.ok(viralOutliers.length >= 2, 'Expected at least 2 seeded viral outliers >= 2.5x');

    assert.equal(competitors.data.length, 3);
    assert.ok(
      competitors.data.every((c) => c.reels.length >= 2),
      'Each seeded competitor should have >= 2 reels'
    );
    assert.equal(swipes.data.length, 4);
    assert.equal(ideas.data.length, 6);
    assert.equal(scripts.data.length, 3);
    assert.equal(drafts.data.length, 6);
    assert.equal(new Set(drafts.data.map((d) => d.stage)).size, 6);
    assert.equal(hooks.data.length, 8);
  });

  it('returns complete HubSummary with live KPI badges for all 8 branches', async () => {
    const accounts = await api<Account[]>('/api/accounts');
    const demoId = accounts.data[0].id;

    const hub = await api<HubSummary>(`/api/hub/${demoId}`);
    assert.equal(hub.status, 200);
    assert.equal(hub.data.account.handle, 'framecraft.studio');
    assert.equal(hub.data.brandDna.contentPillars.length, 4);

    const expectedBranches = [
      'brand-dna',
      'analytics',
      'competitors',
      'swipe-vault',
      'ideas',
      'scripts',
      'drafts',
      'calendar-hooks',
    ] as const;

    for (const branchId of expectedBranches) {
      assert.ok(hub.data.branches[branchId], `Missing branch KPI badge: ${branchId}`);
      assert.ok(hub.data.branches[branchId].primaryMetric.length > 0);
    }
    assert.equal(hub.data.stats.totalReels, 10);
    assert.ok(hub.data.stats.outlierCount >= 2);
  });

  it('ingests a new account manually and auto-fills heuristic Brand DNA', async () => {
    const ingest = await api<IngestAccountResult>('/api/accounts/ingest', {
      method: 'POST',
      body: JSON.stringify({
        handle: '@coach.mira.fit',
        displayName: 'Mira Strength Lab',
        bio: 'Evidence-based strength training, mobility & 10-minute high-protein recipes for busy lifters. #strengthtraining #highprotein',
        followersCount: 18400,
        mode: 'manual',
        sampleCaptions: [
          'Stop swinging your biceps curls — pin your elbows and control the eccentric. #workoutform #fitnesstips',
          '48g protein lunch bowl in 6 minutes with zero meal prep stress. #highprotein #fatlosstips',
        ],
      }),
    });

    assert.equal(ingest.status, 201);
    assert.equal(ingest.data.account.handle, 'coach.mira.fit');
    assert.equal(ingest.data.sourceUsed, 'manual');
    assert.equal(ingest.data.reelsImported, 2);
    assert.match(ingest.data.brandDna.niche, /Fitness/i);
    assert.equal(ingest.data.brandDna.contentPillars.length, 4);
    assert.ok(ingest.data.brandDna.topHashtags.includes('#highprotein'));
    assert.ok(ingest.data.brandDna.hookPatterns.length >= 2);

    const dnaGet = await api<BrandDNA>(`/api/accounts/${ingest.data.account.id}/brand-dna`);
    assert.equal(dnaGet.status, 200);
    assert.equal(dnaGet.data.niche, ingest.data.brandDna.niche);
  });

  it('runs the full cross-branch flow: Swipe -> Remix Idea -> Promote Script -> Promote Draft -> Calendar + Hook', async () => {
    const accounts = await api<Account[]>('/api/accounts');
    const accountId = accounts.data[0].id;

    // Reject unsafe URL on swipe fetch-url
    const badUrl = await api<{ error: string }>(`/api/accounts/${accountId}/swipe/fetch-url`, {
      method: 'POST',
      body: JSON.stringify({ url: 'javascript:alert(1)' }),
    });
    assert.equal(badUrl.status, 400);

    // 1. Create Swipe item
    const swipe = await api<SwipeItem>(`/api/accounts/${accountId}/swipe`, {
      method: 'POST',
      body: JSON.stringify({
        sourceUrl: 'https://www.instagram.com/reel/TestCrossBranch/',
        platform: 'instagram',
        authorHandle: '@visual.inspo',
        title: '1-Second Prop Reveal Hook',
        captionOrTranscript: 'Hold the finished result in frame at 0:00 before explaining the steps.',
        hookExtracted: 'Show the final result at second 0 before saying a single word.',
        formatTag: 'Visual Proof',
        pillarTag: 'Lighting & Camera Craft',
      }),
    });
    assert.equal(swipe.status, 201);

    // 2. Remix Swipe -> Idea
    const idea = await api<ReelIdea>(`/api/swipe/${swipe.data.id}/remix-idea`, {
      method: 'POST',
    });
    assert.equal(idea.status, 201);
    assert.equal(idea.data.sourceSwipeId, swipe.data.id);
    assert.match(idea.data.title, /1-Second Prop Reveal Hook/);

    // 3. Promote Idea -> Script
    const script = await api<ScriptDoc>(`/api/ideas/${idea.data.id}/promote-script`, {
      method: 'POST',
    });
    assert.equal(script.status, 201);
    assert.equal(script.data.ideaId, idea.data.id);
    assert.ok(script.data.hook0to3s.length > 5);
    assert.ok(script.data.retentionBody.length > 20);
    assert.ok(script.data.visualBrollNotes.length > 10);
    assert.ok(script.data.onScreenText.length > 10);
    assert.ok(script.data.cta.length > 10);

    // 3b. Tighten Hook on Script
    const tightened = await api<ScriptDoc>(`/api/accounts/${accountId}/scripts/generate`, {
      method: 'POST',
      body: JSON.stringify({
        action: 'tighten_hook',
        existingScriptId: script.data.id,
      }),
    });
    assert.equal(tightened.status, 200);
    assert.ok(tightened.data.hook0to3s.length > 5);

    // 4. Promote Script -> Draft & schedule on Calendar
    const draft = await api<DraftCard>(`/api/scripts/${script.data.id}/promote-draft`, {
      method: 'POST',
      body: JSON.stringify({ stage: 'filming', scheduledDate: '2026-12-30', scheduledTime: '18:00' }),
    });
    assert.equal(draft.status, 201);
    assert.equal(draft.data.scriptId, script.data.id);
    assert.equal(draft.data.stage, 'filming');
    assert.equal(draft.data.scheduledDate, '2026-12-30');

    const rescheduled = await api<DraftCard>(`/api/drafts/${draft.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ stage: 'ready', scheduledDate: '2026-12-31' }),
    });
    assert.equal(rescheduled.status, 200);
    assert.equal(rescheduled.data.stage, 'ready');
    assert.equal(rescheduled.data.scheduledDate, '2026-12-31');

    // 5. Save Hook to Hooks Library
    const hook = await api<HookLibraryItem>(`/api/accounts/${accountId}/hooks`, {
      method: 'POST',
      body: JSON.stringify({
        category: 'hook',
        text: 'Show the finished shot in frame 1 before explaining step 1.',
        templateFormula: 'Result-First Visual Hook',
        pillarName: 'Lighting & Camera Craft',
        performanceTag: 'viral',
        isFavorite: true,
      }),
    });
    assert.equal(hook.status, 201);
    assert.equal(hook.data.isFavorite, true);

    // 6. Export workspace JSON includes new items
    const exported = await api<ExportWorkspacePayload>(`/api/accounts/${accountId}/export`);
    assert.equal(exported.status, 200);
    assert.ok(exported.data.drafts.some((d) => d.id === draft.data.id));
    assert.ok(exported.data.hooks.some((h) => h.id === hook.data.id));
  });

  it('masks all API keys and Meta tokens in GET /api/settings and PUT /api/settings', async () => {
    const rawGemini = 'AIzaSyTestSecretKey9876543210';
    const rawOpenai = 'sk-proj-TestSecretOpenAIKey12345';
    const rawAnthropic = 'sk-ant-TestSecretAnthropicKey67890';
    const rawMeta = 'IGAAJTestSecretMetaAccessToken99999';

    const putRes = await api<AppSettingsPublic>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        aiProvider: 'heuristic',
        geminiApiKey: rawGemini,
        openaiApiKey: rawOpenai,
        anthropicApiKey: rawAnthropic,
        metaAccessToken: rawMeta,
        theme: 'light',
      }),
    });
    assert.equal(putRes.status, 200);

    const getRes = await api<AppSettingsPublic>('/api/settings');
    assert.equal(getRes.status, 200);
    const serialized = JSON.stringify(getRes.data);

    assert.equal(getRes.data.hasGeminiApiKey, true);
    assert.equal(getRes.data.hasOpenaiApiKey, true);
    assert.equal(getRes.data.hasAnthropicApiKey, true);
    assert.equal(getRes.data.hasMetaAccessToken, true);
    assert.equal(getRes.data.theme, 'light');

    assert.ok(!serialized.includes(rawGemini), 'Raw Gemini key leaked!');
    assert.ok(!serialized.includes(rawOpenai), 'Raw OpenAI key leaked!');
    assert.ok(!serialized.includes(rawAnthropic), 'Raw Anthropic key leaked!');
    assert.ok(!serialized.includes(rawMeta), 'Raw Meta token leaked!');
    assert.match(getRes.data.geminiApiKeyMasked || '', /••••/);
    assert.match(getRes.data.metaAccessTokenMasked || '', /••••/);
  });

  it('supports direct Meta Instagram Login OAuth start, masks Meta App Secret, and keeps Agent-Reach off central accounts', async () => {
    const rawSecret = 'meta_app_secret_super_private_998877';
    const redirectUri = 'https://orbitig-dev.ngrok-free.app/api/integrations/meta/oauth/callback';

    const startRes = await api<{
      ok: boolean;
      authorizeUrl?: string;
      redirectUri?: string;
    }>('/api/integrations/meta/oauth/start', {
      method: 'POST',
      body: JSON.stringify({
        metaAppId: '987654321012345',
        metaAppSecret: rawSecret,
        metaRedirectUri: redirectUri,
      }),
    });

    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.ok, true);
    assert.ok(startRes.data.authorizeUrl);
    const parsedUrl = new URL(startRes.data.authorizeUrl!);
    assert.equal(parsedUrl.origin, 'https://api.instagram.com');
    assert.equal(parsedUrl.pathname, '/oauth/authorize');
    assert.equal(parsedUrl.searchParams.get('client_id'), '987654321012345');
    assert.equal(parsedUrl.searchParams.get('redirect_uri'), redirectUri);
    assert.equal(
      parsedUrl.searchParams.get('scope'),
      'instagram_business_basic,instagram_business_manage_insights'
    );
    assert.ok((parsedUrl.searchParams.get('state') || '').length >= 16);

    const settingsRes = await api<AppSettingsPublic>('/api/settings');
    assert.equal(settingsRes.status, 200);
    assert.equal(settingsRes.data.metaAppId, '987654321012345');
    assert.equal(settingsRes.data.hasMetaAppSecret, true);
    assert.equal(settingsRes.data.metaRedirectUri, redirectUri);
    assert.ok(!JSON.stringify(settingsRes.data).includes(rawSecret), 'Raw Meta App Secret leaked!');

    // Agent-Reach must NOT be accepted for central account ingestion
    const arCentral = await api<{ error: string }>('/api/accounts/ingest', {
      method: 'POST',
      body: JSON.stringify({ handle: 'my_main_page', mode: 'agent_reach' }),
    });
    assert.equal(arCentral.status, 400);
    assert.match(arCentral.data.error, /Meta Instagram Login/i);
  });

  it('returns structured Agent-Reach doctor diagnostic status and parses v1.6.3 JSON schema cleanly', async () => {
    // Unit-check Agent-Reach v1.6.3 nested JSON envelope parsing
    const sampleV163 = JSON.stringify({
      schema_version: 1,
      ok: true,
      action: 'doctor',
      result: {
        version: '1.6.3',
        channels: [
          {
            channel: 'github',
            level: 'default',
            status: 'ready',
            problems: [],
            hint: 'agent-reach check github',
            regressed: false,
          },
          {
            channel: 'instagram',
            level: 'experimental',
            status: 'needs_login',
            problems: ['Not logged in'],
            hint: 'agent-reach login instagram',
            regressed: false,
          },
          {
            channel: 'reddit',
            level: 'default',
            status: 'not_added',
            problems: [],
            hint: 'agent-reach add reddit',
            regressed: false,
          },
        ],
      },
      error: null,
    });
    const parsed = parseDoctorOutput(sampleV163);
    assert.equal(parsed.version, '1.6.3');
    assert.equal(parsed.channels.length, 3);
    assert.deepEqual(
      parsed.channels.map((c) => [c.channel, c.status]),
      [
        ['github', 'ready'],
        ['instagram', 'needs_config'],
        ['reddit', 'unavailable'],
      ]
    );
    assert.match(parsed.channels[1].detail, /Not logged in/);
    assert.match(parsed.channels[1].detail, /agent-reach login instagram/);

    const doctor = await api<AgentReachDoctorStatus>('/api/integrations/agent-reach/doctor');
    assert.equal(doctor.status, 200);
    assert.equal(typeof doctor.data.installed, 'boolean');
    assert.ok(Array.isArray(doctor.data.channels));
    assert.ok(doctor.data.channels.length > 0);
    assert.ok(doctor.data.guidance.length > 10);
    for (const ch of doctor.data.channels) {
      assert.ok(
        !ch.channel.startsWith('{') && !ch.channel.includes('schema_version'),
        `Malformed doctor channel name: ${ch.channel}`
      );
    }
    if (doctor.data.installed && doctor.data.version) {
      assert.ok(
        doctor.data.channels.some((c) => c.channel.toLowerCase() === 'instagram'),
        'Expected instagram channel in Agent-Reach doctor output'
      );
    }
  });
});
