import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectChargingTransition,
  detectConnectivityTransition,
  formatBatteryFullSpeech,
  formatChargerConnectedSpeech,
  formatChargerDisconnectedSpeech,
  formatHourlyTimeSpeech,
  formatInternetConnectedSpeech,
  formatInternetDisconnectedSpeech,
  formatLowBatterySpeech,
  formatPlatformMessageSpeech,
  getCoreOfflineNepaliPhrases,
  getLowBatteryAlertBucket,
  pickBestOfflineNepaliVoice,
  shouldTriggerBatteryFull,
  shouldTriggerHourlyChime,
  splitSpeechClauses,
  toNepaliNumberWord,
} from './deviceCompanion';

test('Nepali numeral converter formats hours and battery percentages in Devanagari words', () => {
  assert.equal(toNepaliNumberWord(0), 'शून्य');
  assert.equal(toNepaliNumberWord(1), 'एक');
  assert.equal(toNepaliNumberWord(2), 'दुई');
  assert.equal(toNepaliNumberWord(12), 'बाह्र');
  assert.equal(toNepaliNumberWord(15), 'पन्ध्र');
  assert.equal(toNepaliNumberWord(82), 'बयासी');
  assert.equal(toNepaliNumberWord(100), 'सय');
});

test('charger, full battery, low battery, and connectivity alerts produce natural conversational Nepali sentences', () => {
  assert.equal(
    formatChargerConnectedSpeech(78.4),
    'मोबाइल चार्ज हुँदैछ। अहिले ब्याट्री अठहत्तर प्रतिशत छ।'
  );
  assert.equal(formatChargerConnectedSpeech(100), 'मोबाइलको चार्ज पूरा भयो।');
  assert.equal(formatBatteryFullSpeech(), 'मोबाइलको चार्ज पूरा भयो।');
  assert.equal(
    formatChargerDisconnectedSpeech(82),
    'चार्जर निकालियो। अहिले ब्याट्री बयासी प्रतिशत छ।'
  );
  assert.equal(
    formatLowBatterySpeech(15),
    'मोबाइलको ब्याट्री कम भयो, पन्ध्र प्रतिशत मात्र बाँकी छ। कृपया चार्जर जोड्नुहोला।'
  );
  assert.equal(formatInternetConnectedSpeech(), 'इन्टरनेट जडान भयो।');
  assert.equal(formatInternetDisconnectedSpeech(), 'इन्टरनेट जडान छैन।');
});

test('battery charging, full-charge one-shot, and connectivity transitions prevent false or duplicate announcements', () => {
  assert.equal(detectChargingTransition(null, true), null);
  assert.equal(detectChargingTransition(false, true), 'connected');
  assert.equal(detectChargingTransition(true, false), 'disconnected');
  assert.equal(detectChargingTransition(true, true), null);

  assert.equal(
    shouldTriggerBatteryFull({
      prevCharging: true,
      prevPercent: 99,
      nextCharging: true,
      nextPercent: 100,
      alreadyAnnouncedFull: false,
    }),
    true
  );
  // Already announced in this charge cycle -> must stay silent
  assert.equal(
    shouldTriggerBatteryFull({
      prevCharging: true,
      prevPercent: 100,
      nextCharging: true,
      nextPercent: 100,
      alreadyAnnouncedFull: true,
    }),
    false
  );
  // Never announce false battery full while unplugged
  assert.equal(
    shouldTriggerBatteryFull({
      prevCharging: false,
      prevPercent: 100,
      nextCharging: false,
      nextPercent: 100,
      alreadyAnnouncedFull: false,
    }),
    false
  );

  assert.equal(detectConnectivityTransition(null, true), null);
  assert.equal(detectConnectivityTransition(true, true), null);
  assert.equal(detectConnectivityTransition(false, true), 'connected');
  assert.equal(detectConnectivityTransition(true, false), 'disconnected');
});

test('low battery bucket triggers cleanly while unplugged and stays silent while charging', () => {
  assert.equal(getLowBatteryAlertBucket(true, 10, 20), null);
  assert.equal(getLowBatteryAlertBucket(false, 25, 20), null);
  assert.equal(getLowBatteryAlertBucket(false, 20, 20), 20);
  assert.equal(getLowBatteryAlertBucket(false, 14, 20), 15);
  assert.equal(getLowBatteryAlertBucket(false, 9, 20), 10);
  assert.equal(getLowBatteryAlertBucket(false, 4, 20), 5);
});

test('hourly clock chime speaks natural Nepali ("एक बज्यो।", "दुई बज्यो।") accurately once per hour', () => {
  const onePm = new Date(2026, 10, 18, 13, 0, 5);
  const twoAm = new Date(2026, 10, 18, 2, 0, 0);
  const notTop = new Date(2026, 10, 18, 14, 7, 0);

  assert.equal(formatHourlyTimeSpeech(onePm), 'एक बज्यो।');
  assert.equal(formatHourlyTimeSpeech(twoAm), 'दुई बज्यो।');

  const first = shouldTriggerHourlyChime(onePm, null);
  assert.equal(first.trigger, true);
  assert.equal(first.message, 'एक बज्यो।');

  const repeat = shouldTriggerHourlyChime(onePm, first.hourKey);
  assert.equal(repeat.trigger, false);

  const offHour = shouldTriggerHourlyChime(notTop, null);
  assert.equal(offHour.trigger, false);
});

test('cross-platform message arrival formatter speaks localized Nepali alerts', () => {
  assert.equal(formatPlatformMessageSpeech('WhatsApp'), 'व्हाट्सएपमा नयाँ सन्देश आएको छ।');
  assert.equal(formatPlatformMessageSpeech('Messenger'), 'मेसेन्जरमा नयाँ सन्देश आएको छ।');
  assert.equal(formatPlatformMessageSpeech(''), 'नयाँ सन्देश आएको छ।');
});

test('speech clause splitter & offline voice picker support natural pauses and local Nepali TTS preference', () => {
  const clauses = splitSpeechClauses('मोबाइल चार्ज हुँदैछ। अहिले ब्याट्री अस्सी प्रतिशत छ।');
  assert.equal(clauses.length, 2);
  assert.equal(clauses[0].text, 'मोबाइल चार्ज हुँदैछ।');
  assert.equal(clauses[0].pauseAfterMs, 250);
  assert.equal(clauses[1].text, 'अहिले ब्याट्री अस्सी प्रतिशत छ।');
  assert.equal(clauses[1].pauseAfterMs, 0);

  const chosen = pickBestOfflineNepaliVoice(
    [
      { name: 'eSpeak Nepali', lang: 'ne', localService: true },
      { name: 'Google Hindi', lang: 'hi-IN', localService: true },
      { name: 'Natural Nepali Hemkala', lang: 'ne-NP', localService: true },
      { name: 'Network English', lang: 'en-US', localService: false },
    ],
    'female'
  );
  assert.equal(chosen?.name, 'Natural Nepali Hemkala');

  const corePhrases = getCoreOfflineNepaliPhrases();
  assert.equal(corePhrases.includes('एक बज्यो।'), true);
  assert.equal(corePhrases.includes('मोबाइल चार्ज हुँदैछ।'), true);
  assert.equal(corePhrases.includes('मोबाइलको चार्ज पूरा भयो।'), true);
  assert.equal(corePhrases.includes('इन्टरनेट जडान भयो।'), true);
  assert.equal(corePhrases.includes('इन्टरनेट जडान छैन।'), true);
});
