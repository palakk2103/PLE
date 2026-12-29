import { useEffect, useState } from 'react';
import {
  DEFAULT_MASCOT_SHEET_SRC,
  MASCOT_EXPRESSIONS,
} from './mascotExpressions.js';

/**
 * Reusable single-expression mascot component.
 * Preserves the original mascot artwork without redesigning or animating facial features.
 */
export default function PLEMascot({
  expression = 'happy',
  sheetSrc = DEFAULT_MASCOT_SHEET_SRC,
  individualSrc,
  className = '',
}) {
  const [failed, setFailed] = useState(false);
  const spec = MASCOT_EXPRESSIONS[expression] || MASCOT_EXPRESSIONS.happy;

  useEffect(() => {
    setFailed(false);
  }, [sheetSrc, individualSrc]);

  if (failed) {
    return (
      <span className={`ple-vsplash__fallback ${className}`.trim()}>
        {spec.label}
      </span>
    );
  }

  if (individualSrc) {
    return (
      <img
        src={individualSrc}
        alt={`PLE mascot - ${spec.label}`}
        className={`ple-vsplash__mascot-img ${className}`.trim()}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <svg
      viewBox={spec.viewBox}
      className={`ple-vsplash__mascot-svg ${className}`.trim()}
      role="img"
      aria-label={`PLE mascot - ${spec.label}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <image
        href={sheetSrc}
        x="0"
        y="0"
        width="1536"
        height="1024"
        preserveAspectRatio="none"
        onError={() => setFailed(true)}
      />
    </svg>
  );
}
