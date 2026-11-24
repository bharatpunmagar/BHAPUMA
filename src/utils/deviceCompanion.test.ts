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
  getBundledHumanVoiceAssetUrl,
  getCoreOfflineEnglishPhrases,
  getLowBatteryAlertBucket,
  pickBestOfflineEnglishVoice,
  shouldTriggerBatteryFull,
  shouldTriggerHourlyChime,
  splitSpeechClauses,
  toNepaliNumberWord,
} from './deviceCompanion';

test('Nepali numeral helper remains compatible while companion alerts speak English', () => {
  assert.equal(toNepaliNumberWord(0), 'शून्य');
  assert.equal(toNepaliNumberWord(12), 'बाह्र');
  assert.equal(toNepaliNumberWord(100), 'सय');
});

test('charger, full battery, low battery, and connectivity alerts produce clear natural English sentences', () => {
  assert.equal(
    formatChargerConnectedSpeech(78.4),
    'Charger connected. Battery is at 78 percent.'
  );
  assert.equal(formatChargerConnectedSpeech(100), 'Battery is fully charged.');
  assert.equal(formatBatteryFullSpeech(), 'Battery is fully charged.');
  assert.equal(
    formatChargerDisconnectedSpeech(82),
    'Charger disconnected. Battery is at 82 percent.'
  );
  assert.equal(
    formatLowBatterySpeech(15),
    'Battery is low, 15 percent remaining. Please connect your charger.'
  );
  assert.equal(formatInternetConnectedSpeech(), 'Internet connected.');
  assert.equal(formatInternetDisconnectedSpeech(), 'Internet disconnected.');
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

test('hourly clock chime speaks natural English ("It is 1 o\'clock.", "It is 2 o\'clock.") once per hour', () => {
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

test('cross-platform message arrival formatter speaks clean English alerts', () => {
  assert.equal(formatPlatformMessageSpeech('WhatsApp'), 'New message received on WhatsApp.');
  assert.equal(formatPlatformMessageSpeech('Messenger'), 'New message received on Messenger.');
  assert.equal(formatPlatformMessageSpeech(''), 'New message received.');
});

test('speech clause splitter, bundled human English WAV lookup, and English TTS voice picker work offline', () => {
  const clauses = splitSpeechClauses('Charger connected. Battery is at 80 percent.');
  assert.equal(clauses.length, 2);
  assert.equal(clauses[0].text, 'Charger connected.');
  assert.equal(clauses[0].pauseAfterMs, 250);
  assert.equal(clauses[1].text, 'Battery is at 80 percent.');
  assert.equal(clauses[1].pauseAfterMs, 0);

  const chosen = pickBestOfflineEnglishVoice(
    [
      { name: 'eSpeak English', lang: 'en-US', localService: true },
      { name: 'Google US English Natural', lang: 'en-US', localService: true },
      { name: 'Hindi Voice', lang: 'hi-IN', localService: true },
    ],
    'female'
  );
  assert.equal(chosen?.name, 'Google US English Natural');

  assert.equal(getBundledHumanVoiceAssetUrl("It is 1 o'clock."), '/assets/voice/clock_1_en.wav');
  assert.equal(getBundledHumanVoiceAssetUrl("It is 12 o'clock."), '/assets/voice/clock_12_en.wav');
  assert.equal(getBundledHumanVoiceAssetUrl('Battery is fully charged.'), '/assets/voice/battery_full_en.wav');
  assert.equal(getBundledHumanVoiceAssetUrl('Internet connected.'), '/assets/voice/net_on_en.wav');
  assert.equal(getBundledHumanVoiceAssetUrl('Internet disconnected.'), '/assets/voice/net_off_en.wav');
  assert.equal(getBundledHumanVoiceAssetUrl('New message received.'), '/assets/voice/new_msg_en.wav');
  assert.equal(
    getBundledHumanVoiceAssetUrl('Hello, I am BHAPUMA AI, ready to help you.', 'female'),
    '/assets/voice/welcome_en.wav'
  );
  assert.equal(
    getBundledHumanVoiceAssetUrl('Hello, I am BHAPUMA AI, ready to help you.', 'male'),
    '/assets/voice/welcome_male_en.wav'
  );

  const corePhrases = getCoreOfflineEnglishPhrases();
  assert.equal(corePhrases.includes("It is 1 o'clock."), true);
  assert.equal(corePhrases.includes("It is 12 o'clock."), true);
  assert.equal(corePhrases.includes('Battery is fully charged.'), true);
  assert.equal(corePhrases.includes('Internet connected.'), true);
  assert.equal(corePhrases.includes('Internet disconnected.'), true);
  assert.equal(corePhrases.includes('New message received.'), true);
});

