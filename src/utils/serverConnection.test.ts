import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBundledApkOrigin,
  normalizeServerBaseUrl,
  resolveApiUrl,
} from './serverConnection';

test('normalizeServerBaseUrl validates https and localhost URLs and rejects invalid schemes', () => {
  assert.deepEqual(normalizeServerBaseUrl(''), { ok: true, normalized: '' });
  assert.deepEqual(normalizeServerBaseUrl('https://bhapuma.example.com/'), {
    ok: true,
    normalized: 'https://bhapuma.example.com',
  });
  assert.deepEqual(normalizeServerBaseUrl('http://localhost:3000/'), {
    ok: true,
    normalized: 'http://localhost:3000',
  });
  assert.equal(normalizeServerBaseUrl('http://insecure.example.com').ok, false);
  assert.equal(normalizeServerBaseUrl('not-a-url').ok, false);
});

test('isBundledApkOrigin distinguishes APK localhost https bundle from dev server and regular web hosts', () => {
  assert.equal(
    isBundledApkOrigin({ protocol: 'https:', hostname: 'localhost', port: '' }),
    true
  );
  assert.equal(
    isBundledApkOrigin({ protocol: 'https:', hostname: 'bhapuma.app.local', port: '' }),
    true
  );
  assert.equal(
    isBundledApkOrigin({
      protocol: 'https:',
      hostname: 'gen-lang-client-0825023916.firebaseapp.com',
      port: '',
    }),
    true
  );
  assert.equal(
    isBundledApkOrigin({ protocol: 'http:', hostname: 'localhost', port: '3000' }),
    false
  );
  assert.equal(
    isBundledApkOrigin({
      protocol: 'https:',
      hostname: 'ais-pre-xo36l7wzd24nc4jl3auobi-414049238593.asia-northeast1.run.app',
      port: '',
    }),
    false
  );
});

test('resolveApiUrl routes APK local origin through configured hosted server URL when provided', () => {
  assert.equal(
    resolveApiUrl('/api/ai/tts', {
      locationLike: { protocol: 'http:', hostname: 'localhost', port: '3000' },
      customServerUrl: 'https://bhapuma.example.com',
    }),
    '/api/ai/tts'
  );
  assert.equal(
    resolveApiUrl('/api/ai/tts', {
      locationLike: { protocol: 'https:', hostname: 'localhost', port: '' },
      customServerUrl: 'https://bhapuma.example.com/',
    }),
    'https://bhapuma.example.com/api/ai/tts'
  );
  assert.equal(
    resolveApiUrl('/api/health', {
      locationLike: { protocol: 'https:', hostname: 'localhost', port: '' },
      customServerUrl: '',
    }),
    '/api/health'
  );
});
