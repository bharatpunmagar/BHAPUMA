import { useEffect, useRef, useState } from 'react';
import { Bluetooth, KeyRound, Lock, Unlock } from 'lucide-react';
import type { SavedCreation, SmartLockDevice, SmartLockLog, StudioMeta } from '../../types/roshni';
import { parseSmartLockCommand } from '../../utils/studioLogic';
import { StudioShell } from '../StudioShell';

export function SmartLockStudio({
  meta,
  devices,
  logs,
  onUpdateDevices,
  onAddLog,
  initialPrompt,
  onBack,
  onSaveCreation,
}: {
  meta: StudioMeta;
  devices: SmartLockDevice[];
  logs: SmartLockLog[];
  onUpdateDevices: (next: SmartLockDevice[]) => void;
  onAddLog: (entry: Omit<SmartLockLog, 'id' | 'timestamp'>) => void;
  initialPrompt?: string;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [bleStatus, setBleStatus] = useState<string>('Preview Simulation (Web Bluetooth ready to probe)');
  const autoRanRef = useRef(false);

  const applyCommand = (raw: string, source: 'Voice' | 'Dashboard' = 'Voice') => {
    const parsed = parseSmartLockCommand(raw);
    const next = devices.map((d, idx) => {
      if (parsed.targetHint && !d.name.toLowerCase().includes('studio') && parsed.targetHint.includes('studio')) {
        return d;
      }
      if (parsed.targetHint && idx > 0 && !parsed.targetHint.includes('studio') && !parsed.targetHint.includes('all')) {
        return d;
      }
      if (parsed.action === 'unlock') {
        onAddLog({ deviceName: d.name, action: 'Unlocked', source });
        return { ...d, locked: false, lastUpdated: 'Just now' };
      }
      if (parsed.action === 'lock') {
        onAddLog({ deviceName: d.name, action: 'Locked', source });
        return { ...d, locked: true, lastUpdated: 'Just now' };
      }
      if (parsed.action === 'generate_pin') {
        const pin = String(Math.floor(100000 + Math.random() * 899999));
        onAddLog({ deviceName: d.name, action: `Guest PIN rotated (${pin})`, source });
        return { ...d, guestPin: pin, lastUpdated: 'Just now' };
      }
      if (parsed.action === 'set_autolock' && parsed.seconds) {
        onAddLog({ deviceName: d.name, action: `Auto-lock set to ${parsed.seconds}s`, source });
        return { ...d, autoLockSeconds: parsed.seconds, lastUpdated: 'Just now' };
      }
      return d;
    });
    onUpdateDevices(next);
  };

  useEffect(() => {
    if (initialPrompt && !autoRanRef.current) {
      autoRanRef.current = true;
      applyCommand(initialPrompt, 'Voice');
    }
  }, [initialPrompt]);

  const checkBluetooth = async () => {
    const bt = (navigator as Navigator & { bluetooth?: { requestDevice?: (o: unknown) => Promise<unknown> } }).bluetooth;
    if (!bt?.requestDevice) {
      setBleStatus('Web Bluetooth API unavailable in this browser/sandbox — running Preview Simulation');
      return;
    }
    try {
      await bt.requestDevice({ acceptAllDevices: true });
      setBleStatus('Paired via Web Bluetooth');
    } catch {
      setBleStatus('Bluetooth scan cancelled or unsupported on current origin');
    }
  };

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={(override) => applyCommand((override ?? prompt) || 'unlock', 'Voice')}
      loading={false}
      error={null}
      onBack={onBack}
      notice={`Preview Mode: ${bleStatus}. Physical smart lock hardware requires a paired Web Bluetooth or Matter/Home Assistant bridge.`}
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: 'Smart Lock Snapshot',
          prompt: prompt || 'Smart Lock state',
          payload: devices,
        })
      }
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={checkBluetooth}
            className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Bluetooth className="w-4 h-4 text-blue-600" />
            Scan Web Bluetooth Locks
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {devices.map((dev) => (
            <div key={dev.id} className="neu-card rounded-3xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900 dark:text-white">{dev.name}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {dev.location} · Battery {dev.battery}% · Auto-lock {dev.autoLockSeconds}s
                  </p>
                </div>
                <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {dev.locked ? 'Locked' : 'Unlocked'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const toggled = devices.map((d) =>
                      d.id === dev.id ? { ...d, locked: !d.locked, lastUpdated: 'Just now' } : d
                    );
                    onUpdateDevices(toggled);
                    onAddLog({
                      deviceName: dev.name,
                      action: dev.locked ? 'Unlocked' : 'Locked',
                      source: 'Dashboard',
                    });
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                    dev.locked ? 'neu-btn-blue' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {dev.locked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  {dev.locked ? 'Unlock Door' : 'Lock Door'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const pin = String(Math.floor(100000 + Math.random() * 899999));
                    onUpdateDevices(
                      devices.map((d) => (d.id === dev.id ? { ...d, guestPin: pin } : d))
                    );
                    onAddLog({
                      deviceName: dev.name,
                      action: `Guest PIN rotated (${pin})`,
                      source: 'Dashboard',
                    });
                  }}
                  className="neu-pill px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  PIN: <span className="font-mono">{dev.guestPin}</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="neu-card rounded-3xl p-4 space-y-2">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">Lock Audit Log</h3>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500">No lock events recorded yet.</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="neu-inset rounded-xl px-3 py-2 text-xs flex justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-100">
                    {l.deviceName} · {l.action}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {l.source} · {l.timestamp}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </StudioShell>
  );
}
