import { useCallback, useState } from 'react';
import { NativeModules } from 'react-native';

/**
 * Voice search with the web hook's surface (hooks/useVoiceSearch.js):
 * `{ isListening, transcript, error, isSupported, toggleListening, setError }`.
 * The phone's own speech prompt does the listening (VoiceModule.kt); the
 * result arrives through `onResult(text)`.
 */
export function useVoiceSearch({ onResult, onError } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);
  const Voice = NativeModules.Voice;

  const startListening = useCallback(async () => {
    if (!Voice?.listen) {
      const msg = 'Voice search is not available on this phone';
      setError(msg);
      onError?.(msg);
      return;
    }
    setError(null);
    setIsListening(true);
    try {
      const text = await Voice.listen('Search PLE');
      if (text) {
        setTranscript(text);
        onResult?.(text);
      }
    } catch (e) {
      const msg = e?.message || 'Could not hear that — try again';
      setError(msg);
      onError?.(msg);
    } finally {
      setIsListening(false);
    }
  }, [Voice, onResult, onError]);

  const toggleListening = useCallback(() => {
    if (!isListening) startListening();
  }, [isListening, startListening]);

  return {
    isListening,
    transcript,
    error,
    isSupported: Boolean(Voice?.listen),
    startListening,
    stopListening: () => {},
    toggleListening,
    setError,
  };
}

export default useVoiceSearch;
