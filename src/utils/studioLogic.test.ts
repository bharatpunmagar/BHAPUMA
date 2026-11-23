import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGithubApkUrls,
  computeEdgeLightingFrame,
  computeRmsLevel,
  createBackupBundle,
  detectMobileControlIntent,
  detectVoiceStudioIntent,
  downsampleFloat32To16kPcm,
  encode16kPcmToWavBytes,
  enforceHonorificNepali,
  ensureWavAudioDataUrl,
  evaluateSheetFormula,
  generateDDLFromTables,
  getActivationCuePhrase,
  getMediaMicConstraints,
  isValidOrbImageUrl,
  adaptGenerateConfigForModel,
  getTextModelCandidates,
  mapPrebuiltTtsVoiceName,
  OFFICIAL_APK_LOGO_URL,
  OFFICIAL_CROWN_LOGO_URL,
  parseBackupBundle,
  parseSmartLockCommand,
  pcm24kToWavBytes,
  pickBestFemaleVoiceIndex,
  PRIMARY_GEMINI_TEXT_MODEL,
  resolveHomeOrbVisual,
  sanitizeTextForSpeech,
  shouldStayInVoiceMode,
  supportsGeminiThinkingLevel,
  uint8ToBase64,
} from './studioLogic';

test('detectVoiceStudioIntent routes all 18+ features and Nepali/Hindi/English voice commands', () => {
  assert.equal(detectVoiceStudioIntent('Website bana do portfolio for BHAPUMA').studioId, 'website-builder');
  assert.equal(detectVoiceStudioIntent('Android app banao calculator').studioId, 'android-builder');
  assert.equal(detectVoiceStudioIntent('Kathmandu ko map dekhao').studioId, 'maps-explorer');
  assert.equal(detectVoiceStudioIntent('2D arcade game banao').studioId, 'game-creator');
  assert.equal(detectVoiceStudioIntent('Three.js 3D solar system banao').studioId, 'three-studio');
  assert.equal(detectVoiceStudioIntent('VR XR headset scene create karo').studioId, 'xr-studio');
  assert.equal(detectVoiceStudioIntent('Sunset mountain photo banao').studioId, 'image-generator');
  assert.equal(detectVoiceStudioIntent('Space journey video banao').studioId, 'video-creator');
  assert.equal(detectVoiceStudioIntent('Lofi beat gaana banao').studioId, 'music-creator');
  assert.equal(detectVoiceStudioIntent('Text to speech padh ke sunao').studioId, 'tts-studio');
  assert.equal(detectVoiceStudioIntent('Python code likho sorting ka').studioId, 'code-generator');
  assert.equal(detectVoiceStudioIntent('BHAPUMA logo design gara').studioId, 'design-studio');
  assert.equal(detectVoiceStudioIntent('Postgres database schema banao').studioId, 'database-builder');
  assert.equal(detectVoiceStudioIntent('Main door smart lock kholo').studioId, 'smart-lock');
  assert.equal(detectVoiceStudioIntent('File analyzer kholo pdf padho').studioId, 'file-analyzer');
  assert.equal(detectVoiceStudioIntent('Google Sheets kholo').studioId, 'workspace-tools');
  assert.equal(detectVoiceStudioIntent('Deep research report banao AI par').studioId, 'research-assistant');
  assert.equal(detectVoiceStudioIntent('Bye Roshni band karo').kind, 'stop_assistant');
  assert.equal(detectVoiceStudioIntent('Ab se hamesha mujhe sir bulana').kind, 'add_rule');
  assert.equal(detectVoiceStudioIntent('Chat kholo').coreView, 'chat');
});

test('detectMobileControlIntent routes Full Mobile Control voice commands accurately', () => {
  assert.equal(detectMobileControlIntent('Torch balo flashlight on')?.type, 'flashlight_on');
  assert.equal(detectMobileControlIntent('Torch off gara')?.type, 'flashlight_off');
  assert.equal(detectMobileControlIntent('Dark mode on karo')?.type, 'dark_mode_on');
  assert.equal(detectMobileControlIntent('Light mode on gara')?.type, 'dark_mode_off');
  assert.equal(detectMobileControlIntent('Phone vibrate gara')?.type, 'vibrate');
  assert.equal(detectMobileControlIntent('Battery kati chha')?.type, 'battery_status');
  assert.equal(detectMobileControlIntent('Internet status check')?.type, 'network_status');
  assert.equal(detectMobileControlIntent('5 minute timer lagao')?.seconds, 300);
  assert.equal(detectMobileControlIntent('Call 9704227689')?.target, '9704227689');
  assert.equal(detectMobileControlIntent('WhatsApp kholo')?.type, 'open_whatsapp');
  assert.equal(detectMobileControlIntent('YouTube ma Resham Firiri bajao')?.type, 'open_youtube');
  assert.equal(detectVoiceStudioIntent('Flashlight on gara').kind, 'mobile_control');
});

test('shouldStayInVoiceMode keeps voice conversations in Voice mode instead of jumping to Chat', () => {
  assert.equal(
    shouldStayInVoiceMode({
      source: 'voice',
      activeView: 'home',
      runState: 'active',
      intentKind: 'chat',
    }),
    true
  );
  assert.equal(
    shouldStayInVoiceMode({
      source: 'text',
      activeView: 'voice-assistant',
      runState: 'idle',
      intentKind: 'chat',
    }),
    true
  );
  assert.equal(
    shouldStayInVoiceMode({
      source: 'text',
      activeView: 'home',
      runState: 'active',
      intentKind: 'chat',
    }),
    true
  );
  assert.equal(
    shouldStayInVoiceMode({
      source: 'text',
      activeView: 'home',
      runState: 'idle',
      intentKind: 'chat',
    }),
    false
  );
});

test('pickBestFemaleVoiceIndex and sanitizeTextForSpeech prefer realistic female voices and clean markdown', () => {
  const voices = [
    { name: 'Microsoft Ravi - Hindi (India)', lang: 'hi-IN' },
    { name: 'Microsoft Swara Online (Natural) - Hindi', lang: 'hi-IN' },
    { name: 'Microsoft David - English (United States)', lang: 'en-US' },
  ];
  assert.equal(pickBestFemaleVoiceIndex(voices), 1);
  assert.equal(sanitizeTextForSpeech('**Namaste** `dost`! Check https://bhapuma.com #1'), 'Namaste dost ! Check 1'.replace(' !', '!'));
});

test('evaluateSheetFormula computes SUM, AVG, MIN, MAX, and arithmetic', () => {
  const grid = {
    A1: '10',
    A2: '20',
    A3: '30',
    B1: '=SUM(A1:A3)',
    B2: '=AVG(A1:A3)',
  };
  assert.equal(evaluateSheetFormula('=SUM(A1:A3)', grid), '60');
  assert.equal(evaluateSheetFormula('=AVG(A1:A3)', grid), '20');
  assert.equal(evaluateSheetFormula('=MIN(A1:A3)', grid), '10');
  assert.equal(evaluateSheetFormula('=MAX(A1:A3)', grid), '30');
  assert.equal(evaluateSheetFormula('=B1+A2*2', grid), '100');
});

test('generateDDLFromTables produces PostgreSQL and SQLite DDL', () => {
  const tables = [
    {
      name: 'users',
      columns: [
        { name: 'id', type: 'SERIAL' as const, primaryKey: true },
        { name: 'name', type: 'TEXT' as const, nullable: false },
      ],
      rows: [],
    },
  ];
  const pg = generateDDLFromTables(tables, 'postgresql');
  assert.match(pg, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(pg, /id SERIAL PRIMARY KEY/);
  assert.match(pg, /name TEXT NOT NULL/);

  const sq = generateDDLFromTables(tables, 'sqlite');
  assert.match(sq, /INTEGER PRIMARY KEY AUTOINCREMENT/);
});

test('parseSmartLockCommand parses unlock, lock, pin, and timer commands', () => {
  assert.equal(parseSmartLockCommand('Main door unlock karo').action, 'unlock');
  assert.equal(parseSmartLockCommand('Darwaza band karo lock').action, 'lock');
  assert.equal(parseSmartLockCommand('Generate guest PIN').action, 'generate_pin');
  const timer = parseSmartLockCommand('Set auto lock timer 2 min');
  assert.equal(timer.action, 'set_autolock');
  assert.equal(timer.seconds, 120);
});

test('computeEdgeLightingFrame generates rich iPhone Pro Max Siri spectrum hues, dual-comet angles, and bold thinking surge', () => {
  const idleFrame1 = computeEdgeLightingFrame(1000, false);
  const idleFrame2 = computeEdgeLightingFrame(5000, false);
  const thinkingFrame = computeEdgeLightingFrame(5000, true);

  assert.notDeepEqual(idleFrame1.hues, idleFrame2.hues);
  assert.notEqual(idleFrame1.counterAngleDeg, idleFrame2.counterAngleDeg);
  assert.notEqual(idleFrame1.cometAngleDeg, idleFrame2.cometAngleDeg);
  assert.ok(idleFrame2.borderThicknessPx >= 4.5);
  assert.ok(idleFrame2.bloomBlurPx >= 18);
  assert.ok(thinkingFrame.borderThicknessPx > idleFrame2.borderThicknessPx);
  assert.ok(thinkingFrame.glowOpacity > idleFrame2.glowOpacity);
  assert.ok(thinkingFrame.bloomBlurPx > idleFrame2.bloomBlurPx);
  assert.ok(thinkingFrame.flareStrength >= idleFrame2.flareStrength);
});

test('backup bundle round-trip preserves ROSHNI rules, memories, and creations', () => {
  const bundle = createBackupBundle(
    [{ id: 'r1', text: 'Keep answers concise', enabled: true, createdAt: '2026-11-13' }],
    [{ id: 'm1', title: 'Brand', content: 'BHAPUMA', category: 'memory', createdAt: '2026-11-13' }],
    []
  );
  const restored = parseBackupBundle(JSON.stringify(bundle));
  assert.ok(restored);
  assert.equal(restored.app, 'ROSHNI');
  assert.equal(restored.creator, 'BHARAT PUN MAGAR');
  assert.equal(restored.rules.length, 1);
  assert.equal(restored.memories[0].content, 'BHAPUMA');
});

test('enforceHonorificNepali replaces timi/timro with respectful Tapai/Hajur', () => {
  assert.equal(
    enforceHonorificNepali('भन न, आज तिम्रो मनमा के छ वा म तिमीलाई के गरूँ?'),
    'भन्नुहोस्, आज तपाईंको मनमा के छ वा म तपाईंलाई के गरूँ?'
  );
  assert.equal(
    enforceHonorificNepali('Bhana na Boss, timro lagi ke garna sakchhu?'),
    'bhannuhos Boss, tapai ko lagi ke garna sakchhu?'
  );
});

test('pcm24kToWavBytes writes valid 44-byte RIFF WAVE header around 24kHz PCM', () => {
  const pcm = new Uint8Array([1, 2, 3, 4]);
  const wav = pcm24kToWavBytes([pcm]);
  assert.equal(wav.byteLength, 48);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  const dv = new DataView(wav.buffer);
  assert.equal(dv.getUint32(24, true), 24000);
  assert.equal(dv.getUint32(40, true), 4);
});

test('16kHz VAD resampling and WAV encoding produce valid RIFF audio payload', () => {
  const samples = new Float32Array(480).fill(0.5);
  assert.ok(Math.abs(computeRmsLevel(samples) - 0.5) < 0.001);
  const pcm = downsampleFloat32To16kPcm(samples, 48000);
  assert.equal(pcm.length, 160);
  const wav = encode16kPcmToWavBytes(pcm);
  assert.equal(wav.byteLength, 44 + 320);
  const dv = new DataView(wav.buffer);
  assert.equal(dv.getUint32(24, true), 16000);
  assert.equal(dv.getUint32(40, true), 320);
  assert.ok(uint8ToBase64(wav).startsWith('UklGR'));
});

test('getMediaMicConstraints avoids Call Audio AEC and getActivationCuePhrase returns English cues', () => {
  const constraints = getMediaMicConstraints();
  assert.equal(constraints.echoCancellation, false);
  assert.equal(constraints.noiseSuppression, false);
  assert.equal(constraints.autoGainControl, false);

  assert.equal(getActivationCuePhrase('on', 'voice'), 'Mic activated');
  assert.equal(getActivationCuePhrase('off', 'voice'), 'Mic deactivated');
  assert.equal(getActivationCuePhrase('on', 'off'), null);
});

test('buildGithubApkUrls parses owner/repo or full GitHub URL cleanly', () => {
  const fromSlug = buildGithubApkUrls('bhapuma/roshni-app');
  assert.equal(fromSlug?.slug, 'bhapuma/roshni-app');
  assert.equal(fromSlug?.releasesUrl, 'https://github.com/bhapuma/roshni-app/releases');
  assert.equal(
    fromSlug?.actionsUrl,
    'https://github.com/bhapuma/roshni-app/actions/workflows/release-apk.yml'
  );

  const fromUrl = buildGithubApkUrls('https://github.com/bhapuma/roshni-app.git');
  assert.equal(fromUrl?.slug, 'bhapuma/roshni-app');
  assert.equal(buildGithubApkUrls('invalid repo'), null);
});

test('resolveHomeOrbVisual supports Siri wave default, APK logo, crown logo, gallery photo, and safe fallback', () => {
  assert.deepEqual(resolveHomeOrbVisual('siri'), {
    mode: 'siri',
    imageUrl: null,
    label: 'iPhone Siri Wave Orb',
  });
  assert.equal(resolveHomeOrbVisual('apk-logo').imageUrl, OFFICIAL_APK_LOGO_URL);
  assert.equal(resolveHomeOrbVisual('official-logo').imageUrl, OFFICIAL_CROWN_LOGO_URL);

  const sampleImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  assert.equal(isValidOrbImageUrl(sampleImg), true);
  assert.equal(isValidOrbImageUrl('javascript:alert(1)'), false);

  assert.deepEqual(resolveHomeOrbVisual('gallery', sampleImg), {
    mode: 'image',
    imageUrl: sampleImg,
    label: 'Custom Gallery Photo',
  });
  // Invalid or missing gallery URL safely falls back to animated Siri orb
  assert.equal(resolveHomeOrbVisual('gallery', 'javascript:alert(1)').mode, 'siri');
  assert.equal(resolveHomeOrbVisual('gallery', '').mode, 'siri');
});

test('mapPrebuiltTtsVoiceName normalizes UI voices to supported Gemini 3.8 TTS voices and ensures WAV output', () => {
  assert.equal(mapPrebuiltTtsVoiceName('Aoede'), 'Kore');
  assert.equal(mapPrebuiltTtsVoiceName('Leda'), 'Kore');
  assert.equal(mapPrebuiltTtsVoiceName('Kore'), 'Kore');
  assert.equal(mapPrebuiltTtsVoiceName('Zephyr'), 'Zephyr');
  assert.equal(mapPrebuiltTtsVoiceName('Puck'), 'Puck');
  assert.equal(mapPrebuiltTtsVoiceName('Fenrir'), 'Fenrir');
  assert.equal(mapPrebuiltTtsVoiceName('Charon'), 'Charon');
  assert.equal(mapPrebuiltTtsVoiceName(undefined), 'Kore');

  // Raw 24kHz PCM gets wrapped with a 44-byte RIFF/WAVE header
  const rawPcm = uint8ToBase64(new Uint8Array([1, 2, 3, 4]));
  const wrapped = ensureWavAudioDataUrl(rawPcm, 'audio/pcm;rate=24000');
  assert.ok(wrapped.startsWith('data:audio/wav;base64,'));
  const decoded = atob(wrapped.split(',')[1]);
  assert.equal(decoded.slice(0, 4), 'RIFF');
  assert.equal(decoded.slice(8, 12), 'WAVE');

  // Existing RIFF WAV bytes are preserved without double-wrapping
  const preWrappedWav = ensureWavAudioDataUrl(wrapped.split(',')[1], 'audio/wav');
  assert.equal(preWrappedWav, wrapped);
});

test('Gemini 2.5 Flash primary model routing strips thinkingConfig and falls back cleanly on cooldown', () => {
  assert.equal(PRIMARY_GEMINI_TEXT_MODEL, 'gemini-2.5-flash');
  assert.equal(supportsGeminiThinkingLevel('gemini-2.5-flash'), false);
  assert.equal(supportsGeminiThinkingLevel('gemini-4-hydrogen'), true);
  assert.equal(supportsGeminiThinkingLevel('gemini-3.1-flash-lite'), true);

  const normalCandidates = getTextModelCandidates(false, 20000);
  assert.equal(normalCandidates[0].id, 'gemini-2.5-flash');

  const cooldownCandidates = getTextModelCandidates(true, 18000);
  assert.equal(cooldownCandidates[0].id, 'gemini-3.1-flash-lite');

  const rawConfig = {
    systemInstruction: 'Stay concise',
    thinkingConfig: { thinkingLevel: 'LOW' },
  };
  const flashConfig = adaptGenerateConfigForModel('gemini-2.5-flash', rawConfig);
  assert.equal('thinkingConfig' in flashConfig, false);
  assert.equal(flashConfig.systemInstruction, 'Stay concise');

  const gen4Config = adaptGenerateConfigForModel('gemini-4-hydrogen', rawConfig);
  assert.equal('thinkingConfig' in gen4Config, true);
});

