export type StudioId =
  | 'android-builder'
  | 'website-builder'
  | 'maps-explorer'
  | 'game-creator'
  | 'three-studio'
  | 'xr-studio'
  | 'image-generator'
  | 'video-creator'
  | 'music-creator'
  | 'tts-studio'
  | 'voice-assistant'
  | 'code-generator'
  | 'design-studio'
  | 'database-builder'
  | 'smart-lock'
  | 'file-analyzer'
  | 'workspace-tools'
  | 'research-assistant';

export type CoreViewId =
  | 'home'
  | 'scan'
  | 'yaadein'
  | 'chat'
  | 'studio-hub'
  | 'roshni-home'
  | 'markets'
  | 'documents'
  | 'terminal'
  | 'browser'
  | 'rules'
  | 'settings'
  | 'pc-link'
  | 'license'
  | 'admin'
  | StudioId;

export type AssistantRunState = 'idle' | 'listening' | 'active' | 'thinking' | 'speaking';

export type HomeOrbMode = 'siri' | 'apk-logo' | 'official-logo' | 'gallery';

export interface StudioMeta {
  id: StudioId;
  number: number;
  title: string;
  shortTitle: string;
  category: 'Apps & Web' | '3D & Games' | 'Media & Audio' | 'Code & Data' | 'Productivity & IoT';
  description: string;
  voiceExample: string;
  modeTag: 'Live AI' | 'Interactive Preview' | 'Preview Mode' | 'Local Engine';
}

export interface RoshniRule {
  id: string;
  text: string;
  enabled: boolean;
  createdAt: string;
}

export interface MemoryItem {
  id: string;
  title: string;
  content: string;
  category: 'memory' | 'journal' | 'routine';
  createdAt: string;
}

export interface SavedCreation {
  id: string;
  studioId: StudioId;
  title: string;
  prompt: string;
  payload: unknown;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  detectedStudioId?: StudioId;
  detectedPrompt?: string;
  attachmentName?: string;
  audioUrl?: string;
}

export interface RoshniSettings {
  userName: string;
  gender: 'Ladka' | 'Ladki';
  phoneNumber: string;
  musicApp: 'YT Music' | 'Spotify' | 'YouTube';
  favouriteSong: string;
  assistantName: string;
  aiGender?: 'female' | 'male';
  aiSetupCompleted?: boolean;
  persona: 'Friendly' | 'Romantic' | 'Venom' | 'Professional';
  secretLevel: 'Friendly' | 'Romantic' | 'Intense (18+)';
  language: 'Nepali + Hinglish' | 'Hinglish' | 'Hindi' | 'English';
  voiceName: 'Aoede' | 'Kore' | 'Leda' | 'Zephyr' | 'Puck' | 'Fenrir' | 'Charon';
  voiceEngine: 'Normal' | 'Advanced Agentic';
  voiceTier: 'ROSHNI Swift' | 'ROSHNI Soul' | 'ROSHNI Mind';
  activationSound?: 'voice' | 'premium' | 'off';
  autoSleep: 'Kabhi nahi' | '5 min' | '10 min' | '20 min' | '45 min';
  callAnnouncement: boolean;
  loudspeaker: boolean;
  drivingMode: boolean;
  edgeLightingEnabled: boolean;
  darkMode: boolean;
  batterySaver: boolean;
  wakeWordEnabled: boolean;
  autoMemory: boolean;
  chargerVoiceAlerts?: boolean;
  batteryFullAlerts?: boolean;
  lowBatteryAlerts?: boolean;
  lowBatteryThreshold?: number;
  hourlyTimeAlerts?: boolean;
  messageArrivalAlerts?: boolean;
  connectivityAlerts?: boolean;
  backgroundCompanionEnabled?: boolean;
  homeOrbMode?: HomeOrbMode;
  homeOrbImageUrl?: string;
  homeOrbRingEnabled?: boolean;
}

export interface ThreePartSpec {
  id: string;
  name: string;
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'capsule' | 'octahedron' | 'ring';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
  spinSpeed?: number;
}

export interface ThreeSceneSpec {
  title: string;
  description: string;
  background: string;
  groundColor: string;
  parts: ThreePartSpec[];
}

export interface DbColumn {
  name: string;
  type: 'SERIAL' | 'INTEGER' | 'TEXT' | 'BOOLEAN' | 'TIMESTAMP' | 'NUMERIC';
  primaryKey?: boolean;
  nullable?: boolean;
}

export interface DbTable {
  name: string;
  columns: DbColumn[];
  rows: Record<string, string | number | boolean>[];
}

export interface SmartLockDevice {
  id: string;
  name: string;
  location: string;
  locked: boolean;
  battery: number;
  autoLockSeconds: number;
  guestPin: string;
  lastUpdated: string;
}

export interface SmartLockLog {
  id: string;
  deviceName: string;
  action: string;
  source: 'Voice' | 'Dashboard' | 'Auto-Lock';
  timestamp: string;
}
