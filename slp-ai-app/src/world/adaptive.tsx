import { useState } from 'react';
import { PerformanceMonitor } from '@react-three/drei';

// Adaptive resolution: start sharp, and lower the pixel ratio when the device
// can't keep the frame rate (an older phone, battery saver), raise it again
// when it recovers. The scene stays smooth instead of stuttering.
const MAX_DPR = 2;
const MIN_DPR = 0.85;

export function useAdaptiveDpr() {
  const start = typeof window === 'undefined' ? 1 : Math.min(MAX_DPR, window.devicePixelRatio || 1);
  const [dpr, setDpr] = useState(start);
  const monitor = (
    <PerformanceMonitor
      // factor 0..1 moves down on low fps and up on high fps
      onChange={({ factor }) => setDpr(Math.round((MIN_DPR + (start - MIN_DPR) * factor) * 20) / 20)}
      onFallback={() => setDpr(MIN_DPR)}
      flipflops={4}
    />
  );
  return { dpr, monitor };
}
