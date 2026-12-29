import type { DatabaseSync } from 'node:sqlite';
import type {
  BrandDNA,
  Competitor,
  ContentPillar,
  GenerateIdeasRequest,
  GenerateScriptRequest,
  ReelIdea,
  ReelMetric,
  ScriptDoc,
  SwipeItem,
} from '../../../shared/types.js';
import { getRawSettings, newId, nowIso, type RawAppSettings } from '../db/mappers.js';

interface NicheBlueprint {
  id: string;
  niche: string;
  subNiche: string;
  keywords: string[];
  audience: string;
  tone: string;
  valueProp: string;
  visualStyle: string;
  hashtags: string[];
  pillars: Array<{
    name: string;
    description: string;
    targetPercent: number;
    color: string;
    exampleTopics: string[];
  }>;
  hooks: string[];
}

const NICHE_BLUEPRINTS: NicheBlueprint[] = [
  {
    id: 'filmmaking',
    niche: 'Filmmaking & Creator Growth',
    subNiche: 'Short-Form Video Production & Editing Systems',
    keywords: [
      'film', 'camera', 'lighting', 'edit', 'editing', 'color', 'lut', 'cinematic', 'reel',
      'b-roll', 'broll', 'audio', 'mic', 'davinci', 'premiere', 'capcut', 'lens', 'video', 'shoot',
    ],
    audience: 'Solo creators, videographers, and personal brands aiming for studio-level Reels.',
    tone: 'Tactical, visual-first, punchy mentor with before/after proof.',
    valueProp: 'Turn everyday solo setups into high-retention cinematic Reels in under 60 seconds.',
    visualStyle: 'Moody contrast lighting, fast 2-second visual beats, bold upper-center kinetic captions.',
    hashtags: ['#filmmakingtips', '#videoediting', '#reelsstrategy', '#contentcreator', '#lightingtutorial', '#shortformvideo'],
    pillars: [
      { name: 'Lighting & Camera Craft', description: 'Practical 1-light setups, framing, and pocket gear tests.', targetPercent: 30, color: '#F59E0B', exampleTopics: ['1-light bedroom setup', 'Phone exposure lock hack', 'Negative fill demo'] },
      { name: 'Editing & Retention Systems', description: 'Pacing rules, J-cuts, sound design, and hook engineering.', targetPercent: 30, color: '#EC4899', exampleTopics: ['2-second cut density', '0.4s silence drop', '3-layer hook checklist'] },
      { name: 'Creator Growth & Strategy', description: 'Outlier tracking, batching workflows, and monetization.', targetPercent: 25, color: '#8B5CF6', exampleTopics: ['Sunday batching system', 'Save-rate optimization', 'Brand pitch metrics'] },
      { name: 'Studio BTS & Breakdowns', description: 'Timeline teardowns and honest gear experiments.', targetPercent: 15, color: '#10B981', exampleTopics: ['Viral Reel timeline teardown', 'Audio chain A/B test', 'Desk tour refresh'] },
    ],
    hooks: [
      'Stop filming against a flat wall — change this 1 thing instead.',
      'I tested [A] vs [B] across 10 Reels — here is the watch-time graph.',
      'Delete the first sentence of your next Reel and watch retention jump.',
      'Steal my 3-step studio setup you can film in a small room.',
    ],
  },
  {
    id: 'fitness',
    niche: 'Fitness & Performance Coaching',
    subNiche: 'Evidence-Based Strength, Mobility & Nutrition',
    keywords: [
      'fitness', 'workout', 'gym', 'protein', 'muscle', 'fat loss', 'hypertrophy', 'mobility',
      'running', 'marathon', 'coach', 'nutrition', 'macros', 'strength', 'cardio', 'training', 'health',
    ],
    audience: 'Busy professionals and lifters looking for sustainable, science-backed training & nutrition habits.',
    tone: 'Direct, encouraging, myth-busting coach backed by simple form cues.',
    valueProp: 'Deliver clear, no-BS form fixes and meal frameworks people can apply on their very next workout.',
    visualStyle: 'Bright gym lighting, slow-motion form callouts with green/red arrows, clean macro overlays.',
    hashtags: ['#fitnesstips', '#strengthtraining', '#workoutform', '#fatlosstips', '#highprotein', '#gymreels'],
    pillars: [
      { name: 'Form Fixes & Exercise Science', description: 'Instant biomechanics tweaks that double muscle stimulus.', targetPercent: 35, color: '#F59E0B', exampleTopics: ['Lat pulldown grip tweak', 'Squat depth mobility drill', 'Stop swinging curls'] },
      { name: 'Nutrition & High-Protein Meals', description: 'Fast 10-minute high-protein swaps and macro breakdowns.', targetPercent: 25, color: '#10B981', exampleTopics: ['45g protein 5-min lunch', 'Grocery haul under $60', 'Hidden calorie traps'] },
      { name: 'Myth Busting & Mindset', description: 'Challenging viral fitness misinformation with clear proof.', targetPercent: 20, color: '#EC4899', exampleTopics: ['Why soreness ≠ growth', 'Cardio timing myth', 'Consistency over perfection'] },
      { name: 'Client Wins & Programs', description: 'Weekly splits, progression logs, and real transformation habits.', targetPercent: 20, color: '#8B5CF6', exampleTopics: ['3-day busy dad split', 'How to break a plateau', '90-day habit audit'] },
    ],
    hooks: [
      'Stop doing [exercise] like this — shift your elbow 2 inches.',
      'Why you are still tired after 8 hours of sleep (and the 2-minute fix).',
      '45g of protein in 4 minutes with zero meal-prep burnout.',
      'If you only have 35 minutes at the gym, do these 4 sets.',
    ],
  },
  {
    id: 'tech_ai',
    niche: 'Tech, AI & Builder Workflows',
    subNiche: 'Practical AI Tools, Automation & Indie SaaS',
    keywords: [
      'ai', 'saas', 'coding', 'developer', 'software', 'startup', 'founder', 'automation', 'prompt',
      'app', 'tech', 'workflow', 'product', 'chatgpt', 'claude', 'gemini', 'agent', 'nocode', 'build',
    ],
    audience: 'Builders, founders, and knowledge workers who want practical AI workflows that save hours weekly.',
    tone: 'Sharp, builder-to-builder, demo-first, zero hype.',
    valueProp: 'Show live 30-second tool demos and repeatable automations that turn AI buzz into real output.',
    visualStyle: 'Crisp dark UI screen captures with zoomed callouts, picture-in-picture talking head, monospace labels.',
    hashtags: ['#aitools', '#techreels', '#productivity', '#buildinpublic', '#automation', '#indiehacker'],
    pillars: [
      { name: 'Live Tool & Workflow Demos', description: 'Screen-first walkthroughs solving one real bottleneck fast.', targetPercent: 35, color: '#8B5CF6', exampleTopics: ['3-step inbox automation', 'Local AI setup in 60s', 'One prompt that replaces 3 tabs'] },
      { name: 'Build-in-Public & Teardowns', description: 'Shipping updates, UX breakdowns, and growth experiments.', targetPercent: 25, color: '#F59E0B', exampleTopics: ['How I shipped v1 in 48h', 'Landing page conversion teardown', 'MRR milestone lessons'] },
      { name: 'Prompt & System Frameworks', description: 'Reusable mental models and structured prompt templates.', targetPercent: 20, color: '#EC4899', exampleTopics: ['Context-first prompting', 'Agent guardrails checklist', 'Weekly AI stack audit'] },
      { name: 'Tech Hot Takes & Trends', description: 'Fast, grounded analysis of launches that actually matter.', targetPercent: 20, color: '#10B981', exampleTopics: ['Tool A vs Tool B blind test', 'Overhyped vs actually useful', 'What changes next quarter'] },
    ],
    hooks: [
      'Stop using AI like a search bar — copy this 3-line system prompt.',
      'This free local workflow saved me 6 hours every week.',
      'I replaced 4 paid subscriptions with one 20-line automation.',
      'Watch me build [result] from scratch in 30 seconds.',
    ],
  },
  {
    id: 'business_finance',
    niche: 'Business, Marketing & Personal Finance',
    subNiche: 'Founder Playbooks, Offers & Wealth Systems',
    keywords: [
      'business', 'marketing', 'sales', 'brand', 'money', 'finance', 'invest', 'income', 'agency',
      'freelance', 'client', 'pricing', 'offer', 'revenue', 'ecommerce', 'shopify', 'growth', 'strategy',
    ],
    audience: 'Solopreneurs, freelancers, and small business owners scaling predictable revenue.',
    tone: 'Authoritative, transparent, numbers-driven strategist.',
    valueProp: 'Break down real offers, pricing math, and marketing funnels into 45-second actionable playbooks.',
    visualStyle: 'Clean whiteboard/iPad sketches, big tabular number callouts, confident walk-and-talk framing.',
    hashtags: ['#businessstrategy', '#marketingtips', '#solopreneur', '#brandbuilding', '#freelancetips', '#growthmarketing'],
    pillars: [
      { name: 'Offer & Pricing Playbooks', description: 'Packaging, positioning, and closing higher-value clients.', targetPercent: 30, color: '#F59E0B', exampleTopics: ['Why hourly pricing traps you', '3-tier proposal structure', 'Handling price objections'] },
      { name: 'Marketing & Funnel Teardowns', description: 'Dissecting winning ads, hooks, and landing pages.', targetPercent: 30, color: '#EC4899', exampleTopics: ['Why this $0 Reel drove 40 leads', 'DM-to-call script', 'Lead magnet checklist'] },
      { name: 'Founder Systems & Ops', description: 'Time leverage, delegation, and weekly KPI reviews.', targetPercent: 20, color: '#8B5CF6', exampleTopics: ['My Monday KPI dashboard', 'First hire SOP checklist', 'Client onboarding flow'] },
      { name: 'Case Studies & Real Numbers', description: 'Transparent profit breakdowns and hard-won lessons.', targetPercent: 20, color: '#10B981', exampleTopics: ['How we scaled from $3K to $15K', 'Mistake that cost $10K', 'Monthly P&L review'] },
    ],
    hooks: [
      'The 1 sentence on your landing page costing you half your leads.',
      'Stop discounting your price — change how you anchor value instead.',
      'Here is the exact 3-step funnel behind $25K in organic sales.',
      '3 red flags I wish I spotted before signing my first retainer.',
    ],
  },
  {
    id: 'food',
    niche: 'Food & Culinary Creator',
    subNiche: 'Fast Everyday Recipes & Flavor Technique',
    keywords: [
      'recipe', 'cook', 'cooking', 'chef', 'food', 'kitchen', 'meal', 'bake', 'baking', 'coffee',
      'espresso', 'pasta', 'dinner', 'lunch', 'breakfast', 'snack', 'flavor', 'crispy', 'sauce',
    ],
    audience: 'Home cooks who crave restaurant-level flavor in 20 minutes with accessible ingredients.',
    tone: 'Sensory, warm, energetic, ASMR-forward kitchen companion.',
    valueProp: 'Deliver foolproof, crave-worthy recipes with visual texture hooks and zero filler steps.',
    visualStyle: 'Tight overhead macro shots, crisp sizzling ASMR audio, exact ingredient timers on screen.',
    hashtags: ['#easyrecipes', '#homecooking', '#foodreels', '#weeknightdinner', '#cookingtips', '#foodie'],
    pillars: [
      { name: '20-Minute Weeknight Dinners', description: 'One-pan, high-flavor meals built for busy evenings.', targetPercent: 35, color: '#F59E0B', exampleTopics: ['15-min crispy chili noodles', 'One-pan lemon herb chicken', '3-ingredient pan sauce'] },
      { name: 'Chef Technique Shortcuts', description: 'Tiny prep upgrades that transform everyday dishes.', targetPercent: 25, color: '#EC4899', exampleTopics: ['Why your garlic burns', 'Restaurant sear secret', 'Knife grip in 15s'] },
      { name: 'Pantry & Budget Hacks', description: 'Smart swaps, meal prep bases, and zero-waste flavor bombs.', targetPercent: 20, color: '#10B981', exampleTopics: ['5 meals from 1 roast chicken', 'Homemade chili oil jar', 'Freezer herb cubes'] },
      { name: 'Taste Tests & Cravings', description: 'Viral dish remakes and honest ingredient comparisons.', targetPercent: 20, color: '#8B5CF6', exampleTopics: ['Homemade vs $18 takeout', 'Testing viral crispy rice', '3-level grilled cheese'] },
    ],
    hooks: [
      'Listen to that crunch — and it only took 12 minutes.',
      'Stop boiling your pasta in plain water without doing this first.',
      'The 15-minute dinner I make twice a week when I have zero energy.',
      'One pantry sauce that makes literally any bowl taste like takeout.',
    ],
  },
  {
    id: 'lifestyle_travel',
    niche: 'Travel, Design & Lifestyle',
    subNiche: 'Curated Guides, Visual Storytelling & Aesthetics',
    keywords: [
      'travel', 'design', 'aesthetic', 'style', 'fashion', 'home', 'interior', 'art', 'photo',
      'photography', 'city', 'cafe', 'hotel', 'lifestyle', 'minimal', 'vlog', 'beauty', 'skincare',
    ],
    audience: 'Style-conscious explorers and creatives seeking curated discoveries and intentional living.',
    tone: 'Elevated, observant, story-led with crisp insider recommendations.',
    valueProp: 'Pair scroll-stopping visual pacing with hyper-saveable local guides and styling formulas.',
    visualStyle: 'Natural golden-hour light, editorial typography, match-cut transitions synced to subtle beats.',
    hashtags: ['#travelreels', '#aestheticreels', '#curatedguide', '#designinspo', '#visualstorytelling', '#lifestylecreator'],
    pillars: [
      { name: 'Saveable Curated Guides', description: 'Hidden spots, itineraries, and vetted recommendations.', targetPercent: 35, color: '#F59E0B', exampleTopics: ['48 hours in Lisbon without tourist traps', '3 quiet cafes to work from', 'Packing checklist'] },
      { name: 'Visual Mini-Stories', description: '25-second cinematic vignettes with a strong emotional arc.', targetPercent: 25, color: '#EC4899', exampleTopics: ['Morning ritual in Kyoto', 'Golden hour match-cut sequence', 'Solo trip reflections'] },
      { name: 'Styling & Design Formulas', description: 'Repeatable color, space, or wardrobe frameworks.', targetPercent: 25, color: '#8B5CF6', exampleTopics: ['3-piece capsule rule', 'Warm lighting corner makeover', 'Texture layering trick'] },
      { name: 'Honest Reviews & Favorites', description: 'Worth-it vs skip-it rundowns that build audience trust.', targetPercent: 15, color: '#10B981', exampleTopics: ['Carry-on gear I actually re-buy', '3 hyped spots to skip', 'Monthly favorites'] },
    ],
    hooks: [
      'Skip the tourist line — walk 3 minutes around this corner instead.',
      'Save this 48-hour guide before booking your next trip.',
      '3 tiny details that instantly make a small room feel calm.',
      'Everything I actually used on a 10-day carry-on-only trip.',
    ],
  },
];

function extractHashtagsFromText(texts: string[]): string[] {
  const counts = new Map<string, number>();
  for (const t of texts) {
    const matches = t.match(/#[a-zA-Z0-9_]{2,35}/g) || [];
    for (const tag of matches) {
      const lower = tag.toLowerCase();
      counts.set(lower, (counts.get(lower) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)
    .slice(0, 10);
}

function extractHookPatternsFromCaptions(captions: string[]): string[] {
  const hooks: string[] = [];
  for (const raw of captions) {
    const clean = raw.trim();
    if (!clean) continue;
    const first = clean.split(/\r?\n|(?<=[.!?])\s+/)[0]?.trim() || '';
    if (first.length >= 16 && first.length <= 125 && !first.startsWith('#')) {
      hooks.push(first);
    }
  }
  return Array.from(new Set(hooks)).slice(0, 4);
}

function scoreBlueprint(corpusLower: string): { blueprint: NicheBlueprint; hits: number } {
  let best = NICHE_BLUEPRINTS[0];
  let bestHits = -1;

  for (const bp of NICHE_BLUEPRINTS) {
    let hits = 0;
    for (const kw of bp.keywords) {
      if (corpusLower.includes(kw)) {
        hits += kw.includes(' ') ? 3 : 2;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = bp;
    }
  }
  return { blueprint: best, hits: Math.max(bestHits, 0) };
}

export interface BrandDnaAnalysisInput {
  accountId: string;
  handle: string;
  displayName: string;
  bio: string;
  sampleCaptions: string[];
  reels?: ReelMetric[];
}

export function analyzeBrandDnaHeuristic(input: BrandDnaAnalysisInput): BrandDNA {
  const captionTexts = [
    ...input.sampleCaptions,
    ...(input.reels || []).map((r) => `${r.hookText} ${r.caption}`),
  ].filter(Boolean);

  const corpus = `${input.handle} ${input.displayName} ${input.bio} ${captionTexts.join(' ')}`;
  const corpusLower = corpus.toLowerCase();
  const { blueprint, hits } = scoreBlueprint(corpusLower);

  const extractedTags = extractHashtagsFromText([input.bio, ...captionTexts]);
  const topHashtags = Array.from(new Set([...extractedTags, ...blueprint.hashtags])).slice(0, 8);

  const extractedHooks = extractHookPatternsFromCaptions(captionTexts);
  const hookPatterns = Array.from(new Set([...extractedHooks, ...blueprint.hooks])).slice(0, 5);

  const contentPillars: ContentPillar[] = blueprint.pillars.map((p, idx) => ({
    id: `pil_${blueprint.id}_${idx + 1}`,
    name: p.name,
    description: p.description,
    targetPercent: p.targetPercent,
    color: p.color,
    exampleTopics: p.exampleTopics,
  }));

  // Refine value proposition if bio is descriptive
  const cleanBio = input.bio.trim();
  const valueProposition =
    cleanBio.length >= 25
      ? `${cleanBio.slice(0, 180)}${cleanBio.length > 180 ? '...' : ''} — structured into repeatable short-form pillars.`
      : blueprint.valueProp;

  const hasStrongSignal = cleanBio.length >= 20 || captionTexts.length >= 2;
  const aiConfidence = Math.min(96, 62 + Math.min(hits * 4, 24) + (hasStrongSignal ? 10 : 0));

  return {
    accountId: input.accountId,
    niche: blueprint.niche,
    subNiche: blueprint.subNiche,
    targetAudience: blueprint.audience,
    toneOfVoice: blueprint.tone,
    valueProposition,
    contentPillars,
    topHashtags,
    hookPatterns,
    visualStyleNotes: blueprint.visualStyle,
    postingCadenceTarget: captionTexts.length >= 6 ? 5 : 4,
    aiConfidence,
    analysisSource: 'heuristic',
    updatedAt: nowIso(),
  };
}

async function callByokLlmJson<T>(
  settings: RawAppSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<{ ok: boolean; provider: 'gemini' | 'openai' | 'anthropic'; data?: T }> {
  const provider = settings.aiProvider;
  if (provider === 'heuristic') {
    return { ok: false, provider: 'gemini' };
  }

  try {
    let rawText = '';

    if (provider === 'gemini') {
      const apiKey = settings.geminiApiKey?.trim();
      if (!apiKey) return { ok: false, provider };
      const model = settings.aiModel.trim() || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.6 },
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) return { ok: false, provider };
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (provider === 'openai') {
      const apiKey = settings.openaiApiKey?.trim();
      if (!apiKey) return { ok: false, provider };
      const model = settings.aiModel.trim() || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          temperature: 0.6,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) return { ok: false, provider };
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content || '';
    } else if (provider === 'anthropic') {
      const apiKey = settings.anthropicApiKey?.trim();
      if (!apiKey) return { ok: false, provider };
      const model = settings.aiModel.trim() || 'claude-3-5-sonnet-latest';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1600,
          system: `${systemPrompt} Return strictly valid JSON with no markdown fences.`,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) return { ok: false, provider };
      const json = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      rawText = json.content?.find((c) => c.type === 'text')?.text || '';
    }

    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    if (!cleaned) return { ok: false, provider };
    const parsed = JSON.parse(cleaned) as T;
    return { ok: true, provider, data: parsed };
  } catch {
    return { ok: false, provider };
  }
}

export async function analyzeBrandDnaWithSettings(
  settings: RawAppSettings,
  input: BrandDnaAnalysisInput
): Promise<BrandDNA> {
  const heuristic = analyzeBrandDnaHeuristic(input);
  if (settings.aiProvider === 'heuristic') {
    return heuristic;
  }

  const llm = await callByokLlmJson<{
    niche?: string;
    subNiche?: string;
    targetAudience?: string;
    toneOfVoice?: string;
    valueProposition?: string;
    contentPillars?: ContentPillar[];
    topHashtags?: string[];
    hookPatterns?: string[];
    visualStyleNotes?: string;
    postingCadenceTarget?: number;
  }>(
    settings,
    'You are an Instagram growth strategist. Analyze the creator profile and return a JSON object with keys: niche, subNiche, targetAudience, toneOfVoice, valueProposition, contentPillars (4 items with id,name,description,targetPercent,color,exampleTopics), topHashtags (string[]), hookPatterns (string[]), visualStyleNotes, postingCadenceTarget (number 3-7).',
    JSON.stringify({
      handle: input.handle,
      displayName: input.displayName,
      bio: input.bio,
      sampleCaptions: input.sampleCaptions.slice(0, 10),
    })
  );

  if (!llm.ok || !llm.data || !llm.data.niche) {
    return heuristic;
  }

  const pillars =
    Array.isArray(llm.data.contentPillars) && llm.data.contentPillars.length >= 2
      ? llm.data.contentPillars.slice(0, 5).map((p, idx) => ({
          id: p.id || `pil_ai_${idx + 1}`,
          name: String(p.name || `Pillar ${idx + 1}`),
          description: String(p.description || ''),
          targetPercent: Number(p.targetPercent || 25),
          color: String(p.color || ['#F59E0B', '#EC4899', '#8B5CF6', '#10B981'][idx % 4]),
          exampleTopics: Array.isArray(p.exampleTopics) ? p.exampleTopics.map(String) : [],
        }))
      : heuristic.contentPillars;

  return {
    accountId: input.accountId,
    niche: String(llm.data.niche || heuristic.niche),
    subNiche: String(llm.data.subNiche || heuristic.subNiche),
    targetAudience: String(llm.data.targetAudience || heuristic.targetAudience),
    toneOfVoice: String(llm.data.toneOfVoice || heuristic.toneOfVoice),
    valueProposition: String(llm.data.valueProposition || heuristic.valueProposition),
    contentPillars: pillars,
    topHashtags:
      Array.isArray(llm.data.topHashtags) && llm.data.topHashtags.length > 0
        ? llm.data.topHashtags.map(String).slice(0, 10)
        : heuristic.topHashtags,
    hookPatterns:
      Array.isArray(llm.data.hookPatterns) && llm.data.hookPatterns.length > 0
        ? llm.data.hookPatterns.map(String).slice(0, 6)
        : heuristic.hookPatterns,
    visualStyleNotes: String(llm.data.visualStyleNotes || heuristic.visualStyleNotes),
    postingCadenceTarget: Math.max(
      1,
      Math.min(14, Number(llm.data.postingCadenceTarget || heuristic.postingCadenceTarget))
    ),
    aiConfidence: 94,
    analysisSource: llm.provider,
    updatedAt: nowIso(),
  };
}

export async function analyzeBrandDna(
  db: DatabaseSync,
  input: BrandDnaAnalysisInput
): Promise<BrandDNA> {
  return analyzeBrandDnaWithSettings(getRawSettings(db), input);
}

export async function generateIdeasWithSettings(
  settings: RawAppSettings,
  accountId: string,
  brandDna: BrandDNA,
  reels: ReelMetric[],
  competitors: Competitor[],
  swipes: SwipeItem[],
  req: GenerateIdeasRequest
): Promise<Array<Omit<ReelIdea, 'id' | 'createdAt' | 'updatedAt'>>> {
  const count = Math.max(1, Math.min(8, req.count ?? 4));
  const topOutliers = reels.filter((r) => r.outlierScore >= 1.8).slice(0, 3);
  const compOutliers = competitors
    .flatMap((c) => c.reels)
    .filter((r) => r.outlierScore >= 1.8)
    .slice(0, 3);

  if (settings.aiProvider !== 'heuristic') {
    const llm = await callByokLlmJson<{
      ideas?: Array<{
        title: string;
        hook: string;
        angle: string;
        pillarName: string;
        format: string;
        priority?: 'low' | 'medium' | 'high';
        effort?: 'low' | 'medium' | 'high';
        potentialScore?: number;
      }>;
    }>(
      settings,
      'You are an Instagram Reels strategist. Return JSON {"ideas": [...]} with concrete, scroll-stopping Reel ideas tailored to the creator Brand DNA.',
      JSON.stringify({
        count,
        niche: brandDna.niche,
        audience: brandDna.targetAudience,
        pillars: brandDna.contentPillars.map((p) => p.name),
        pillarFilter: req.pillarName || null,
        topicFocus: req.topicFocus || null,
        topOutlierHooks: topOutliers.map((r) => r.hookText),
        competitorOutlierHooks: compOutliers.map((r) => r.hookText),
        swipeHooks: swipes.slice(0, 3).map((s) => s.hookExtracted),
      })
    );

    if (llm.ok && Array.isArray(llm.data?.ideas) && llm.data.ideas.length > 0) {
      return llm.data.ideas.slice(0, count).map((item) => ({
        accountId,
        title: String(item.title || 'Untitled Reel Idea'),
        hook: String(item.hook || ''),
        angle: String(item.angle || ''),
        pillarName: String(
          item.pillarName || req.pillarName || brandDna.contentPillars[0]?.name || 'Core Pillar'
        ),
        format: String(item.format || 'Talking Head'),
        priority: item.priority || 'high',
        effort: item.effort || 'low',
        potentialScore: Math.max(55, Math.min(99, Number(item.potentialScore || 86))),
        status: 'backlog',
        sourceSwipeId: null,
        sourceCompetitorReelId: null,
        notes: `Generated with ${llm.provider.toUpperCase()} using Brand DNA.`,
      }));
    }
  }

  // Heuristic Idea Generator
  const pillars =
    req.pillarName && brandDna.contentPillars.some((p) => p.name === req.pillarName)
      ? brandDna.contentPillars.filter((p) => p.name === req.pillarName)
      : brandDna.contentPillars.length > 0
        ? brandDna.contentPillars
        : [
            {
              id: 'default',
              name: brandDna.niche || 'Core Pillar',
              description: 'Primary audience problem solving',
              targetPercent: 100,
              color: '#F59E0B',
              exampleTopics: ['Quick win breakdown'],
            },
          ];

  const topicSuffix = req.topicFocus?.trim() ? ` (${req.topicFocus.trim()})` : '';
  const templates = [
    {
      makeTitle: (p: ContentPillar) => `3-Second Myth Buster: ${p.name}${topicSuffix}`,
      makeHook: (p: ContentPillar) =>
        `Stop making this #1 ${p.name.toLowerCase()} mistake — swap this 1 step instead.`,
      makeAngle: (p: ContentPillar) =>
        `Open with a clear before/after contrast tailored to ${brandDna.targetAudience.slice(0, 70)} then give 1 actionable fix for ${p.name}.`,
      format: 'Side-by-Side Demo',
      priority: 'high' as const,
      effort: 'low' as const,
      score: 92,
    },
    {
      makeTitle: (p: ContentPillar) => `Outlier Sequel: Deep Dive on ${p.exampleTopics[0] || p.name}${topicSuffix}`,
      makeHook: (p: ContentPillar) =>
        topOutliers[0]
          ? `Part 2 of what worked: why "${p.exampleTopics[0] || p.name}" beats generic advice.`
          : `I tested 2 approaches to ${p.name.toLowerCase()} — here is the clear winner.`,
      makeAngle: () =>
        `Double down on your highest-performing visual proof format with a 3-point saveable checklist at second 22.`,
      format: 'Framework Breakdown',
      priority: 'high' as const,
      effort: 'medium' as const,
      score: 89,
    },
    {
      makeTitle: (p: ContentPillar) => `60-Second Teardown: ${p.exampleTopics[1] || p.name}${topicSuffix}`,
      makeHook: (p: ContentPillar) =>
        `Here is the exact checklist I use every time for ${p.name.toLowerCase()} (save this).`,
      makeAngle: () =>
        `Walk viewers step-by-step with bold 4-word on-screen labels and a save-anchor CTA.`,
      format: 'Tutorial',
      priority: 'medium' as const,
      effort: 'low' as const,
      score: 86,
    },
    {
      makeTitle: (p: ContentPillar) => `Behind the Scenes: Real Results in ${p.name}${topicSuffix}`,
      makeHook: () =>
        compOutliers[0]
          ? `Everyone talks about results — here is the unglamorous 10-minute setup behind mine.`
          : `The 1 habit that changed my ${brandDna.niche.toLowerCase()} results in 14 days.`,
      makeAngle: () =>
        `Build authority and shareability with transparent numbers and relatable founder/creator storytelling.`,
      format: 'BTS Story',
      priority: 'medium' as const,
      effort: 'low' as const,
      score: 84,
    },
  ];

  const results: Array<Omit<ReelIdea, 'id' | 'createdAt' | 'updatedAt'>> = [];
  for (let i = 0; i < count; i++) {
    const pillar = pillars[i % pillars.length];
    const tpl = templates[i % templates.length];
    results.push({
      accountId,
      title: tpl.makeTitle(pillar),
      hook: tpl.makeHook(pillar),
      angle: tpl.makeAngle(pillar),
      pillarName: pillar.name,
      format: tpl.format,
      priority: tpl.priority,
      effort: tpl.effort,
      potentialScore: tpl.score - (i > 3 ? 2 : 0),
      status: 'backlog',
      sourceSwipeId: null,
      sourceCompetitorReelId: null,
      notes: `Heuristic strategy draft aligned to ${brandDna.niche}.`,
    });
  }
  return results;
}

export async function generateTailoredIdeas(
  db: DatabaseSync,
  accountId: string,
  brandDna: BrandDNA,
  reels: ReelMetric[],
  competitors: Competitor[],
  swipes: SwipeItem[],
  req: GenerateIdeasRequest
): Promise<Array<Omit<ReelIdea, 'id' | 'createdAt' | 'updatedAt'>>> {
  return generateIdeasWithSettings(
    getRawSettings(db),
    accountId,
    brandDna,
    reels,
    competitors,
    swipes,
    req
  );
}

export async function generateScriptWithSettings(
  settings: RawAppSettings,
  accountId: string,
  brandDna: BrandDNA,
  req: GenerateScriptRequest,
  existingScript?: ScriptDoc | null
): Promise<Omit<ScriptDoc, 'id' | 'createdAt' | 'updatedAt'>> {
  const title = req.title?.trim() || existingScript?.title || 'High-Retention Short-Form Reel';
  const pillarName =
    req.pillarName?.trim() ||
    existingScript?.pillarName ||
    brandDna.contentPillars[0]?.name ||
    brandDna.niche;
  const durationSec = Math.max(15, Math.min(90, req.durationSec ?? existingScript?.estimatedDurationSec ?? 35));

  if (req.action === 'tighten_hook' && existingScript) {
    if (settings.aiProvider !== 'heuristic') {
      const llm = await callByokLlmJson<{ hook0to3s?: string; onScreenText?: string }>(
        settings,
        'Rewrite the Instagram Reel 0-3s hook to be punchier, under 15 words, zero fluff, high curiosity. Return JSON {"hook0to3s": "...", "onScreenText": "..."}.',
        JSON.stringify({
          title: existingScript.title,
          currentHook: existingScript.hook0to3s,
          niche: brandDna.niche,
          tone: brandDna.toneOfVoice,
        })
      );
      if (llm.ok && llm.data?.hook0to3s) {
        return {
          ...existingScript,
          hook0to3s: String(llm.data.hook0to3s),
          onScreenText: llm.data.onScreenText
            ? String(llm.data.onScreenText)
            : existingScript.onScreenText,
        };
      }
    }

    const base = existingScript.hook0to3s
      .replace(/^(hey guys|hi everyone|today i want to|in this video)[,!\s]*/i, '')
      .trim();
    const sharpened =
      base.length > 0 && !/^stop\b/i.test(base)
        ? `Stop scrolling — ${base.charAt(0).toLowerCase()}${base.slice(1)}`
        : `Most creators miss this 2-second fix in ${pillarName}: ${title}.`;

    return {
      ...existingScript,
      hook0to3s: sharpened,
      onScreenText: `0:00 "${title.toUpperCase().slice(0, 28)}"\n${existingScript.onScreenText}`,
    };
  }

  if (settings.aiProvider !== 'heuristic') {
    const llm = await callByokLlmJson<{
      title?: string;
      hook0to3s?: string;
      retentionBody?: string;
      visualBrollNotes?: string;
      onScreenText?: string;
      cta?: string;
      captionDraft?: string;
      hashtags?: string[];
      audioIdea?: string;
      estimatedDurationSec?: number;
    }>(
      settings,
      'You are an expert Instagram Reels scriptwriter. Return strictly JSON with keys: title, hook0to3s, retentionBody, visualBrollNotes, onScreenText, cta, captionDraft, hashtags (string[]), audioIdea, estimatedDurationSec.',
      JSON.stringify({
        title,
        seedHook: req.hook || null,
        pillarName,
        durationSec,
        niche: brandDna.niche,
        tone: req.tone || brandDna.toneOfVoice,
        audience: brandDna.targetAudience,
        topHashtags: brandDna.topHashtags,
      })
    );
    if (llm.ok && llm.data?.hook0to3s && llm.data?.retentionBody) {
      return {
        accountId,
        ideaId: req.ideaId || null,
        title: String(llm.data.title || title),
        pillarName,
        hook0to3s: String(llm.data.hook0to3s),
        retentionBody: String(llm.data.retentionBody),
        visualBrollNotes: String(llm.data.visualBrollNotes || ''),
        onScreenText: String(llm.data.onScreenText || ''),
        cta: String(llm.data.cta || ''),
        captionDraft: String(llm.data.captionDraft || ''),
        hashtags: Array.isArray(llm.data.hashtags)
          ? llm.data.hashtags.map(String)
          : brandDna.topHashtags.slice(0, 5),
        audioIdea: String(llm.data.audioIdea || 'Clean rhythmic bed (-18dB) + subtle transition risers'),
        estimatedDurationSec: Number(llm.data.estimatedDurationSec || durationSec),
        status: 'draft',
      };
    }
  }

  // Structured Heuristic 5-Part Script Generator
  const hook0to3s =
    req.hook?.trim() ||
    `Stop overcomplicating ${pillarName.toLowerCase()} — this 1 shift changes "${title}" immediately.`;

  const retentionBody = [
    `[0:03-0:10] Most people in ${brandDna.niche.toLowerCase()} try to fix this by doing more, which kills consistency and results.`,
    `[0:10-0:19] Step 1: Isolate the core bottleneck behind "${title}" and show the side-by-side difference live on screen.`,
    `[0:19-0:27] Step 2: Apply the repeatable ${pillarName} rule — keep only the 20% of actions that drive 80% of the payoff.`,
    `[0:27-${Math.max(31, durationSec - 4)}s] Step 3: Lock it in with a 10-second pre-publish check so you never slip back into old habits.`,
  ].join('\n');

  const visualBrollNotes = [
    '- 0:00 Start mid-motion (prop/action in hand) — zero static pause',
    '- 0:08 Cut to crisp close-up or split-screen BEFORE vs AFTER proof',
    '- 0:18 Overlay quick diagram / checklist callout in upper-center safe zone',
    '- 0:27 Return to tight A-cam framing with eye-level confidence for CTA',
  ].join('\n');

  const shortHeadline = title.toUpperCase().slice(0, 30);
  const onScreenText = [
    `0:00 "${shortHeadline}"`,
    '0:09 "THE REAL BOTTLENECK"',
    '0:19 "3-STEP SYSTEM (SAVE)"',
    '0:28 "COMMENT GUIDE BELOW"',
  ].join('\n');

  const cta = `Save this ${pillarName} breakdown for your next session, and share it with one friend who needs it today.`;
  const captionDraft = `${hook0to3s}\n\nMost creators overlook how much small systems compound in ${brandDna.niche}. Bookmark this 3-step blueprint so you can run it anytime.`;
  const hashtags = (brandDna.topHashtags.length > 0
    ? brandDna.topHashtags
    : ['#reelsstrategy', '#contentcreator', '#instagramtips']
  ).slice(0, 5);

  return {
    accountId,
    ideaId: req.ideaId || null,
    title,
    pillarName,
    hook0to3s,
    retentionBody,
    visualBrollNotes,
    onScreenText,
    cta,
    captionDraft,
    hashtags,
    audioIdea: 'Subtle rhythmic instrumental (-18dB) + 0.4s silence drop right before Step 2',
    estimatedDurationSec: durationSec,
    status: 'draft',
  };
}

export async function generateOrTightenScript(
  db: DatabaseSync,
  accountId: string,
  brandDna: BrandDNA,
  req: GenerateScriptRequest,
  existingScript?: ScriptDoc | null
): Promise<Omit<ScriptDoc, 'id' | 'createdAt' | 'updatedAt'>> {
  return generateScriptWithSettings(
    getRawSettings(db),
    accountId,
    brandDna,
    req,
    existingScript
  );
}

export function buildDefaultChecklist(): Array<{ id: string; label: string; done: boolean }> {
  return [
    { id: newId('chk'), label: 'Hook tightened (< 2.5s spoken)', done: false },
    { id: newId('chk'), label: 'A-roll & visual proof filmed', done: false },
    { id: newId('chk'), label: 'B-roll + kinetic captions edited', done: false },
    { id: newId('chk'), label: 'Safe-zone & audio levels checked', done: false },
    { id: newId('chk'), label: 'Cover frame & CTA caption ready', done: false },
  ];
}
