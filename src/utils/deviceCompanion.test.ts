import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectChargingTransition,
  formatChargerConnectedSpeech,
  formatChargerDisconnectedSpeech,
  formatHourlyTimeSpeech,
  formatLowBatterySpeech,
  formatPlatformMessageSpeech,
  getLowBatteryAlertBucket,
  shouldTriggerHourlyChime,
} from './deviceCompanion';

test('charger connect/disconnect and low-battery messages speak exact English sentences with battery percentage', () => {
  assert.equal(formatChargerConnectedSpeech(78.4), 'Charger connected. Battery is at 78 percent.');
  assert.equal(formatChargerDisconnectedSpeech(82), 'Charger disconnected. Battery is at 82 percent.');
  assert.equal(
    formatLowBatterySpeech(15),
    'Battery is low, 15 percent remaining. Please connect the charger.'
  );
  assert.equal(detectChargingTransition(null, true), null);
  assert.equal(detectChargingTransition(false, true), 'connected');
  assert.equal(detectChargingTransition(true, false), 'disconnected');
  assert.equal(detectChargingTransition(true, true), null);
});

test('low battery bucket triggers cleanly while unplugged and stays silent while charging', () => {
  assert.equal(getLowBatteryAlertBucket(true, 10, 20), null);
  assert.equal(getLowBatteryAlertBucket(false, 25, 20), null);
  assert.equal(getLowBatteryAlertBucket(false, 20, 20), 20);
  assert.equal(getLowBatteryAlertBucket(false, 14, 20), 15);
  assert.equal(getLowBatteryAlertBucket(false, 9, 20), 10);
  assert.equal(getLowBatteryAlertBucket(false, 4, 20), 5);
});

test('hourly chime speaks 1 o clock / 2 o clock accurately once per hour', () => {
  const onePm = new Date(2026, 10, 18, 13, 0, 5);
  const twoAm = new Date(2026, 10, 18, 2, 0, 0);
  const notTop = new Date(2026, 10, 18, 14, 7, 0);

  assert.equal(formatHourlyTimeSpeech(onePm), "It is 1 o'clock.");
  assert.equal(formatHourlyTimeSpeech(twoAm), "It is 2 o'clock.");

  const first = shouldTriggerHourlyChime(onePm, null);
  assert.equal(first.trigger, true);
  assert.equal(first.message, "It is 1 o'clock.");

  const repeat = shouldTriggerHourlyChime(onePm, first.hourKey);
  assert.equal(repeat.trigger, false);

  const offHour = shouldTriggerHourlyChime(notTop, null);
  assert.equal(offHour.trigger, false);
});

test('cross-platform message arrival formatter speaks clear English alerts', () => {
  assert.equal(formatPlatformMessageSpeech('WhatsApp'), 'New message arrived on WhatsApp.');
  assert.equal(formatPlatformMessageSpeech(''), 'New message arrived.');
});
