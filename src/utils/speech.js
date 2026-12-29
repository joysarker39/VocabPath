/** Cross-platform TTS helper: native Android/iOS TextToSpeech via Capacitor, Web Speech API on web. */
import { Capacitor } from '@capacitor/core';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';

let cachedVoices = [];
let speechTimer = null;
let nativeSpeakSeq = 0;

function isNativePlatform() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function refreshVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const list = window.speechSynthesis.getVoices();
  if (list && list.length > 0) cachedVoices = list;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch {
    // ignore older Safari implementations
  }
}

export function isSpeechSupported() {
  if (isNativePlatform()) return true;
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakWord(text, lang = 'en-US', rate = 0.92, { onEnd } = {}) {
  if (!text) {
    onEnd?.();
    return false;
  }

  if (isNativePlatform()) {
    clearTimeout(speechTimer);
    const seq = ++nativeSpeakSeq;
    TextToSpeech.speak({
      text: String(text),
      lang,
      rate,
      pitch: 1.0,
      volume: 1.0,
      queueStrategy: QueueStrategy.Flush,
    })
      .then(() => {
        if (seq === nativeSpeakSeq) onEnd?.();
      })
      .catch(() => {
        // Fallback to en-US if a device lacks en-GB voice data
        if (lang !== 'en-US' && seq === nativeSpeakSeq) {
          TextToSpeech.speak({
            text: String(text),
            lang: 'en-US',
            rate,
            pitch: 1.0,
            volume: 1.0,
            queueStrategy: QueueStrategy.Flush,
          })
            .catch(() => {})
            .finally(() => {
              if (seq === nativeSpeakSeq) onEnd?.();
            });
        } else if (seq === nativeSpeakSeq) {
          onEnd?.();
        }
      });
    return true;
  }

  if (!isSpeechSupported()) {
    onEnd?.();
    return false;
  }
  try {
    clearTimeout(speechTimer);
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();
    synth.cancel();

    const startSpeech = () => {
      try {
        refreshVoices();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = rate;
        const voices = cachedVoices.length ? cachedVoices : synth.getVoices();
        const preferred =
          voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (preferred) utter.voice = preferred;
        if (onEnd) {
          utter.onend = () => onEnd();
          utter.onerror = () => onEnd();
        }
        synth.speak(utter);
      } catch {
        onEnd?.();
      }
    };

    // Short delay after cancel() avoids a Chrome/Android bug where synchronous speak() is silently dropped
    speechTimer = setTimeout(startSpeech, 25);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function stopSpeaking() {
  clearTimeout(speechTimer);
  nativeSpeakSeq += 1;
  if (isNativePlatform()) {
    TextToSpeech.stop().catch(() => {});
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
