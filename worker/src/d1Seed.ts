import type { ContentPillar, DraftChecklistItem } from '../../shared/types.js';
import { nowIso } from '../../server/src/db/mappers.js';
import {
  queryFirst,
  recomputeAccountOutliersD1,
  recomputeCompetitorOutliersD1,
  runSql,
  stmt,
} from './d1Schema.js';

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function monthDayDate(dayOfMonth: number): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const maxDay = new Date(year, month + 1, 0).getDate();
  const clamped = Math.max(1, Math.min(dayOfMonth, maxDay));
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(clamped).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

let seededOnce = false;

export async function ensureSeeded(db: D1Database): Promise<void> {
  if (seededOnce) return;

  const now = nowIso();
  await runSql(
    db,
    `INSERT OR IGNORE INTO app_settings (id, ai_provider, ai_model, theme, updated_at) VALUES (1, 'heuristic', '', 'dark', ?)`,
    [now]
  );

  const countRow = await queryFirst<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM accounts');
  if (countRow && Number(countRow.cnt) > 0) {
    seededOnce = true;
    return;
  }

  const accountId = 'acc_framecraft_demo';

  const pillars: ContentPillar[] = [
    {
      id: 'pil_lighting',
      name: 'Lighting & Camera Craft',
      description:
        'Practical 1-light setups, framing psychology, and pocket gear breakdowns for solo creators.',
      targetPercent: 30,
      color: '#F59E0B',
      exampleTopics: [
        '1-light moody desk setup',
        'Why 24fps vs 60fps changes trust',
        'iPhone vs Sony blind test',
      ],
    },
    {
      id: 'pil_retention',
      name: 'Editing & Retention Systems',
      description:
        'Pacing curves, sound design micro-transitions, and 0-3s hook engineering that boosts watch time.',
      targetPercent: 30,
      color: '#EC4899',
      exampleTopics: [
        '3-second pattern interrupts',
        'Sound design layering checklist',
        'Cut density formula for Reels',
      ],
    },
    {
      id: 'pil_growth',
      name: 'Creator Growth & Monetization',
      description:
        'Repeatable content flywheels, DM automation funnels, and brand deal pricing frameworks.',
      targetPercent: 25,
      color: '#8B5CF6',
      exampleTopics: [
        'How to turn saves into email subs',
        'Media kit metrics brands pay for',
        'Weekly batching schedule',
      ],
    },
    {
      id: 'pil_bts',
      name: 'Studio BTS & Breakdowns',
      description:
        'Before/after color grades, timeline teardowns of viral Reels, and honest studio experiments.',
      targetPercent: 15,
      color: '#10B981',
      exampleTopics: [
        'Timeline breakdown of a 240K Reel',
        'Desk tour 2026 refresh',
        'Fixing muddy audio in 20 seconds',
      ],
    },
  ];

  const batch: D1PreparedStatement[] = [];

  batch.push(
    stmt(
      db,
      `INSERT OR IGNORE INTO accounts (
        id, handle, display_name, bio, avatar_url,
        followers_count, following_count, media_count,
        data_source, meta_ig_user_id, meta_access_token, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        accountId,
        'framecraft.studio',
        'FrameCraft Studio',
        'Cinematic short-form filmmaking & Reels growth systems. Helping solo creators turn 30-second edits into high-retention brand engines. Free LUT + Hook Vault below.',
        null,
        48200,
        412,
        184,
        'demo',
        null,
        null,
        now,
        now,
        now,
      ]
    )
  );

  batch.push(
    stmt(
      db,
      `INSERT OR IGNORE INTO brand_dna (
        account_id, niche, sub_niche, target_audience, tone_of_voice, value_proposition,
        content_pillars_json, top_hashtags_json, hook_patterns_json, visual_style_notes,
        posting_cadence_target, ai_confidence, analysis_source, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        accountId,
        'Filmmaking & Creator Growth',
        'Solo Short-Form Production & Retention Engineering',
        'Solo creators, freelance videographers, and founder-led brands (5K–100K followers) aiming for studio-grade Reels without a crew.',
        'Crisp, tactical, visual-first, zero-fluff mentor energy with concrete numbers and side-by-side proof.',
        'Teach repeatable lighting, editing, and hook frameworks that double average Reel watch time in under 60 seconds.',
        JSON.stringify(pillars),
        JSON.stringify([
          '#filmmakingtips',
          '#reelsstrategy',
          '#contentcreator',
          '#videoediting',
          '#lightingtutorial',
          '#creatorgrowth',
          '#colorgrading',
          '#shortformvideo',
        ]),
        JSON.stringify([
          'Stop doing [common mistake] — swap this 1 setting instead',
          'I tested [A vs B] across 10 Reels. Here is the retention graph.',
          'Steal my 3-second lighting setup you can film in a bedroom',
          'Why your Reels stall at 2,000 views (and the exact frame that fixes it)',
        ]),
        'Warm tungsten key light + subtle teal/amber shadow contrast, kinetic 3-word captions in Plus Jakarta Sans, tight J-cuts every 2.2s.',
        5,
        92,
        'heuristic',
        now,
      ]
    )
  );

  const demoReels = [
    {
      id: 'reel_demo_01',
      caption:
        'Stop filming Reels against a flat wall. Pull your desk 4 feet forward, drop one warm key light at 45 degrees, and watch your perceived authority jump overnight. #lightingtutorial #filmmakingtips #contentcreator',
      hook: 'Stop filming Reels against a flat wall — move 4 feet forward.',
      pillar: 'Lighting & Camera Craft',
      daysAgo: 3,
      duration: 34,
      views: 148200,
      reach: 121400,
      likes: 11420,
      comments: 418,
      saves: 5890,
      shares: 3410,
      watchMs: 28400,
    },
    {
      id: 'reel_demo_02',
      caption:
        'The 2.2-second rule I used to push average watch time from 9s to 26s. Every visual beat needs either a framing shift, B-roll cut, or sound riser. Save this timeline map. #videoediting #reelsstrategy #shortformvideo',
      hook: 'The 2.2-second pacing rule that tripled my Reel retention.',
      pillar: 'Editing & Retention Systems',
      daysAgo: 6,
      duration: 41,
      views: 118500,
      reach: 96800,
      likes: 8940,
      comments: 312,
      saves: 4920,
      shares: 2680,
      watchMs: 31200,
    },
    {
      id: 'reel_demo_03',
      caption:
        'My $180 single-light studio kit that beats a $3,000 studio when lit right. Breakdown of diffusion, negative fill, and practical lamp placement. #lightingtutorial #filmmakingtips',
      hook: 'A $180 light beat my $3,000 setup — here is the exact diagram.',
      pillar: 'Lighting & Camera Craft',
      daysAgo: 10,
      duration: 38,
      views: 54300,
      reach: 45100,
      likes: 3810,
      comments: 154,
      saves: 2140,
      shares: 840,
      watchMs: 24100,
    },
    {
      id: 'reel_demo_04',
      caption:
        'Why 80% of creators lose half their viewers before second 3: the throat-clear intro. Delete your first sentence in the edit and start mid-action. #reelsstrategy #creatorgrowth',
      hook: 'Delete the first sentence of your next Reel — watch what happens.',
      pillar: 'Editing & Retention Systems',
      daysAgo: 13,
      duration: 29,
      views: 46800,
      reach: 39200,
      likes: 3190,
      comments: 119,
      saves: 1730,
      shares: 920,
      watchMs: 22900,
    },
    {
      id: 'reel_demo_05',
      caption:
        'How I batch 5 studio-grade Reels in one 3-hour Sunday block without burning out. Script Friday, shoot Sunday morning, edit with templates. #creatorgrowth #contentcreator',
      hook: 'How I film an entire week of Reels before noon on Sunday.',
      pillar: 'Creator Growth & Monetization',
      daysAgo: 17,
      duration: 45,
      views: 43900,
      reach: 36400,
      likes: 2840,
      comments: 108,
      saves: 1960,
      shares: 615,
      watchMs: 27600,
    },
    {
      id: 'reel_demo_06',
      caption:
        'Before & after 15-second color grade using 3 nodes only: exposure balance, warm skin protection, subtle halation. No muddy LUTs. #colorgrading #filmmakingtips',
      hook: 'Stop slapping 100% LUTs on flat footage — use these 3 nodes.',
      pillar: 'Studio BTS & Breakdowns',
      daysAgo: 21,
      duration: 32,
      views: 41200,
      reach: 34800,
      likes: 2790,
      comments: 94,
      saves: 1840,
      shares: 530,
      watchMs: 23500,
    },
    {
      id: 'reel_demo_07',
      caption:
        'The 3 numbers brands actually check before approving a $4K Reel integration (hint: follower count is #4). Save Rate and Shares-per-1K-Views win every pitch. #creatorgrowth #reelsstrategy',
      hook: 'Follower count is the 4th thing brands check before paying $4K.',
      pillar: 'Creator Growth & Monetization',
      daysAgo: 25,
      duration: 39,
      views: 38600,
      reach: 31900,
      likes: 2420,
      comments: 132,
      saves: 1620,
      shares: 780,
      watchMs: 24800,
    },
    {
      id: 'reel_demo_08',
      caption:
        'Audio makes viewers forgive soft focus, never the reverse. Here is my 3-filter vocal chain for crisp smartphone voiceovers. #videoediting #filmmakingtips',
      hook: 'Bad audio kills good video in 1.5 seconds — fix it with 3 filters.',
      pillar: 'Editing & Retention Systems',
      daysAgo: 29,
      duration: 36,
      views: 35400,
      reach: 29800,
      likes: 2180,
      comments: 87,
      saves: 1490,
      shares: 420,
      watchMs: 22100,
    },
    {
      id: 'reel_demo_09',
      caption:
        'Timeline teardown of my 148K lighting Reel: notice the visual reset at 0:07 and the save-trigger checklist at 0:24. #shortformvideo #videoediting',
      hook: 'Inside the exact timeline of my highest-saving Reel this month.',
      pillar: 'Studio BTS & Breakdowns',
      daysAgo: 33,
      duration: 44,
      views: 31900,
      reach: 26700,
      likes: 1940,
      comments: 76,
      saves: 1310,
      shares: 390,
      watchMs: 25400,
    },
    {
      id: 'reel_demo_10',
      caption:
        'My pocket B-roll kit for shooting client reels on the move without carrying a pelicase. #filmmakingtips #contentcreator',
      hook: 'Everything inside my 2-pound pocket filmmaking kit.',
      pillar: 'Lighting & Camera Craft',
      daysAgo: 38,
      duration: 31,
      views: 27800,
      reach: 23100,
      likes: 1610,
      comments: 61,
      saves: 980,
      shares: 295,
      watchMs: 19800,
    },
  ];

  for (const r of demoReels) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO reels (
          id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
          posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
          engagement_rate, save_rate, share_rate, outlier_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`,
        [
          r.id,
          accountId,
          null,
          `https://www.instagram.com/reel/${r.id}/`,
          null,
          r.caption,
          r.hook,
          r.pillar,
          daysAgoIso(r.daysAgo),
          r.duration,
          r.views,
          r.reach,
          r.likes,
          r.comments,
          r.saves,
          r.shares,
          r.watchMs,
          now,
        ]
      )
    );
  }

  const competitors = [
    {
      id: 'comp_demo_01',
      handle: 'cinematic.kai',
      displayName: 'Kai Mercer | Solo Cinema',
      bio: 'Bedroom lighting & pocket camera breakdowns for modern storytellers.',
      followers: 112400,
      nicheOverlap: 'Direct — Lighting & Camera Craft (88% audience overlap)',
      notes: 'Dominates visual side-by-side split-screen hooks in first 1.5s.',
      reels: [
        {
          id: 'creel_01',
          hook: 'One $12 hardware store clamp changed my entire studio look.',
          caption: 'Clamping a diffused practical behind frame creates instant depth.',
          format: 'Side-by-Side Demo',
          views: 286000,
          likes: 22400,
          comments: 610,
          shares: 5900,
          daysAgo: 5,
        },
        {
          id: 'creel_02',
          hook: 'Why your 4K footage still looks like a webcam.',
          caption: 'Color temperature mismatch between desk monitors and ceiling LEDs.',
          format: 'Myth Buster',
          views: 94000,
          likes: 6400,
          comments: 215,
          shares: 1320,
          daysAgo: 12,
        },
        {
          id: 'creel_03',
          hook: '3 camera angles every talking-head creator should alternate.',
          caption: 'Wide establishing, 35mm A-cam, overhead B-roll cutaways.',
          format: 'Tutorial',
          views: 88000,
          likes: 5900,
          comments: 174,
          shares: 1140,
          daysAgo: 19,
        },
      ],
    },
    {
      id: 'comp_demo_02',
      handle: 'editflow.daily',
      displayName: 'EditFlow Lab',
      bio: 'DaVinci & Premiere retention workflows. Making edits feel effortless.',
      followers: 76500,
      nicheOverlap: 'Direct — Editing & Pacing Systems (82% overlap)',
      notes: 'Uses crisp on-screen timeline callouts and sound-design toggles.',
      reels: [
        {
          id: 'creel_04',
          hook: 'Watch this Reel muted vs with 4 micro sound effects.',
          caption: 'Risers, room tone, subtle click pops, and cloth foley.',
          format: 'A/B Sound Demo',
          views: 215000,
          likes: 17900,
          comments: 482,
          shares: 4820,
          daysAgo: 4,
        },
        {
          id: 'creel_05',
          hook: 'The caption placement zone Instagram secretly hides.',
          caption: 'Keep kinetic text inside the center-upper safe box.',
          format: 'Screen Breakdown',
          views: 74000,
          likes: 5100,
          comments: 142,
          shares: 1650,
          daysAgo: 14,
        },
        {
          id: 'creel_06',
          hook: 'My 10-minute rough-cut shortcut in DaVinci Resolve.',
          caption: 'Auto-remove silences + dynamic zoom presets.',
          format: 'Tutorial',
          views: 68500,
          likes: 4300,
          comments: 129,
          shares: 940,
          daysAgo: 23,
        },
      ],
    },
    {
      id: 'comp_demo_03',
      handle: 'creatorops.lab',
      displayName: 'Nadia Cole • Creator Systems',
      bio: 'Helping creators build predictable reach, sponsors & digital products.',
      followers: 64800,
      nicheOverlap: 'Adjacent — Creator Business & Content Pipelines (74% overlap)',
      notes: 'High share-rate carousel-style talking heads with whiteboard diagrams.',
      reels: [
        {
          id: 'creel_07',
          hook: 'Stop posting randomly — steal this 4-pillar content matrix.',
          caption: 'Discovery, Authority, Proof, and Conversion Reels every week.',
          format: 'Whiteboard Framework',
          views: 178000,
          likes: 13800,
          comments: 412,
          shares: 4410,
          daysAgo: 7,
        },
        {
          id: 'creel_08',
          hook: 'How I pitched a $5,500 retainer with 38K followers.',
          caption: 'Lead with save-rate benchmarks and repurposing rights.',
          format: 'Case Study',
          views: 61000,
          likes: 4200,
          comments: 196,
          shares: 1210,
          daysAgo: 16,
        },
        {
          id: 'creel_09',
          hook: 'Audit your last 9 Reels in 60 seconds using this outlier rule.',
          caption: 'Divide each Reel views by your median to spot repeatable formats.',
          format: 'Tutorial',
          views: 58000,
          likes: 3920,
          comments: 118,
          shares: 1090,
          daysAgo: 26,
        },
      ],
    },
  ];

  for (const c of competitors) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO competitors (
          id, account_id, handle, display_name, bio, avatar_url, followers_count,
          avg_views, engagement_rate, niche_overlap, notes, data_source, last_synced_at, created_at
        ) VALUES (?, ?, ?, ?, ?, NULL, ?, 0, 0, ?, ?, 'demo', ?, ?)`,
        [c.id, accountId, c.handle, c.displayName, c.bio, c.followers, c.nicheOverlap, c.notes, now, now]
      )
    );
    for (const r of c.reels) {
      batch.push(
        stmt(
          db,
          `INSERT OR IGNORE INTO competitor_reels (
            id, competitor_id, permalink, thumbnail_url, caption, hook_text, format_tag,
            views, likes, comments, shares, outlier_score, posted_at, created_at
          ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          [
            r.id,
            c.id,
            `https://www.instagram.com/reel/${r.id}/`,
            r.caption,
            r.hook,
            r.format,
            r.views,
            r.likes,
            r.comments,
            r.shares,
            daysAgoIso(r.daysAgo),
            now,
          ]
        )
      );
    }
  }

  const swipes = [
    {
      id: 'swipe_demo_01',
      url: 'https://www.instagram.com/reel/C9xDemoLightingSplit/',
      platform: 'instagram',
      author: '@cinematic.kai',
      title: 'Split-Screen Before/After Lamp Swap in 1.2s',
      caption:
        'Starts with harsh overhead ceiling light, snaps fingers at 0:01.2 into moody tungsten key + negative fill. Immediate visual proof before saying a word.',
      hook: 'Visual snap-cut from ugly ceiling light to cinema look in 1.2s',
      format: 'Side-by-Side Demo',
      pillar: 'Lighting & Camera Craft',
      metrics: { views: 286000, likes: 22400, shares: 5900 },
      notes: 'Remix with a bedroom desk setup and show the exact black foam board placement.',
      tags: ['lighting', 'visual-hook', 'before-after'],
    },
    {
      id: 'swipe_demo_02',
      url: 'https://www.youtube.com/watch?v=dQwDemoPacingCurve',
      platform: 'youtube',
      author: 'StudioBinder Breakdown',
      title: 'Why Movie Trailers Reset Tension Every 4 Beats',
      caption:
        'Breakdowns of audio silence drops right before the thesis reveal. Dropping music for 0.4s forces listeners to lean in.',
      hook: 'Silence for 0.4 seconds right before your main payoff line',
      format: 'Audio Pacing Technique',
      pillar: 'Editing & Retention Systems',
      metrics: { views: 412000, likes: 19800 },
      notes: 'Test a 0.4s audio cutout at second 8 in next Editing Reel.',
      tags: ['sound-design', 'retention', 'youtube-study'],
    },
    {
      id: 'swipe_demo_03',
      url: 'https://x.com/creatorops_thread/status/1890001122',
      platform: 'x',
      author: '@creatorops_thread',
      title: 'The 3-Layer Content Hook Formula (Visual + Text + Spoken)',
      caption:
        'Top 1% Reels never rely on spoken words alone. Pair a contrasting visual action, a 5-word curiosity headline on screen, and a direct opening line.',
      hook: 'Align 3 hook layers in second 0: visual, text, and voice.',
      format: 'Framework Breakdown',
      pillar: 'Creator Growth & Monetization',
      metrics: { views: 94000, likes: 3200, shares: 880 },
      notes: 'Great whiteboard or kinetic text Reel idea.',
      tags: ['hooks', 'framework', 'x-thread'],
    },
    {
      id: 'swipe_demo_04',
      url: 'https://www.reddit.com/r/videography/comments/demo_audio_chain/',
      platform: 'reddit',
      author: 'u/postprod_wizard',
      title: 'Top Question: Why Does My Lav Mic Sound Boxy in Small Rooms?',
      caption:
        'Thread with 190 upvotes asking how to eliminate echo in untreated bedrooms without buying acoustic foam panels. Hanging a heavy blanket behind the camera solves 70% of slap echo.',
      hook: 'Your bedroom sounds echoey because of the wall behind your camera.',
      format: 'Problem-Solution Demo',
      pillar: 'Studio BTS & Breakdowns',
      metrics: { likes: 190, comments: 84 },
      notes: 'High-intent pain point from real creators — shoot a live acoustic A/B test.',
      tags: ['audio', 'reddit-pain-point', 'bts'],
    },
  ];

  for (const s of swipes) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO swipe_items (
          id, account_id, source_url, platform, author_handle, title, caption_or_transcript,
          hook_extracted, format_tag, pillar_tag, thumbnail_url, metrics_json, notes, tags_json,
          fetched_via, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'demo', ?)`,
        [
          s.id,
          accountId,
          s.url,
          s.platform,
          s.author,
          s.title,
          s.caption,
          s.hook,
          s.format,
          s.pillar,
          JSON.stringify(s.metrics),
          s.notes,
          JSON.stringify(s.tags),
          now,
        ]
      )
    );
  }

  const ideas = [
    {
      id: 'idea_demo_01',
      title: 'The $5 Black Foam Board Trick for Instant Contrast',
      hook: 'You do not need a brighter light — you need a $5 black board.',
      angle:
        'Demonstrate negative fill live on camera by sliding a black foam board into frame at 0:02.',
      pillar: 'Lighting & Camera Craft',
      format: 'Side-by-Side Demo',
      priority: 'high',
      effort: 'low',
      score: 94,
      status: 'scripted',
      swipeId: 'swipe_demo_01',
    },
    {
      id: 'idea_demo_02',
      title: 'The 0.4-Second Silence Drop That Hooks Viewers Mid-Reel',
      hook: 'Mute your music for 0.4 seconds right here — hear the difference.',
      angle:
        'Show the same 8-second clip with flat background music vs a strategic silence drop before the tip.',
      pillar: 'Editing & Retention Systems',
      format: 'A/B Sound Demo',
      priority: 'high',
      effort: 'low',
      score: 91,
      status: 'scripted',
      swipeId: 'swipe_demo_02',
    },
    {
      id: 'idea_demo_03',
      title: '3-Layer Hook Checklist Before You Hit Export',
      hook: 'If your Reel fails in 2 seconds, one of these 3 layers is missing.',
      angle:
        'Overlay visual action + 5-word headline + punchy first line on a real outlier example.',
      pillar: 'Creator Growth & Monetization',
      format: 'Framework Breakdown',
      priority: 'high',
      effort: 'medium',
      score: 89,
      status: 'scripted',
      swipeId: 'swipe_demo_03',
    },
    {
      id: 'idea_demo_04',
      title: 'Fix Echoey Bedroom Audio Without Acoustic Panels',
      hook: 'Stop buying cheap foam squares — put a blanket behind your lens.',
      angle:
        'Live clap test + voiceover comparison in an untreated bedroom vs duvet on a C-stand.',
      pillar: 'Studio BTS & Breakdowns',
      format: 'Problem-Solution Demo',
      priority: 'high',
      effort: 'low',
      score: 88,
      status: 'shortlisted',
      swipeId: 'swipe_demo_04',
    },
    {
      id: 'idea_demo_05',
      title: 'Why Your Phone Exposure Pumps Mid-Sentence (1-Tap Lock)',
      hook: 'One hidden iPhone camera lock makes handheld Reels look cinematic.',
      angle: 'Screen-record AE/AF lock + slight -0.3 EV drop to preserve highlights.',
      pillar: 'Lighting & Camera Craft',
      format: 'Quick Tip',
      priority: 'medium',
      effort: 'low',
      score: 83,
      status: 'shortlisted',
      swipeId: null,
    },
    {
      id: 'idea_demo_06',
      title: 'How to Read Your Own Outlier Score in 30 Seconds',
      hook: 'Stop guessing what to film next — your top 2 Reels already told you.',
      angle:
        'Walk through dividing views by median views to find 2.5x formats worth repeating.',
      pillar: 'Creator Growth & Monetization',
      format: 'Screen Breakdown',
      priority: 'medium',
      effort: 'medium',
      score: 85,
      status: 'backlog',
      swipeId: null,
    },
  ];

  for (const idea of ideas) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?)`,
        [
          idea.id,
          accountId,
          idea.title,
          idea.hook,
          idea.angle,
          idea.pillar,
          idea.format,
          idea.priority,
          idea.effort,
          idea.score,
          idea.status,
          idea.swipeId,
          now,
          now,
        ]
      )
    );
  }

  const scripts = [
    {
      id: 'script_demo_01',
      ideaId: 'idea_demo_01',
      title: 'The $5 Black Foam Board Trick for Instant Contrast',
      pillar: 'Lighting & Camera Craft',
      hook: 'You do not need a brighter studio light — you need a $5 black foam board.',
      body: '[0:03-0:10] Most solo creators keep adding lights until their face looks flat and washed out.\n[0:10-0:18] Watch what happens when I slide this $5 matte black board just out of frame on my shadow side — instant sculptural contrast.\n[0:18-0:26] Cinematographers call this "negative fill". It absorbs stray white-wall bounce so your key light actually shapes your face.\n[0:26-0:31] Put it 18 inches from your cheek opposite your window or key light.',
      broll:
        '- 0:00 Start with flat lighting, snap black board into frame at 0:02\n- 0:11 Split-screen freeze frame BEFORE vs AFTER\n- 0:19 Overhead diagram arrow showing bounced light absorbed\n- 0:26 Close-up tape measure showing 18-inch placement',
      onScreen:
        '0:00 "STOP BUYING LIGHTS ($5 FIX)"\n0:11 "BEFORE / AFTER NEGATIVE FILL"\n0:20 "ABSORBS WALL BOUNCE"\n0:27 "18 INCHES OPPOSITE KEY"',
      cta: 'Save this for your next shoot and comment "LIGHT" if you want my full 1-light desk diagram.',
      caption:
        'Negative fill is the fastest $5 upgrade in solo filmmaking. Subtracting bounce light adds more cinematic depth than buying a second fixture. Save this diagram for your next batch day.',
      hashtags: [
        '#lightingtutorial',
        '#filmmakingtips',
        '#negativefill',
        '#contentcreator',
        '#reelsstrategy',
      ],
      audio: 'Low-pass warm analog synth beat (-18dB) + crisp cloth whoosh on board slide',
      duration: 34,
      status: 'promoted',
    },
    {
      id: 'script_demo_02',
      ideaId: 'idea_demo_02',
      title: 'The 0.4-Second Silence Drop That Hooks Viewers Mid-Reel',
      pillar: 'Editing & Retention Systems',
      hook: 'Mute your background track for 0.4 seconds right before your best tip — hear why.',
      body: '[0:03-0:09] When music plays at one constant volume for 30 seconds, viewers tune your voice out like elevator noise.\n[0:09-0:16] Watch this exact clip with constant music... [play 3s flat]. Now watch the same line with a 0.4-second mute right before the punchline.\n[0:16-0:25] That tiny vacuum triggers an automatic attention reset in the brain right where most Reels lose 30% of viewers.\n[0:25-0:31] Drop the track 12 frames before your core takeaway, then bring it back on a subtle bass hit.',
      broll:
        '- 0:00 Close-up on timeline audio waveform slicing a clean gap\n- 0:10 Side-by-side timeline playback (Flat vs Silence Drop)\n- 0:22 Highlight retention curve dip turning flat\n- 0:27 Zoom in on 12-frame keyframe fade',
      onScreen:
        '0:00 "THE 0.4s RETENTION HACK"\n0:10 "FLAT MUSIC vs SILENCE DROP"\n0:18 "RESETS VIEWER ATTENTION"\n0:26 "CUT 12 FRAMES BEFORE PAYOFF"',
      cta: 'Save this edit trick for your next timeline and follow for daily retention breakdowns.',
      caption:
        'Audio contrast is half of high watch time. Cutting your music bed for just 12 frames before your main insight forces viewers to lock back in. Try it on your next Reel.',
      hashtags: [
        '#videoediting',
        '#sounddesign',
        '#reelsstrategy',
        '#retention',
        '#shortformvideo',
      ],
      audio: 'Clean rhythmic lo-fi pulse with intentional 0.4s dead-stop at 0:13',
      duration: 33,
      status: 'approved',
    },
    {
      id: 'script_demo_03',
      ideaId: 'idea_demo_03',
      title: '3-Layer Hook Checklist Before You Hit Export',
      pillar: 'Creator Growth & Monetization',
      hook: 'If your Reels stall at 2,000 views, one of these 3 hook layers is missing.',
      body: '[0:03-0:10] Layer 1 is Visual Motion: start mid-action — adjusting a lens, holding a prop, or stepping into frame. Never start frozen waiting to speak.\n[0:10-0:18] Layer 2 is Text Contrast: 5 words max in the upper-center safe zone so muted scrollers know the payoff in 0.8 seconds.\n[0:18-0:27] Layer 3 is Spoken Tension: open with a result or mistake, never "Hey guys today I want to talk about..."\n[0:27-0:35] Stack all three in the first 2 seconds and your 3-second hold rate jumps past 75%.',
      broll:
        '- 0:00 Hold up 3 fingers while walking into frame\n- 0:05 Quick montage of 3 opening frames\n- 0:12 Green safe-zone overlay box on phone mockup\n- 0:20 Red X crossing out "Hey guys today..."',
      onScreen:
        '0:00 "3 HOOK LAYERS (2s CHECKLIST)"\n0:04 "1. VISUAL MOTION"\n0:11 "2. 5-WORD SAFE TEXT"\n0:19 "3. ZERO THROAT-CLEAR"',
      cta: 'Bookmark this checklist before you export your next Reel, and share it with a creator friend.',
      caption:
        'Great hooks are engineered across 3 simultaneous channels: what viewers see, what they read while muted, and the very first words they hear. Run this 10-second check before every post.',
      hashtags: [
        '#reelsstrategy',
        '#creatorgrowth',
        '#hookformula',
        '#instagramtips',
        '#contentcreator',
      ],
      audio: 'Upbeat minimalist percussive track + subtle tick SFX for 1-2-3 layers',
      duration: 36,
      status: 'draft',
    },
  ];

  for (const sc of scripts) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sc.id,
          accountId,
          sc.ideaId,
          sc.title,
          sc.pillar,
          sc.hook,
          sc.body,
          sc.broll,
          sc.onScreen,
          sc.cta,
          sc.caption,
          JSON.stringify(sc.hashtags),
          sc.audio,
          sc.duration,
          sc.status,
          now,
          now,
        ]
      )
    );
  }

  const baseChecklist = (doneCount: number): DraftChecklistItem[] => {
    const items = [
      'Hook tightened (< 2.5s spoken)',
      'A-roll filmed in 4K 24fps',
      'B-roll + kinetic captions cut',
      'Safe-zone & audio -14 LUFS checked',
      'Cover frame + caption ready',
    ];
    return items.map((label, idx) => ({
      id: `chk_${idx + 1}`,
      label,
      done: idx < doneCount,
    }));
  };

  const todayDay = new Date().getDate();
  const drafts = [
    {
      id: 'draft_demo_01',
      scriptId: null,
      title: 'Fix Echoey Bedroom Audio Without Acoustic Panels',
      pillar: 'Studio BTS & Breakdowns',
      stage: 'idea',
      day: Math.min(28, todayDay + 9),
      time: '11:00',
      hook: 'Stop buying cheap foam squares — put a blanket behind your lens.',
      caption: 'Live bedroom acoustic A/B test using a heavy blanket on a C-stand.',
      audio: 'Original voiceover + subtle room tone bed',
      location: 'Bedroom Desk Studio',
      doneCount: 0,
    },
    {
      id: 'draft_demo_02',
      scriptId: 'script_demo_03',
      title: '3-Layer Hook Checklist Before You Hit Export',
      pillar: 'Creator Growth & Monetization',
      stage: 'scripted',
      day: Math.min(28, todayDay + 6),
      time: '17:30',
      hook: 'If your Reels stall at 2,000 views, one of these 3 hook layers is missing.',
      caption: 'Stack visual motion, 5-word safe text, and spoken tension in second 0.',
      audio: 'Minimalist percussive beat + 3 tick SFX',
      location: 'Main A-Cam Desk',
      doneCount: 1,
    },
    {
      id: 'draft_demo_03',
      scriptId: 'script_demo_02',
      title: 'The 0.4-Second Silence Drop That Hooks Viewers Mid-Reel',
      pillar: 'Editing & Retention Systems',
      stage: 'filming',
      day: Math.min(28, todayDay + 4),
      time: '12:00',
      hook: 'Mute your background track for 0.4 seconds right before your best tip.',
      caption: 'Audio contrast resets attention right where most Reels lose 30% of viewers.',
      audio: 'Lo-fi pulse with 12-frame dead stop',
      location: 'Edit Bay + Screen Capture',
      doneCount: 2,
    },
    {
      id: 'draft_demo_04',
      scriptId: 'script_demo_01',
      title: 'The $5 Black Foam Board Trick for Instant Contrast',
      pillar: 'Lighting & Camera Craft',
      stage: 'editing',
      day: Math.min(28, todayDay + 2),
      time: '18:00',
      hook: 'You do not need a brighter studio light — you need a $5 black foam board.',
      caption: 'Negative fill is the fastest $5 upgrade in solo filmmaking.',
      audio: 'Warm analog synth (-18dB) + whoosh SFX',
      location: 'Main Studio Wall',
      doneCount: 3,
    },
    {
      id: 'draft_demo_05',
      scriptId: null,
      title: '1-Tap iPhone Exposure Lock for Handheld Cinema',
      pillar: 'Lighting & Camera Craft',
      stage: 'ready',
      day: Math.min(28, todayDay + 1),
      time: '11:30',
      hook: 'One hidden iPhone camera lock makes handheld Reels look cinematic.',
      caption: 'Lock AE/AF and pull exposure down -0.3 EV so your skin tones stay rich.',
      audio: 'Trending chill instrumental (108 BPM)',
      location: 'Window Daylight Corner',
      doneCount: 5,
    },
    {
      id: 'draft_demo_06',
      scriptId: null,
      title: 'Stop Filming Against a Flat Wall (4-Foot Depth Rule)',
      pillar: 'Lighting & Camera Craft',
      stage: 'posted',
      day: Math.max(1, todayDay - 3),
      time: '17:00',
      hook: 'Stop filming Reels against a flat wall — move 4 feet forward.',
      caption:
        'Pull your desk forward, add one 45-degree warm key light, and watch retention jump.',
      audio: 'Warm ambient pulse',
      location: 'Main Studio Desk',
      doneCount: 5,
    },
  ];

  drafts.forEach((d, idx) => {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO drafts (
          id, account_id, script_id, title, pillar_name, stage, scheduled_date, scheduled_time,
          hook_preview, caption, audio_track, filming_location, checklist_json, notes, position,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
        [
          d.id,
          accountId,
          d.scriptId,
          d.title,
          d.pillar,
          d.stage,
          monthDayDate(d.day),
          d.time,
          d.hook,
          d.caption,
          d.audio,
          d.location,
          JSON.stringify(baseChecklist(d.doneCount)),
          idx,
          now,
          now,
        ]
      )
    );
  });

  const hooks = [
    {
      id: 'hook_demo_01',
      category: 'hook',
      text: 'Stop doing [common habit] — swap this one $5 setting instead.',
      formula: 'Contrarian Stop + Low-Cost Swap',
      pillar: 'Lighting & Camera Craft',
      tag: 'viral',
      usage: 5,
      fav: 1,
      notes: 'Drove 3.5x outlier on flat-wall lighting Reel.',
    },
    {
      id: 'hook_demo_02',
      category: 'hook',
      text: 'I tested [A] vs [B] across 10 Reels — here is the retention graph.',
      formula: 'Experiment Proof + Data Payoff',
      pillar: 'Editing & Retention Systems',
      tag: 'viral',
      usage: 4,
      fav: 1,
      notes: 'Show actual chart or split screen within 1.5s.',
    },
    {
      id: 'hook_demo_03',
      category: 'hook',
      text: 'Delete the first sentence of your next Reel — watch what happens.',
      formula: 'Counter-Intuitive Command + Curiosity Loop',
      pillar: 'Editing & Retention Systems',
      tag: 'high-save',
      usage: 3,
      fav: 1,
      notes: 'Works great for pacing and scripting tips.',
    },
    {
      id: 'hook_demo_04',
      category: 'hook',
      text: '[Metric everyone obsesses over] is the 4th thing brands actually check.',
      formula: 'Authority Reframe + Insider List',
      pillar: 'Creator Growth & Monetization',
      tag: 'high-share',
      usage: 2,
      fav: 0,
      notes: 'High share-to-DM rate among creator peers.',
    },
    {
      id: 'hook_demo_05',
      category: 'cta',
      text: 'Save this diagram for your next shoot day — comment "[KEYWORD]" for the gear list.',
      formula: 'Save Anchor + DM Keyword Trigger',
      pillar: 'Lighting & Camera Craft',
      tag: 'high-save',
      usage: 7,
      fav: 1,
      notes: 'Consistently lifts save rate above 4%.',
    },
    {
      id: 'hook_demo_06',
      category: 'cta',
      text: 'Send this to the friend who still films under harsh ceiling LEDs.',
      formula: 'Relatable Tag/Share Trigger',
      pillar: 'Studio BTS & Breakdowns',
      tag: 'high-share',
      usage: 4,
      fav: 0,
      notes: 'Boosts sends-per-reach without sounding needy.',
    },
    {
      id: 'hook_demo_07',
      category: 'audio',
      text: 'Warm Analog Synth (-18dB) + 0.4s Silence Drop before main reveal',
      formula: 'Dynamic Audio Ducking + Pause',
      pillar: 'Editing & Retention Systems',
      tag: 'tested',
      usage: 6,
      fav: 1,
      notes: 'Signature FrameCraft sound profile.',
    },
    {
      id: 'hook_demo_08',
      category: 'format',
      text: '1.2s Snap-Cut Before/After Split Screen -> 3-Beat Breakdown -> Diagram Recap',
      formula: 'Visual Proof First Structure',
      pillar: 'Lighting & Camera Craft',
      tag: 'viral',
      usage: 4,
      fav: 1,
      notes: 'Highest 3-second hold format across all 4 pillars.',
    },
  ];

  for (const h of hooks) {
    batch.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO hooks_library (
          id, account_id, category, text, template_formula, pillar_name,
          performance_tag, usage_count, is_favorite, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [h.id, accountId, h.category, h.text, h.formula, h.pillar, h.tag, h.usage, h.fav, h.notes, now]
      )
    );
  }

  await db.batch(batch);
  await recomputeAccountOutliersD1(db, accountId);
  await Promise.all(competitors.map((c) => recomputeCompetitorOutliersD1(db, c.id)));
  seededOnce = true;
}
