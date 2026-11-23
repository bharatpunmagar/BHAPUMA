import type { MemoryItem, RoshniRule, RoshniSettings, SmartLockDevice, StudioMeta, ThreeSceneSpec } from '../types/roshni';

export const STUDIOS_CATALOG: StudioMeta[] = [
  {
    id: 'android-builder',
    number: 1,
    title: 'Android App Builder',
    shortTitle: 'Android Apps',
    category: 'Apps & Web',
    description: 'Create Jetpack Compose Kotlin & XML Android projects with live phone simulation.',
    voiceExample: 'Android app banao expense tracker',
    modeTag: 'Live AI',
  },
  {
    id: 'website-builder',
    number: 2,
    title: 'Website Builder',
    shortTitle: 'Websites',
    category: 'Apps & Web',
    description: 'Build responsive HTML5, CSS & JS websites with desktop/tablet/mobile preview.',
    voiceExample: 'Website bana do BHAPUMA portfolio',
    modeTag: 'Live AI',
  },
  {
    id: 'maps-explorer',
    number: 3,
    title: 'Google Maps Explorer',
    shortTitle: 'Maps Explorer',
    category: 'Productivity & IoT',
    description: 'Search places, routes, and coordinates with AI Maps grounding & Google Maps links.',
    voiceExample: 'Kathmandu Pokhara route map dekhao',
    modeTag: 'Preview Mode',
  },
  {
    id: 'game-creator',
    number: 4,
    title: 'Game Creator',
    shortTitle: '2D/3D Games',
    category: '3D & Games',
    description: 'Generate immediately playable HTML5 arcade & puzzle games with touch + keyboard controls.',
    voiceExample: '2D space shooter game banao',
    modeTag: 'Interactive Preview',
  },
  {
    id: 'three-studio',
    number: 5,
    title: 'Three.js 3D Studio',
    shortTitle: '3D Studio',
    category: '3D & Games',
    description: 'Create and inspect multi-part PBR 3D objects and scenes in live WebGL OrbitControls.',
    voiceExample: 'Three.js 3D solar system banao',
    modeTag: 'Interactive Preview',
  },
  {
    id: 'xr-studio',
    number: 6,
    title: 'XR Studio (AR / VR)',
    shortTitle: 'XR Studio',
    category: '3D & Games',
    description: 'Author spatial AR/VR scenes, probe WebXR headset support, and preview in 3D.',
    voiceExample: 'VR hologram room XR scene banao',
    modeTag: 'Preview Mode',
  },
  {
    id: 'image-generator',
    number: 7,
    title: 'AI Image Generator',
    shortTitle: 'Image Studio',
    category: 'Media & Audio',
    description: 'Create editable SVG vector artwork & edit photos with live Canvas filters and PNG export.',
    voiceExample: 'Himalayan sunrise poster image banao',
    modeTag: 'Local Engine',
  },
  {
    id: 'video-creator',
    number: 8,
    title: 'AI Video Creator',
    shortTitle: 'Video Creator',
    category: 'Media & Audio',
    description: 'Script multi-scene AI storyboards and render downloadable .webm motion videos locally.',
    voiceExample: 'Tech launch motion video banao',
    modeTag: 'Local Engine',
  },
  {
    id: 'music-creator',
    number: 9,
    title: 'Music Creator',
    shortTitle: 'Music Synth',
    category: 'Media & Audio',
    description: 'Compose 16-step melodies, drum patterns & lyrics, play via Web Audio, and export WAV.',
    voiceExample: 'Chill synthwave beat gaana banao',
    modeTag: 'Local Engine',
  },
  {
    id: 'tts-studio',
    number: 10,
    title: 'Text to Speech',
    shortTitle: 'Text to Speech',
    category: 'Media & Audio',
    description: 'Synthesize single & dual-speaker studio WAV speech via Gemini TTS or browser fallback.',
    voiceExample: 'Text to speech me greeting padh ke sunao',
    modeTag: 'Live AI',
  },
  {
    id: 'voice-assistant',
    number: 11,
    title: 'Voice Assistant',
    shortTitle: 'Voice Hub',
    category: 'Productivity & IoT',
    description: 'Continuous hands-free ROSHNI voice command hub executing all 18+ studios by speech.',
    voiceExample: 'Voice assistant se kura gara',
    modeTag: 'Live AI',
  },
  {
    id: 'code-generator',
    number: 12,
    title: 'Code Generator',
    shortTitle: 'Code Studio',
    category: 'Code & Data',
    description: 'Generate, debug, refactor, and explain code across languages with live JS sandbox runner.',
    voiceExample: 'TypeScript binary search code likho',
    modeTag: 'Live AI',
  },
  {
    id: 'design-studio',
    number: 13,
    title: 'AI Design Studio',
    shortTitle: 'Design Studio',
    category: 'Apps & Web',
    description: 'Design scalable SVG logos, UI wireframes, color palettes, and graphic posters.',
    voiceExample: 'BHAPUMA ke liye modern logo design banao',
    modeTag: 'Live AI',
  },
  {
    id: 'database-builder',
    number: 14,
    title: 'Database Builder',
    shortTitle: 'Database SQL',
    category: 'Code & Data',
    description: 'Generate normalized PostgreSQL/SQLite schemas, inspect ER cards, edit rows & export SQL.',
    voiceExample: 'E-commerce database schema banao',
    modeTag: 'Live AI',
  },
  {
    id: 'smart-lock',
    number: 15,
    title: 'Smart Lock Assistant',
    shortTitle: 'Smart Lock',
    category: 'Productivity & IoT',
    description: 'Natural-language smart lock control, guest PINs, Web Bluetooth check & audit logs.',
    voiceExample: 'Main door smart lock kholo',
    modeTag: 'Preview Mode',
  },
  {
    id: 'file-analyzer',
    number: 16,
    title: 'AI File Analyzer',
    shortTitle: 'File Analyzer',
    category: 'Code & Data',
    description: 'Upload & analyze images, PDFs, audio, CSV, JSON, Markdown, and source code.',
    voiceExample: 'File analyzer kholo document check karo',
    modeTag: 'Live AI',
  },
  {
    id: 'workspace-tools',
    number: 17,
    title: 'Google Workspace Tools',
    shortTitle: 'Workspace',
    category: 'Productivity & IoT',
    description: 'Local Docs, Sheets (live formulas), Slides, Gmail (.eml), Calendar (.ics), and Drive Vault.',
    voiceExample: 'Google Sheets budget kholo',
    modeTag: 'Preview Mode',
  },
  {
    id: 'research-assistant',
    number: 18,
    title: 'AI Research Assistant',
    shortTitle: 'Deep Research',
    category: 'Productivity & IoT',
    description: 'Grounded web & URL research briefs with verified clickable citations.',
    voiceExample: 'AI agents 2026 par deep research karo',
    modeTag: 'Live AI',
  },
];

export const DEFAULT_SETTINGS: RoshniSettings = {
  userName: 'Boss',
  gender: 'Ladka',
  phoneNumber: '9704227689',
  musicApp: 'YT Music',
  favouriteSong: 'Resham Firiri',
  assistantName: 'ROSHNI',
  aiGender: 'female',
  aiSetupCompleted: false,
  persona: 'Friendly',
  secretLevel: 'Friendly',
  language: 'Nepali + Hinglish',
  voiceName: 'Aoede',
  voiceEngine: 'Normal',
  voiceTier: 'ROSHNI Swift',
  activationSound: 'voice',
  autoSleep: 'Kabhi nahi',
  callAnnouncement: true,
  loudspeaker: true,
  drivingMode: false,
  edgeLightingEnabled: true,
  darkMode: false,
  batterySaver: false,
  wakeWordEnabled: true,
  autoMemory: true,
  chargerVoiceAlerts: true,
  batteryFullAlerts: true,
  lowBatteryAlerts: true,
  lowBatteryThreshold: 20,
  hourlyTimeAlerts: true,
  messageArrivalAlerts: true,
  connectivityAlerts: true,
  backgroundCompanionEnabled: true,
  homeOrbMode: 'siri',
  homeOrbImageUrl: '',
  homeOrbRingEnabled: true,
};

export const DEFAULT_RULES: RoshniRule[] = [
  {
    id: 'rule-1',
    text: 'Always understand Nepali intent even when typed or spoken in Hindi/Hinglish.',
    enabled: true,
    createdAt: '2026-11-12T08:00:00Z',
  },
  {
    id: 'rule-2',
    text: 'Stay active continuously until the user explicitly turns ROSHNI off.',
    enabled: true,
    createdAt: '2026-11-12T08:05:00Z',
  },
];

export const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: 'mem-1',
    title: 'Creator & Brand Identity',
    content: 'ROSHNI is created by BHARAT PUN MAGAR under the BHAPUMA brand. Support contact: 9704227689.',
    category: 'memory',
    createdAt: '2026-11-12T08:15:00Z',
  },
  {
    id: 'mem-2',
    title: 'Routine: Morning Creation Brief',
    content: 'Check Markets watchlist, summarize unread messages, and launch Website or Android Studio by voice.',
    category: 'routine',
    createdAt: '2026-11-12T08:30:00Z',
  },
];

export const DEFAULT_SMART_LOCKS: SmartLockDevice[] = [
  {
    id: 'lock-main',
    name: 'Main Entrance Lock',
    location: 'Ground Floor · Front Door',
    locked: true,
    battery: 94,
    autoLockSeconds: 30,
    guestPin: '482910',
    lastUpdated: 'Just now',
  },
  {
    id: 'lock-studio',
    name: 'BHAPUMA Studio Door',
    location: 'Workspace · Floor 2',
    locked: true,
    battery: 88,
    autoLockSeconds: 60,
    guestPin: '739104',
    lastUpdated: '10m ago',
  },
];

export const DEFAULT_THREE_SCENE: ThreeSceneSpec = {
  title: 'BHAPUMA Orbital Core',
  description: 'Multi-part PBR robotic core with brushed titanium rings and amber energy beacon.',
  background: '#0f172a',
  groundColor: '#1e293b',
  parts: [
    {
      id: 'pedestal-base',
      name: 'Base Plinth',
      shape: 'cylinder',
      position: [0, 0.25, 0],
      rotation: [0, 0, 0],
      scale: [2.4, 0.5, 2.4],
      color: '#334155',
      roughness: 0.72,
      metalness: 0.45,
    },
    {
      id: 'pedestal-collar',
      name: 'Collar Ring',
      shape: 'torus',
      position: [0, 0.55, 0],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.3, 1.3, 0.6],
      color: '#38bdf8',
      roughness: 0.25,
      metalness: 0.85,
      emissive: '#0284c7',
      emissiveIntensity: 0.4,
    },
    {
      id: 'core-sphere',
      name: 'Quantum Sphere',
      shape: 'sphere',
      position: [0, 1.85, 0],
      rotation: [0, 0, 0],
      scale: [0.85, 0.85, 0.85],
      color: '#f59e0b',
      roughness: 0.2,
      metalness: 0.9,
      emissive: '#f59e0b',
      emissiveIntensity: 0.5,
      spinSpeed: 0.6,
    },
    {
      id: 'orbit-ring-a',
      name: 'Outer Gimbal A',
      shape: 'torus',
      position: [0, 1.85, 0],
      rotation: [0.6, 0.3, 0],
      scale: [1.55, 1.55, 0.35],
      color: '#e2e8f0',
      roughness: 0.18,
      metalness: 0.92,
      spinSpeed: 0.9,
    },
    {
      id: 'orbit-ring-b',
      name: 'Outer Gimbal B',
      shape: 'torus',
      position: [0, 1.85, 0],
      rotation: [-0.7, 0.8, 0.4],
      scale: [1.9, 1.9, 0.3],
      color: '#60a5fa',
      roughness: 0.28,
      metalness: 0.85,
      spinSpeed: -0.7,
    },
    {
      id: 'spire-top',
      name: 'Sensor Beacon',
      shape: 'octahedron',
      position: [0, 3.2, 0],
      rotation: [0, 0, 0],
      scale: [0.35, 0.55, 0.35],
      color: '#38bdf8',
      roughness: 0.15,
      metalness: 0.9,
      emissive: '#38bdf8',
      emissiveIntensity: 0.7,
      spinSpeed: 1.4,
    },
  ],
};

export const DEFAULT_PLAYABLE_GAME_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, sans-serif; }
  body { background: #0b1120; color: #f8fafc; overflow: hidden; display: flex; flex-direction: column; height: 100vh; }
  .hud { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; background: rgba(15, 23, 42, 0.9); border-bottom: 1px solid rgba(56, 189, 248, 0.25); }
  .stat { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .stat span { color: #38bdf8; }
  canvas { flex: 1; width: 100%; display: block; background: radial-gradient(circle at 50% 35%, #172554, #090d16); }
  .controls { display: flex; justify-content: center; gap: 12px; padding: 10px; background: #0f172a; }
  button { background: #2563eb; color: #fff; border: none; border-radius: 10px; padding: 10px 18px; font-weight: 600; cursor: pointer; font-size: 14px; }
  button:active { transform: scale(0.96); }
  .overlay { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: rgba(9, 13, 22, 0.84); gap: 14px; text-align: center; padding: 20px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
  <div class="hud">
    <div class="stat">SCORE: <span id="score">0</span></div>
    <div class="stat">SHIELD: <span id="hp">3</span></div>
    <button id="restartBtn" style="padding:6px 12px;font-size:12px;">Restart</button>
  </div>
  <canvas id="game"></canvas>
  <div class="controls">
    <button id="leftBtn">Left</button>
    <button id="fireBtn">Fire</button>
    <button id="rightBtn">Right</button>
  </div>
  <div id="startOverlay" class="overlay">
    <h1 style="font-size:24px;">ROSHNI Star Defender</h1>
    <p style="color:#94a3b8;font-size:14px;">Arrow Keys / A-D to move, Space to fire, or tap buttons below.</p>
    <button id="startBtn">Start Game</button>
  </div>
<script>
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const hpEl = document.getElementById('hp');
  const startOverlay = document.getElementById('startOverlay');

  let W = 400, H = 400;
  function resize() {
    W = canvas.width = canvas.clientWidth || 400;
    H = canvas.height = canvas.clientHeight || 360;
  }
  window.addEventListener('resize', resize);
  resize();

  let running = false, score = 0, hp = 3;
  let player = { x: W / 2, w: 36, speed: 320 };
  let bullets = [], meteors = [], keys = {};
  let spawnTimer = 0, last = performance.now();

  function reset() {
    score = 0; hp = 3;
    player.x = W / 2;
    bullets = []; meteors = [];
    scoreEl.textContent = '0';
    hpEl.textContent = '3';
    running = true;
    startOverlay.classList.add('hidden');
  }

  document.getElementById('startBtn').onclick = reset;
  document.getElementById('restartBtn').onclick = reset;

  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space' && running) fire();
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });

  const leftBtn = document.getElementById('leftBtn');
  const rightBtn = document.getElementById('rightBtn');
  leftBtn.onpointerdown = () => keys['ArrowLeft'] = true;
  leftBtn.onpointerup = leftBtn.onpointerleave = () => keys['ArrowLeft'] = false;
  rightBtn.onpointerdown = () => keys['ArrowRight'] = true;
  rightBtn.onpointerup = rightBtn.onpointerleave = () => keys['ArrowRight'] = false;
  document.getElementById('fireBtn').onclick = () => running && fire();

  function fire() {
    bullets.push({ x: player.x, y: H - 46, vy: -460 });
  }

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.clearRect(0, 0, W, H);

    if (running) {
      if (keys['ArrowLeft'] || keys['KeyA']) player.x -= player.speed * dt;
      if (keys['ArrowRight'] || keys['KeyD']) player.x += player.speed * dt;
      player.x = Math.max(24, Math.min(W - 24, player.x));

      spawnTimer += dt;
      if (spawnTimer > 0.75) {
        spawnTimer = 0;
        meteors.push({ x: 24 + Math.random() * (W - 48), y: -20, r: 14 + Math.random() * 10, vy: 110 + Math.random() * 90 });
      }

      bullets.forEach(b => b.y += b.vy * dt);
      bullets = bullets.filter(b => b.y > -10);

      meteors.forEach(m => m.y += m.vy * dt);
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        let hit = false;
        for (let j = bullets.length - 1; j >= 0; j--) {
          const b = bullets[j];
          if (Math.hypot(m.x - b.x, m.y - b.y) < m.r + 6) {
            bullets.splice(j, 1);
            meteors.splice(i, 1);
            score += 10;
            scoreEl.textContent = String(score);
            hit = true;
            break;
          }
        }
        if (!hit && m.y > H - 30) {
          meteors.splice(i, 1);
          hp -= 1;
          hpEl.textContent = String(Math.max(0, hp));
          if (hp <= 0) {
            running = false;
            startOverlay.querySelector('h1').textContent = 'Game Over — Score: ' + score;
            startOverlay.classList.remove('hidden');
          }
        }
      }
    }

    // Draw ship
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(player.x, H - 46);
    ctx.lineTo(player.x - 18, H - 16);
    ctx.lineTo(player.x + 18, H - 16);
    ctx.closePath();
    ctx.fill();

    // Draw bullets
    ctx.fillStyle = '#fbbf24';
    bullets.forEach(b => ctx.fillRect(b.x - 2, b.y - 8, 4, 14));

    // Draw meteors
    ctx.fillStyle = '#f43f5e';
    meteors.forEach(m => {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    });

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
</script>
</body>
</html>`;
