import { useEffect, useRef, useState } from 'react';
import { Code2, Download, Smartphone } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';

interface AndroidFile {
  path: string;
  language: string;
  content: string;
}

interface AndroidPayload {
  appName: string;
  packageName: string;
  summary: string;
  files: AndroidFile[];
  previewHtml: string;
}

const DEFAULT_ANDROID: AndroidPayload = {
  appName: 'BHAPUMA Expense Tracker',
  packageName: 'com.bhapuma.roshni.expense',
  summary: 'Material 3 Jetpack Compose Android application with interactive transaction logging.',
  files: [
    {
      path: 'app/src/main/java/com/bhapuma/roshni/MainActivity.kt',
      language: 'kotlin',
      content: `package com.bhapuma.roshni.expense

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent { MaterialTheme { ExpenseScreen() } }
  }
}

@Composable
fun ExpenseScreen() {
  var total by remember { mutableStateOf(1250) }
  Column(Modifier.fillMaxSize().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
    Text("BHAPUMA Expense Tracker", style = MaterialTheme.typography.headlineSmall)
    Card { Text("Total Spent: NPR $total", Modifier.padding(16.dp)) }
    Button(onClick = { total += 250 }) { Text("+ Add NPR 250") }
  }
}`,
    },
    {
      path: 'app/src/main/AndroidManifest.xml',
      language: 'xml',
      content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:label="BHAPUMA Expense Tracker" android:theme="@style/Theme.Material3.DayNight.NoActionBar">
    <activity android:name=".MainActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>`,
    },
  ],
  previewHtml: `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#f1f5f9;padding:18px;color:#0f172a;">
    <div style="font-weight:700;font-size:18px;margin-bottom:12px;">BHAPUMA Expense Tracker</div>
    <div style="background:#fff;border-radius:16px;padding:16px;box-shadow:0 4px 12px rgba(0,0,0,.06);margin-bottom:14px;">
      <div style="font-size:12px;color:#64748b;">Monthly Balance</div>
      <div id="amt" style="font-size:26px;font-weight:800;color:#2563eb;margin-top:4px;">NPR 1,250</div>
    </div>
    <button onclick="addExp(250)" style="width:100%;padding:12px;border:0;border-radius:12px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ Add NPR 250 Expense</button>
    <ul id="log" style="margin-top:14px;padding-left:18px;font-size:13px;color:#334155;"><li>Coffee & Snacks — NPR 250</li><li>Metro Pass — NPR 1,000</li></ul>
    <script>let t=1250;function addExp(v){t+=v;document.getElementById('amt').textContent='NPR '+t.toLocaleString();const li=document.createElement('li');li.textContent='Quick Expense — NPR '+v;document.getElementById('log').prepend(li);}</script>
  </body></html>`,
};

export function AndroidBuilderStudio({
  meta,
  initialPrompt,
  initialPayload,
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  initialPrompt?: string;
  initialPayload?: unknown;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [data, setData] = useState<AndroidPayload>(() =>
    initialPayload ? (initialPayload as AndroidPayload) : DEFAULT_ANDROID
  );
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const result = await callStudioApi<AndroidPayload>('android-builder', q);
      if (result && result.files?.length) {
        setData(result);
        setActiveFileIdx(0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to build Android project');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      handleGenerate(initialPrompt);
    }
  }, [initialPrompt]);

  const currentFile = data.files[activeFileIdx] ?? data.files[0];

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: data.appName,
          prompt: prompt || data.appName,
          payload: data,
        })
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Interactive Phone Preview */}
        <div className="lg:col-span-5 neu-card rounded-3xl p-4 flex flex-col items-center">
          <div className="w-full flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Smartphone className="w-4 h-4 text-blue-600" />
              <span>{data.appName}</span>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === 'preview' ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                Phone UI
              </button>
              <button
                type="button"
                onClick={() => setTab('code')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer lg:hidden ${
                  tab === 'code' ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                Kotlin
              </button>
            </div>
          </div>

          <div
            className={`${tab === 'preview' ? 'block' : 'hidden lg:block'} w-[290px] h-[520px] rounded-[34px] p-2.5 bg-slate-900 shadow-2xl border-4 border-slate-700`}
          >
            <div className="w-20 h-4 bg-slate-800 rounded-full mx-auto mb-2" />
            <iframe
              title="Android App Interactive Simulation"
              srcDoc={data.previewHtml}
              sandbox="allow-scripts"
              className="w-full h-[462px] rounded-[24px] bg-white border-0"
            />
          </div>
        </div>

        {/* Right: Generated Kotlin & XML Files */}
        <div
          className={`${tab === 'code' ? 'block' : 'hidden lg:block'} lg:col-span-7 neu-card rounded-3xl p-4 space-y-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Code2 className="w-4 h-4 text-blue-600" />
                Android Project Source
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">{data.packageName}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const bundle = data.files.map((f) => `// ===== ${f.path} =====\n${f.content}`).join('\n\n');
                downloadTextFile(`${data.appName.toLowerCase().replace(/\s+/g, '-')}-android.txt`, bundle);
              }}
              className="neu-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Kotlin Bundle
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {data.files.map((f, idx) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setActiveFileIdx(idx)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                  idx === activeFileIdx
                    ? 'neu-btn-blue'
                    : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                {f.path.split('/').pop()}
              </button>
            ))}
          </div>

          {currentFile && (
            <pre className="neu-inset rounded-2xl p-4 text-xs overflow-x-auto max-h-[420px] text-slate-900 dark:text-slate-100">
              <code>{currentFile.content}</code>
            </pre>
          )}
        </div>
      </div>
    </StudioShell>
  );
}
