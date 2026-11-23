import type { AssistantRunState, CoreViewId, DbTable, HomeOrbMode, MemoryItem, RoshniRule, SavedCreation, StudioId } from '../types/roshni';

export interface MobileControlCommand {
  type:
    | 'flashlight_on'
    | 'flashlight_off'
    | 'vibrate'
    | 'battery_status'
    | 'network_status'
    | 'dark_mode_on'
    | 'dark_mode_off'
    | 'edge_light_on'
    | 'edge_light_off'
    | 'call_phone'
    | 'send_sms'
    | 'open_whatsapp'
    | 'open_youtube'
    | 'web_search'
    | 'set_timer'
    | 'open_camera';
  target?: string;
  seconds?: number;
  query?: string;
}

export interface VoiceIntentResult {
  kind: 'studio' | 'core_view' | 'mobile_control' | 'stop_assistant' | 'add_rule' | 'chat';
  studioId?: StudioId;
  coreView?: CoreViewId;
  mobileControl?: MobileControlCommand;
  ruleText?: string;
  taskPrompt: string;
  confidence: 'high' | 'medium' | 'low';
}

const STUDIO_PATTERNS: Array<{ id: StudioId; keywords: RegExp }> = [
  {
    id: 'android-builder',
    keywords: /\b(android|apk|kotlin|jetpack\s*compose|mobile\s*app|play\s*store|android\s*app)\b/i,
  },
  {
    id: 'website-builder',
    keywords: /\b(website|web\s*app|webpage|landing\s*page|portfolio\s*site|html\s*site|site\s*bana)\b/i,
  },
  {
    id: 'maps-explorer',
    keywords: /\b(map|maps|google\s*maps|route|directions|location|nearby|places|rasta|bato|kahan|kathmandu|pokhara|delhi|mumbai)\b/i,
  },
  {
    id: 'game-creator',
    keywords: /\b(game|playable|arcade|shooter|platformer|puzzle\s*game|snake|khel|khela|car\s*race)\b/i,
  },
  {
    id: 'three-studio',
    keywords: /\b(three\.?js|3d\s*model|3d\s*scene|3d\s*object|3d\s*studio|3d\s*bana|solar\s*system|3d\s*car|3d\s*house)\b/i,
  },
  {
    id: 'xr-studio',
    keywords: /\b(xr|ar\s*scene|vr\s*scene|augmented\s*reality|virtual\s*reality|webxr|headset|hologram)\b/i,
  },
  {
    id: 'image-generator',
    keywords: /\b(image|picture|photo|wallpaper|tasveer|chitra|portrait|edit\s*photo|art\s*bana|drawing)\b/i,
  },
  {
    id: 'video-creator',
    keywords: /\b(video|reel|animation|movie|clip|storyboard|motion\s*video|video\s*bana)\b/i,
  },
  {
    id: 'music-creator',
    keywords: /\b(music|song|gaana|geet|beat|melody|synth|track|audio\s*bana|tune|rhythm)\b/i,
  },
  {
    id: 'tts-studio',
    keywords: /\b(text\s*to\s*speech|tts|read\s*aloud|voice\s*over|padh\s*ke\s*sunao|bol\s*ke\s*sunao|awaaz\s*me\s*bolo)\b/i,
  },
  {
    id: 'voice-assistant',
    keywords: /\b(voice\s*assistant|voice\s*mode|baat\s*karo|kura\s*gara|talk\s*with\s*me)\b/i,
  },
  {
    id: 'code-generator',
    keywords: /\b(code|program|script|python|javascript|typescript|java|c\+\+|algorithm|debug|refactor|function\s*likh)\b/i,
  },
  {
    id: 'design-studio',
    keywords: /\b(design|logo|ui\s*design|wireframe|poster|banner|brand|svg|graphic|icon\s*bana)\b/i,
  },
  {
    id: 'database-builder',
    keywords: /\b(database|sql|schema|postgres|sqlite|table\s*bana|erd|crud|query\s*bana)\b/i,
  },
  {
    id: 'smart-lock',
    keywords: /\b(smart\s*lock|door\s*lock|unlock|lock\s*kholo|darwaza|dhoka|guest\s*pin|bluetooth\s*lock)\b/i,
  },
  {
    id: 'file-analyzer',
    keywords: /\b(file\s*analy|analyze\s*file|pdf\s*padho|csv\s*check|document\s*analy|upload\s*file|file\s*scan)\b/i,
  },
  {
    id: 'workspace-tools',
    keywords: /\b(workspace|gmail|email\s*likh|google\s*docs|google\s*sheets|slides|calendar|spreadsheet|presentation|drive\s*vault)\b/i,
  },
  {
    id: 'research-assistant',
    keywords: /\b(research|deep\s*research|summarize|fact\s*check|citations|sources|khoj|investigate|report\s*bana)\b/i,
  },
];

export function detectMobileControlIntent(transcript: string): MobileControlCommand | null {
  const lower = transcript.trim().toLowerCase();
  if (!lower) return null;

  // Flashlight / Torch
  if (/\b(torch|flashlight|flash\s*light)\b.*\b(off|band|nibha|close|disable)\b|\b(off|band|nibha)\b.*\b(torch|flashlight|flash\s*light)\b/i.test(lower)) {
    return { type: 'flashlight_off' };
  }
  if (/\b(torch|flashlight|flash\s*light)\b/i.test(lower)) {
    return { type: 'flashlight_on' };
  }

  // Dark / Light mode
  if (/\b(dark\s*mode|night\s*mode)\b.*\b(off|band|disable)\b|\b(light\s*mode)\b/i.test(lower)) {
    return { type: 'dark_mode_off' };
  }
  if (/\b(dark\s*mode|night\s*mode)\b/i.test(lower)) {
    return { type: 'dark_mode_on' };
  }

  // Gemini Edge Border Lighting
  if (/\b(edge\s*light|border\s*light)\b.*\b(off|band|disable)\b/i.test(lower)) {
    return { type: 'edge_light_off' };
  }
  if (/\b(edge\s*light|border\s*light)\b/i.test(lower)) {
    return { type: 'edge_light_on' };
  }

  // Vibration / Haptics
  if (/\b(vibrate|vibration|buzz\s*phone)\b/i.test(lower)) {
    return { type: 'vibrate' };
  }

  // Battery / Network
  if (/\b(battery|charge\s*kati|battery\s*status|battery\s*check)\b/i.test(lower)) {
    return { type: 'battery_status' };
  }
  if (/\b(wifi\s*status|internet\s*status|network\s*status|net\s*check|wifi\s*check)\b/i.test(lower)) {
    return { type: 'network_status' };
  }

  // Countdown Timer ("5 minute timer", "30 second ko timer", "timer lagao 10 sec")
  if (/\b(timer|alarm|countdown)\b/i.test(lower)) {
    const match = lower.match(/(\d+)\s*(h|hr|hour|hours|m|min|minute|minutes|s|sec|second|seconds)?/i);
    if (match) {
      const n = Math.max(1, Number(match[1]) || 10);
      const unit = match[2] || 'sec';
      const seconds = unit.startsWith('h') ? n * 3600 : unit.startsWith('m') ? n * 60 : n;
      return { type: 'set_timer', seconds };
    }
    return { type: 'set_timer', seconds: 30 };
  }

  // Phone Call ("call 9704227689", "9704227689 lai call gara")
  if (/\b(call|phone\s*call|dial|phone\s*gara|phone\s*lagao)\b/i.test(lower)) {
    const digits = transcript.replace(/[^\d+]/g, '');
    return { type: 'call_phone', target: digits || '9704227689' };
  }

  // SMS
  if (/\b(sms|text\s*message|message\s*pathao|message\s*bhejo)\b/i.test(lower) && !/whatsapp/i.test(lower)) {
    const digits = transcript.replace(/[^\d+]/g, '');
    return { type: 'send_sms', target: digits, query: transcript };
  }

  // WhatsApp
  if (/\b(whatsapp|whats\s*app)\b/i.test(lower)) {
    const digits = transcript.replace(/[^\d]/g, '');
    return { type: 'open_whatsapp', target: digits, query: transcript };
  }

  // YouTube
  if (/\b(youtube|yt)\b/i.test(lower)) {
    const cleaned = transcript.replace(/\b(youtube|yt|ma|me|pe|on|open|kholo|play|bajao|search)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { type: 'open_youtube', query: cleaned || 'Nepali music' };
  }

  // Web search ("google ma ... khoja", "search ...")
  if (/\b(google\s*ma|google\s*pe|search\s*for|internet\s*ma\s*khoj|khoja|search)\b/i.test(lower)) {
    const cleaned = transcript.replace(/\b(google|ma|pe|search|for|internet|khoja|khoj|karo|gara)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { type: 'web_search', query: cleaned || transcript };
  }

  return null;
}

export function detectVoiceStudioIntent(rawTranscript: string): VoiceIntentResult {
  const transcript = rawTranscript.trim();
  if (!transcript) {
    return { kind: 'chat', taskPrompt: '', confidence: 'low' };
  }

  // Stop / sleep assistant commands
  if (
    /\b(bye\s*roshni|band\s*karo|stop\s*listening|turn\s*off\s*roshni|roshni\s*off|off\s*gara|sleep\s*now|chup\s*ho\s*jao)\b/i.test(
      transcript
    )
  ) {
    return {
      kind: 'stop_assistant',
      taskPrompt: transcript,
      confidence: 'high',
    };
  }

  // Rule creation ("ab se hamesha ...", "rule jodo ...")
  const ruleMatch = transcript.match(/^(?:ab\s*se\s*hamesha|rule\s*jodo|add\s*rule|niyam\s*thap)[:\s-]*(.+)$/i);
  if (ruleMatch && ruleMatch[1]?.trim()) {
    return {
      kind: 'add_rule',
      ruleText: ruleMatch[1].trim(),
      taskPrompt: ruleMatch[1].trim(),
      confidence: 'high',
    };
  }

  // Studio detection (18 capabilities)
  for (const entry of STUDIO_PATTERNS) {
    if (entry.keywords.test(transcript)) {
      return {
        kind: 'studio',
        studioId: entry.id,
        taskPrompt: transcript,
        confidence: 'high',
      };
    }
  }

  // Full Mobile Control commands (torch, vibrate, battery, network, dark mode, call, SMS, WhatsApp, YouTube, timer, web search)
  const mobileCmd = detectMobileControlIntent(transcript);
  if (mobileCmd) {
    return {
      kind: 'mobile_control',
      mobileControl: mobileCmd,
      taskPrompt: transcript,
      confidence: 'high',
    };
  }

  // Core navigation voice commands
  if (/\b(studio\s*hub|all\s*studios|sabhi\s*features|18\s*features)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'studio-hub', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(terminal|termux)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'terminal', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(browser|internet\s*kholo|google\s*kholo)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'browser', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(yaadein|memories|journal|saved\s*creations)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'yaadein', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(scan|scanner|camera\s*kholo)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'scan', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(rules|niyam|roshni\s*ke\s*rules)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'rules', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(settings|setting)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'settings', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(markets|stock|crypto|watchlist)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'markets', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(chat\s*kholo|open\s*chat|text\s*chat|chat\s*screen)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'chat', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(roshni\s*home|smart\s*home|home\s*box)\b/i.test(transcript)) {
    return { kind: 'core_view', coreView: 'roshni-home', taskPrompt: transcript, confidence: 'high' };
  }
  if (/\b(home|ghar)\b/i.test(transcript) && transcript.split(/\s+/).length <= 3) {
    return { kind: 'core_view', coreView: 'home', taskPrompt: transcript, confidence: 'high' };
  }

  return {
    kind: 'chat',
    taskPrompt: transcript,
    confidence: 'medium',
  };
}

/**
 * Evaluates simple spreadsheet formulas like =SUM(A1:A3), =AVG(B1:B3), =MIN(...), =MAX(...), or =A1+B1*2
 */
export function evaluateSheetFormula(rawValue: string, grid: Record<string, string>): string {
  const trimmed = rawValue.trim();
  if (!trimmed.startsWith('=')) return rawValue;

  const expr = trimmed.slice(1).trim().toUpperCase();

  const resolveCell = (ref: string): number => {
    const val = grid[ref.toUpperCase()];
    if (val === undefined || val === '') return 0;
    const resolved = val.startsWith('=') ? evaluateSheetFormula(val, grid) : val;
    const num = Number(resolved);
    return Number.isFinite(num) ? num : 0;
  };

  const expandRange = (rangeStr: string): number[] => {
    const match = rangeStr.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!match) return [];
    const [, colStart, rowStartStr, colEnd, rowEndStr] = match;
    const c1 = colStart.charCodeAt(0);
    const c2 = colEnd.charCodeAt(0);
    const r1 = Number(rowStartStr);
    const r2 = Number(rowEndStr);
    const values: number[] = [];
    for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        values.push(resolveCell(`${String.fromCharCode(c)}${r}`));
      }
    }
    return values;
  };

  const fnMatch = expr.match(/^(SUM|AVG|AVERAGE|MIN|MAX)\(([^)]+)\)$/);
  if (fnMatch) {
    const fn = fnMatch[1];
    const arg = fnMatch[2].trim();
    const nums = arg.includes(':')
      ? expandRange(arg)
      : arg.split(',').map((item) => {
          const t = item.trim();
          return /^[A-Z]+\d+$/.test(t) ? resolveCell(t) : Number(t) || 0;
        });

    if (nums.length === 0) return '0';
    if (fn === 'SUM') return String(nums.reduce((a, b) => a + b, 0));
    if (fn === 'AVG' || fn === 'AVERAGE') {
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      return String(Math.round(avg * 100) / 100);
    }
    if (fn === 'MIN') return String(Math.min(...nums));
    if (fn === 'MAX') return String(Math.max(...nums));
  }

  // Replace cell refs with numbers and safely evaluate arithmetic (+ - * / ( ) .)
  const substituted = expr.replace(/\b([A-Z]+\d+)\b/g, (_, ref) => String(resolveCell(ref)));
  if (!/^[0-9+\-*/().\s]+$/.test(substituted)) {
    return '#ERR';
  }
  try {
    const result = Function(`"use strict"; return (${substituted});`)();
    return typeof result === 'number' && Number.isFinite(result)
      ? String(Math.round(result * 1000) / 1000)
      : '#ERR';
  } catch {
    return '#ERR';
  }
}

export function generateDDLFromTables(tables: DbTable[], dialect: 'postgresql' | 'sqlite'): string {
  return tables
    .map((table) => {
      const safeTable = table.name.replace(/[^a-zA-Z0-9_]/g, '_') || 'items';
      const cols = table.columns.map((col) => {
        const safeCol = col.name.replace(/[^a-zA-Z0-9_]/g, '_') || 'col';
        let sqlType: string = col.type;
        if (dialect === 'sqlite' && col.type === 'SERIAL') {
          sqlType = 'INTEGER PRIMARY KEY AUTOINCREMENT';
        } else if (col.primaryKey) {
          sqlType = `${sqlType} PRIMARY KEY`;
        }
        const nullClause = col.nullable === false && !col.primaryKey ? ' NOT NULL' : '';
        return `  ${safeCol} ${sqlType}${nullClause}`;
      });
      return `CREATE TABLE IF NOT EXISTS ${safeTable} (\n${cols.join(',\n')}\n);`;
    })
    .join('\n\n');
}

export interface SmartLockAction {
  action: 'lock' | 'unlock' | 'status' | 'generate_pin' | 'set_autolock';
  targetHint?: string;
  seconds?: number;
}

export function parseSmartLockCommand(input: string): SmartLockAction {
  const lower = input.toLowerCase();
  if (/\b(pin|passcode|guest\s*code|otp)\b/i.test(lower)) {
    return { action: 'generate_pin' };
  }
  const timerMatch = lower.match(/(?:auto[-\s]*lock|timer)\s*(?:to|in|for)?\s*(\d+)\s*(s|sec|seconds|m|min)?/i);
  if (timerMatch) {
    const raw = Number(timerMatch[1]);
    const isMin = timerMatch[2]?.startsWith('m');
    return { action: 'set_autolock', seconds: isMin ? raw * 60 : raw };
  }
  if (/\b(unlock|kholo|khol|open|kholdai|kholna)\b/i.test(lower)) {
    return { action: 'unlock', targetHint: lower };
  }
  if (/\b(lock|band\s*karo|band|close|laga|talcha)\b/i.test(lower)) {
    return { action: 'lock', targetHint: lower };
  }
  return { action: 'status' };
}

export interface EdgeLightingFrame {
  angleDeg: number;
  counterAngleDeg: number;
  cometAngleDeg: number;
  hues: [number, number, number, number, number, number];
  glowOpacity: number;
  borderThicknessPx: number;
  bloomBlurPx: number;
  flareStrength: number;
  saturation: number;
  lightness: number;
}

/**
 * Generates the latest iPhone Pro Max / Apple Intelligence Siri full-perimeter edge lighting frame:
 * - Signature Siri multi-spectrum palette: Magenta Rose -> Iris Violet -> Electric Blue -> Siri Cyan -> Fuchsia -> Coral Amber
 * - Deep inward OLED bezel bleed (bloomBlurPx 22-32px) & bold luminous edge rim (4.6-7.2px)
 * - Dual counter-flowing liquid ribbons + specular corner/edge sweeps that surge when thinking or speaking
 */
export function computeEdgeLightingFrame(timeMs: number, isThinking: boolean): EdgeLightingFrame {
  const speed = isThinking ? 0.21 : 0.095;
  const counterSpeed = isThinking ? 0.29 : 0.13;
  const cometSpeed = isThinking ? 0.38 : 0.17;

  const angleDeg = (timeMs * speed) % 360;
  const counterAngleDeg = (360 - ((timeMs * counterSpeed) % 360)) % 360;
  const cometAngleDeg = (timeMs * cometSpeed + 36) % 360;

  const wave = Math.sin(timeMs * (isThinking ? 0.0085 : 0.0036));
  const drift = Math.cos(timeMs * (isThinking ? 0.0062 : 0.0028));
  const flare = 0.5 + 0.5 * Math.sin(timeMs * (isThinking ? 0.011 : 0.0046) + 0.9);

  // Latest iPhone Pro Max Apple Intelligence Siri spectrum with organic fluid wave drift
  const hues: [number, number, number, number, number, number] = [
    Math.round(334 + wave * 10),  // Siri Magenta-Pink
    Math.round(278 + drift * 11), // Apple Intelligence Violet
    Math.round(220 + wave * 10),  // Luminous Ultramarine Blue
    Math.round(194 + drift * 9),  // Siri Electric Cyan
    Math.round(306 - wave * 10),  // Iridescent Orchid
    Math.round(18 + drift * 8),   // Warm Siri Coral-Amber
  ];

  const baseBlur = isThinking ? 31 : 22;
  const bloomBlurPx = Math.round((baseBlur + wave * 2.8) * 10) / 10;

  return {
    angleDeg: Math.round(angleDeg * 10) / 10,
    counterAngleDeg: Math.round(counterAngleDeg * 10) / 10,
    cometAngleDeg: Math.round(cometAngleDeg * 10) / 10,
    hues,
    glowOpacity: Math.round((isThinking ? 0.96 + wave * 0.04 : 0.90 + wave * 0.05) * 100) / 100,
    borderThicknessPx: isThinking ? 7.2 : 4.8,
    bloomBlurPx,
    flareStrength: Math.round((isThinking ? 0.8 + flare * 0.2 : 0.58 + flare * 0.24) * 100) / 100,
    saturation: isThinking ? 100 : 96,
    lightness: isThinking ? 64 : 59,
  };
}

export interface RoshniBackupBundle {
  app: 'ROSHNI';
  brand: 'BHAPUMA';
  creator: 'BHARAT PUN MAGAR';
  exportedAt: string;
  rules: RoshniRule[];
  memories: MemoryItem[];
  creations: SavedCreation[];
}

export function createBackupBundle(
  rules: RoshniRule[],
  memories: MemoryItem[],
  creations: SavedCreation[]
): RoshniBackupBundle {
  return {
    app: 'ROSHNI',
    brand: 'BHAPUMA',
    creator: 'BHARAT PUN MAGAR',
    exportedAt: new Date().toISOString(),
    rules,
    memories,
    creations,
  };
}

export function parseBackupBundle(rawJson: string): RoshniBackupBundle | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.rules) && !Array.isArray(parsed.memories) && !Array.isArray(parsed.creations)) {
      return null;
    }
    return {
      app: 'ROSHNI',
      brand: 'BHAPUMA',
      creator: 'BHARAT PUN MAGAR',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      rules: Array.isArray(parsed.rules) ? parsed.rules : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      creations: Array.isArray(parsed.creations) ? parsed.creations : [],
    };
  } catch {
    return null;
  }
}

/**
 * Prevents jumping out of Voice Mode into text Chat when conversing by voice or while ROSHNI Voice is active.
 */
export function shouldStayInVoiceMode(params: {
  source: 'voice' | 'text';
  activeView: CoreViewId;
  runState: AssistantRunState;
  intentKind: VoiceIntentResult['kind'];
}): boolean {
  if (params.intentKind !== 'chat') return false;
  return params.source === 'voice' || params.activeView === 'voice-assistant' || params.runState !== 'idle';
}

export function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FEMALE_VOICE_HINTS =
  /female|woman|swara|neerja|lekha|kalpana|heera|shruti|aditi|raveena|kajal|aria|jenny|samantha|victoria|karen|zira|hazel|susan|moira|tessa|serena|veena|google\s*हिन्दी|google\s*uk\s*english\s*female/i;
const MALE_VOICE_HINTS =
  /\bmale\b|david|mark|ravi|hemant|prabhat|madhur|daniel|alex|george|ryan|arthur|oliver|fred|richard/i;

export function pickBestFemaleVoiceIndex(
  voices: ReadonlyArray<{ name: string; lang: string }>
): number {
  if (!voices.length) return -1;

  // Priority 1: Hindi/Nepali/Indian female voice
  const indicFemale = voices.findIndex(
    (v) =>
      /(hi|ne|en-in)/i.test(v.lang) &&
      FEMALE_VOICE_HINTS.test(v.name) &&
      !MALE_VOICE_HINTS.test(v.name)
  );
  if (indicFemale !== -1) return indicFemale;

  // Priority 2: Any female-labeled voice
  const anyFemale = voices.findIndex(
    (v) => FEMALE_VOICE_HINTS.test(v.name) && !MALE_VOICE_HINTS.test(v.name)
  );
  if (anyFemale !== -1) return anyFemale;

  // Priority 3: Any Hindi / Nepali / Indian voice that isn't explicitly male
  const indicNonMale = voices.findIndex(
    (v) => /(hi|ne|en-in)/i.test(v.lang) && !MALE_VOICE_HINTS.test(v.name)
  );
  if (indicNonMale !== -1) return indicNonMale;

  // Priority 4: Any non-male voice
  const nonMale = voices.findIndex((v) => !MALE_VOICE_HINTS.test(v.name));
  return nonMale !== -1 ? nonMale : 0;
}

export function pickBestVoiceIndexForGender(
  voices: ReadonlyArray<{ name: string; lang: string }>,
  gender: 'female' | 'male'
): number {
  if (!voices.length) return -1;
  if (gender === 'female') return pickBestFemaleVoiceIndex(voices);

  const indicMale = voices.findIndex(
    (v) =>
      /(hi|ne|en-in)/i.test(v.lang) &&
      MALE_VOICE_HINTS.test(v.name) &&
      !FEMALE_VOICE_HINTS.test(v.name)
  );
  if (indicMale !== -1) return indicMale;

  const anyMale = voices.findIndex(
    (v) => MALE_VOICE_HINTS.test(v.name) && !FEMALE_VOICE_HINTS.test(v.name)
  );
  if (anyMale !== -1) return anyMale;

  const nonFemale = voices.findIndex((v) => !FEMALE_VOICE_HINTS.test(v.name));
  return nonFemale !== -1 ? nonFemale : 0;
}

/**
 * Normalizes casual Nepali/Hinglish pronouns ("timi"/"timro"/"तिमी") into highest
 * honorific Nepali ("tapai"/"tapai ko"/"तपाईं"/"हजुर") for ROSHNI responses.
 */
export function enforceHonorificNepali(raw: string): string {
  return raw
    .replace(/तिमीलाई/g, 'तपाईंलाई')
    .replace(/तिम्रो/g, 'तपाईंको')
    .replace(/तिम्रा/g, 'तपाईंका')
    .replace(/तिम्री/g, 'तपाईंकी')
    .replace(/तिमीले/g, 'तपाईंले')
    .replace(/तिमी/g, 'तपाईं')
    .replace(/भन न/g, 'भन्नुहोस्')
    .replace(/\btimilai\b/gi, 'tapai lai')
    .replace(/\btimro\b/gi, 'tapai ko')
    .replace(/\btimile\b/gi, 'tapai le')
    .replace(/\btimi\b/gi, 'tapai')
    .replace(/\bbhana na\b/gi, 'bhannuhos');
}

/**
 * Wraps raw 24kHz mono 16-bit PCM bytes (from Gemini Live API) in a valid 44-byte RIFF WAV header.
 */
export function pcm24kToWavBytes(pcmChunks: ReadonlyArray<Uint8Array>): Uint8Array {
  let totalDataLen = 0;
  for (const c of pcmChunks) totalDataLen += c.byteLength;

  const wav = new Uint8Array(44 + totalDataLen);
  const view = new DataView(wav.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      wav[offset + i] = s.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalDataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // NumChannels = 1
  view.setUint32(24, 24000, true); // SampleRate = 24kHz
  view.setUint32(28, 48000, true); // ByteRate = 24000 * 1 * 2
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, totalDataLen, true);

  let offset = 44;
  for (const chunk of pcmChunks) {
    wav.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return wav;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

export function downsampleFloat32To16kPcm(input: Float32Array, inputSampleRate: number): Int16Array {
  if (!input.length) return new Int16Array(0);
  if (inputSampleRate <= 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const newLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, input[srcIdx]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export function encode16kPcmToWavBytes(pcmSamples: Int16Array): Uint8Array {
  const dataLen = pcmSamples.byteLength;
  const wav = new Uint8Array(44 + dataLen);
  const view = new DataView(wav.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      wav[offset + i] = s.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);

  const bytesView = new Uint8Array(pcmSamples.buffer, pcmSamples.byteOffset, pcmSamples.byteLength);
  wav.set(bytesView, 44);
  return wav;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Disables WebRTC AEC/communication processing so Android Chrome avoids
 * switching AudioManager into MODE_IN_COMMUNICATION (Phone Call audio).
 */
export function getMediaMicConstraints(): MediaTrackConstraints {
  return {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  };
}

export function getActivationCuePhrase(
  mode: 'on' | 'off',
  setting: 'voice' | 'premium' | 'off' = 'voice'
): string | null {
  if (setting === 'off') return null;
  return mode === 'on' ? 'Mic activated' : 'Mic deactivated';
}

export function buildGithubApkUrls(repoInput: string): {
  slug: string;
  releasesUrl: string;
  actionsUrl: string;
} | null {
  const cleaned = repoInput
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const match = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!match) return null;
  const slug = `${match[1]}/${match[2]}`;
  return {
    slug,
    releasesUrl: `https://github.com/${slug}/releases`,
    actionsUrl: `https://github.com/${slug}/actions/workflows/release-apk.yml`,
  };
}

export const OFFICIAL_APK_LOGO_URL =
  '/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png';

export const OFFICIAL_CROWN_LOGO_URL =
  '/assets/aistudio/file_0000000021e082118a132b68ad36aef7_8dcab798.png';

export function isValidOrbImageUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1_200_000) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  if (/^\/(assets\/|pwa-|apple-touch-icon)/.test(trimmed) && !/[<>"'\s]/.test(trimmed)) {
    return true;
  }
  return false;
}

export function resolveHomeOrbVisual(
  mode?: HomeOrbMode,
  customImageUrl?: string | null
): {
  mode: 'siri' | 'image';
  imageUrl: string | null;
  label: string;
} {
  if (mode === 'apk-logo') {
    return {
      mode: 'image',
      imageUrl: OFFICIAL_APK_LOGO_URL,
      label: 'BHAPUMA Flag APK Logo',
    };
  }
  if (mode === 'official-logo') {
    return {
      mode: 'image',
      imageUrl: OFFICIAL_CROWN_LOGO_URL,
      label: 'BHAPUMA Crown Logo',
    };
  }
  if (mode === 'gallery' && isValidOrbImageUrl(customImageUrl)) {
    return {
      mode: 'image',
      imageUrl: customImageUrl!.trim(),
      label: 'Custom Gallery Photo',
    };
  }
  return {
    mode: 'siri',
    imageUrl: null,
    label: 'iPhone Siri Wave Orb',
  };
}

export type GeminiSupportedTtsVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir' | 'Charon';

/**
 * Gemini 3.8 TTS & Live Audio models only accept Kore, Zephyr, Puck, Fenrir, and Charon.
 * Normalize UI voice aliases (Aoede, Leda) onto valid prebuilt female voices instead of failing.
 */
export function mapPrebuiltTtsVoiceName(requested?: string): GeminiSupportedTtsVoice {
  const normalized = (requested || '').trim().toLowerCase();
  if (normalized === 'zephyr') return 'Zephyr';
  if (normalized === 'puck') return 'Puck';
  if (normalized === 'fenrir') return 'Fenrir';
  if (normalized === 'charon') return 'Charon';
  return 'Kore';
}

export function ensureWavAudioDataUrl(base64Data: string, mimeType?: string): string {
  const cleanB64 = base64Data.trim();
  const mime = (mimeType || '').toLowerCase();
  try {
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const isRiffWav =
      bytes.length >= 4 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    if (isRiffWav) {
      return `data:audio/wav;base64,${cleanB64}`;
    }
    if (mime && !/pcm|l16|wav/i.test(mime)) {
      return `data:${mime};base64,${cleanB64}`;
    }
    const wavBytes = pcm24kToWavBytes([bytes]);
    return `data:audio/wav;base64,${uint8ToBase64(wavBytes)}`;
  } catch {
    return `data:audio/wav;base64,${cleanB64}`;
  }
}

export const PRIMARY_GEMINI_TEXT_MODEL = 'gemini-2.5-flash' as const;

export type GeminiTextModelId = 'gemini-2.5-flash' | 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

export function supportsGeminiThinkingLevel(modelId: string): boolean {
  return /^gemini-(?:3|4)/i.test(modelId.trim());
}

export function getTextModelCandidates(
  primaryCooldownActive: boolean,
  fallbackTimeoutMs = 20000
): Array<{ id: GeminiTextModelId; ms: number }> {
  if (primaryCooldownActive) {
    return [
      { id: 'gemini-3.1-flash-lite', ms: fallbackTimeoutMs },
      { id: 'gemini-4-hydrogen', ms: fallbackTimeoutMs },
    ];
  }
  return [
    { id: PRIMARY_GEMINI_TEXT_MODEL, ms: Math.min(12000, fallbackTimeoutMs) },
    { id: 'gemini-3.1-flash-lite', ms: fallbackTimeoutMs },
    { id: 'gemini-4-hydrogen', ms: fallbackTimeoutMs },
  ];
}

export function adaptGenerateConfigForModel<T extends Record<string, unknown> | undefined>(
  modelId: string,
  config: T
): T {
  if (!config || supportsGeminiThinkingLevel(modelId)) {
    return config;
  }
  if (!('thinkingConfig' in config)) {
    return config;
  }
  const rest = { ...config };
  delete rest.thinkingConfig;
  return rest as T;
}
