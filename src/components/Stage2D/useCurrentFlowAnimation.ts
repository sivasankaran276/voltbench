import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { SimulationResult } from '../../engine';
import { evalCubicBezier, evalPolyline } from './breadboardGeometry';
import type { CubicBezierSegment, Point2D } from './breadboardGeometry';

export type CurrentFlowMode = 'conventional' | 'electron';

export interface FlowTrack {
  id: string;
  currentSourceId?: string;
  currentSign?: 1 | -1;
  dotCount: number;
  bezier?: CubicBezierSegment;
  polyline?: readonly Point2D[];
}

interface DotHandle {
  trackIdx: number;
  offset: number; // 0..1 base slot
  glowEl: SVGCircleElement;
  coreEl: SVGCircleElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Animates current-flow charge dots at 60fps directly via SVG DOM mutations inside
 * requestAnimationFrame — zero React re-renders per frame.
 *
 * Speed scales smoothly with live MNA branch current magnitude |I|, and direction
 * follows Conventional (+ -> -) or Electron (- -> +) flow.
 */
export function useCurrentFlowAnimation(
  containerRef: RefObject<SVGGElement | null>,
  tracks: readonly FlowTrack[],
  latestResultRef: RefObject<SimulationResult | null>,
  enabled: boolean,
  isRunning: boolean,
  flowMode: CurrentFlowMode,
) {
  const isRunningRef = useRef(isRunning);
  const flowModeRef = useRef(flowMode);

  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  useEffect(() => {
    flowModeRef.current = flowMode;
  }, [flowMode]);

  useEffect(() => {
    const group = containerRef.current;
    if (!group) return;

    // Clear previous dot nodes
    while (group.firstChild) {
      group.removeChild(group.firstChild);
    }

    if (!enabled || tracks.length === 0) return;

    const phases = new Float64Array(tracks.length);
    const handles: DotHandle[] = [];

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      const count = Math.max(1, track.dotCount);
      for (let d = 0; d < count; d++) {
        const glowEl = document.createElementNS(SVG_NS, 'circle');
        glowEl.setAttribute('r', '5.5');
        glowEl.setAttribute('opacity', '0');
        glowEl.setAttribute('pointer-events', 'none');

        const coreEl = document.createElementNS(SVG_NS, 'circle');
        coreEl.setAttribute('r', '2.4');
        coreEl.setAttribute('opacity', '0');
        coreEl.setAttribute('pointer-events', 'none');

        group.appendChild(glowEl);
        group.appendChild(coreEl);

        handles.push({
          trackIdx: i,
          offset: d / count,
          glowEl,
          coreEl,
        });
      }
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(Math.max((now - lastTs) / 1000, 0), 0.05);
      lastTs = now;

      const res = latestResultRef.current;
      const modeSign = flowModeRef.current === 'conventional' ? 1 : -1;
      const coreColor = flowModeRef.current === 'conventional' ? '#fde047' : '#38bdf8';
      const glowColor =
        flowModeRef.current === 'conventional'
          ? 'rgba(250, 204, 21, 0.36)'
          : 'rgba(56, 189, 248, 0.38)';

      // Advance per-track phases proportionally to log-compressed branch current magnitude
      const trackOpacity = new Float32Array(tracks.length);
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        const compReadout =
          track.currentSourceId && res ? res.components[track.currentSourceId] : undefined;
        const rawI = compReadout ? compReadout.current : 0;
        const signedI = rawI * (track.currentSign ?? 1) * modeSign;
        const absI = Math.abs(signedI);

        if (absI < 5e-5) {
          trackOpacity[i] = 0;
          continue;
        }

        // Smooth visual speed: ~0.18 cycles/sec at 1 mA up to ~1.35 cycles/sec at 150 mA+
        const speedCyclesPerSec = Math.min(0.14 + Math.log10(1 + absI * 2200) * 0.42, 1.45);
        const dir = signedI >= 0 ? 1 : -1;

        if (isRunningRef.current) {
          let nextPhase = (phases[i] + dir * speedCyclesPerSec * dtSec) % 1;
          if (nextPhase < 0) nextPhase += 1;
          phases[i] = nextPhase;
        }

        // Opacity ramps smoothly from 0.28 at tiny currents up to 0.96 at strong currents
        trackOpacity[i] = Math.min(0.28 + Math.log10(1 + absI * 1500) * 0.38, 0.96);
      }

      // Position every SVG circle directly (zero React re-renders)
      for (let h = 0; h < handles.length; h++) {
        const handle = handles[h];
        const opacity = trackOpacity[handle.trackIdx];
        if (opacity <= 0.01) {
          handle.glowEl.setAttribute('opacity', '0');
          handle.coreEl.setAttribute('opacity', '0');
          continue;
        }

        const track = tracks[handle.trackIdx];
        const t = (phases[handle.trackIdx] + handle.offset) % 1;
        const pt = track.bezier
          ? evalCubicBezier(track.bezier, t)
          : track.polyline
            ? evalPolyline(track.polyline, t)
            : { x: 0, y: 0 };

        const sx = pt.x.toFixed(1);
        const sy = pt.y.toFixed(1);

        handle.glowEl.setAttribute('cx', sx);
        handle.glowEl.setAttribute('cy', sy);
        handle.glowEl.setAttribute('fill', glowColor);
        handle.glowEl.setAttribute('opacity', (opacity * 0.7).toFixed(2));

        handle.coreEl.setAttribute('cx', sx);
        handle.coreEl.setAttribute('cy', sy);
        handle.coreEl.setAttribute('fill', coreColor);
        handle.coreEl.setAttribute('opacity', opacity.toFixed(2));
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      while (group.firstChild) {
        group.removeChild(group.firstChild);
      }
    };
  }, [containerRef, enabled, latestResultRef, tracks]);
}
