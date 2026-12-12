import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Whether the OS is set to reduce motion ("Remove animations" on Android).
 * Follows the setting live, like the web hook.
 */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setReduced(Boolean(v)); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => setReduced(Boolean(v)));
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduced;
}

export default usePrefersReducedMotion;
