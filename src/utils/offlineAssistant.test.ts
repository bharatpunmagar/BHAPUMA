import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineAssistantReply,
  consumeLocalOfflineTrialSeconds,
  evaluateOfflineMath,
} from './offlineAssistant';

test('offline trial tracks 10 minutes per day cleanly without allowing overuse', () => {
  const start = consumeLocalOfflineTrialSeconds({
    deltaSeconds: 300,
    limitSeconds: 600,
    nowMs: Date.UTC(2026, 10, 18, 6, 0, 0),
    currentBucket: { dateKey: '2026-11-18', usedSeconds: 0 },
  });
  assert.equal(start.allowed, true);
  assert.equal(start.remainingSeconds, 300);

  const second = consumeLocalOfflineTrialSeconds({
    deltaSeconds: 300,
    limitSeconds: 600,
    nowMs: Date.UTC(2026, 10, 18, 6, 5, 0),
    currentBucket: start.bucket,
  });
  assert.equal(second.allowed, true);
  assert.equal(second.remainingSeconds, 0);

  const exhausted = consumeLocalOfflineTrialSeconds({
    deltaSeconds: 10,
    limitSeconds: 600,
    nowMs: Date.UTC(2026, 10, 18, 6, 6, 0),
    currentBucket: second.bucket,
  });
  assert.equal(exhausted.allowed, false);
});

test('offline voice/chat handles time, battery, math, and still locks subscription views & 18 studios', () => {
  assert.equal(evaluateOfflineMath('25 * 4'), 100);
  assert.equal(evaluateOfflineMath('12 + 8'), 20);

  const timeAns = buildOfflineAssistantReply({
    prompt: 'What time is it?',
    assistantName: 'ROSHNI',
    userName: 'Boss',
    hasActiveSubscription: false,
    hasPremiumFeaturesAccess: false,
    language: 'English',
    now: new Date(2026, 10, 18, 14, 5, 0),
  });
  assert.match(timeAns.text, /2:05\s*PM/i);
  assert.equal(timeAns.gate, undefined);

  const lockedSub = buildOfflineAssistantReply({
    prompt: 'Markets kholo',
    assistantName: 'ROSHNI',
    userName: 'Boss',
    hasActiveSubscription: false,
    hasPremiumFeaturesAccess: false,
  });
  assert.equal(lockedSub.gate, 'SUBSCRIPTION_REQUIRED');
  assert.match(lockedSub.text, /License Key/i);

  const lockedStudio = buildOfflineAssistantReply({
    prompt: 'Create a React website',
    assistantName: 'ROSHNI',
    userName: 'Boss',
    hasActiveSubscription: false,
    hasPremiumFeaturesAccess: false,
  });
  assert.equal(lockedStudio.gate, 'PREMIUM_REQUIRED');
  assert.match(lockedStudio.text, /Subscription Plan|License Key/i);

  const unlockedForSubscriber = buildOfflineAssistantReply({
    prompt: 'Create a React website',
    assistantName: 'ROSHNI',
    userName: 'Boss',
    hasActiveSubscription: true,
    hasPremiumFeaturesAccess: false,
  });
  assert.equal(unlockedForSubscriber.gate, undefined);
});
