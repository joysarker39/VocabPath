/** Web Speech API helper for pronouncing English vocabulary words reliably across browsers. */

let cachedVoices = [];
let speechTimer = null;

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
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakWord(text, lang = 'en-US', rate = 0.92, { onEnd } = {}) {
  if (!isSpeechSupported() || !text) {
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
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
