import type { Point2D } from './breadboardGeometry';

export interface SvgOscilloscopeProbeProps {
  /** Exact SVG coordinate where the metallic probe needle touches the node/tie-point */
  tip: Point2D;
  /** ViewBox width to route the trailing red coax cable cleanly off the top-right edge */
  viewBoxWidth: number;
  /** Optional accent color for the contact glow ring (default gold/yellow) */
  glowColor?: string;
}

/**
 * Illustrated dark-studio angled red oscilloscope probe with metallic needle tip,
 * textured charcoal grip, red finger guard, and curved red coax cable arcing out.
 */
export function SvgOscilloscopeProbe({
  tip,
  viewBoxWidth,
  glowColor = '#facc15',
}: SvgOscilloscopeProbeProps) {
  // Probe extends up-and-right at ~-44 degrees from tip
  const tailX = tip.x + 122;
  const tailY = tip.y - 118;
  const cableEndX = Math.max(viewBoxWidth + 24, tailX + 160);
  const cableEndY = Math.max(12, tailY + 26);

  const cablePath = `M ${tailX.toFixed(1)} ${tailY.toFixed(1)} C ${(tailX + 58).toFixed(1)} ${(tailY - 56).toFixed(1)}, ${(tailX + 128).toFixed(1)} ${(tailY - 22).toFixed(1)}, ${cableEndX.toFixed(1)} ${cableEndY.toFixed(1)}`;

  return (
    <g pointerEvents="none" className="vb-probe-group">
      {/* Contact point glowing ring */}
      <circle cx={tip.x} cy={tip.y} r="13" fill={glowColor} opacity="0.18">
        <animate attributeName="r" values="11;15;11" dur="1.8s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.24;0.08;0.24" dur="1.8s" repeatCount="indefinite" />
      </circle>
      <circle
        cx={tip.x}
        cy={tip.y}
        r="6.5"
        fill={glowColor}
        fillOpacity="0.28"
        stroke={glowColor}
        strokeWidth="1.6"
      />
      <circle cx={tip.x} cy={tip.y} r="2.2" fill="#ffffff" />

      {/* Trailing flexible red coax cable with drop shadow & specular highlight */}
      <path
        d={cablePath}
        fill="none"
        stroke="rgba(0,0,0,0.48)"
        strokeWidth="6.5"
        strokeLinecap="round"
        transform="translate(2, 5)"
      />
      <path
        d={cablePath}
        fill="none"
        stroke="#b91c1c"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <path
        d={cablePath}
        fill="none"
        stroke="#f87171"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.7"
        transform="translate(-0.7, -0.9)"
      />

      {/* Angled probe body rotated -44 deg around tip */}
      <g transform={`translate(${tip.x.toFixed(1)}, ${tip.y.toFixed(1)}) rotate(-44)`}>
        {/* Ground shadow cast by probe barrel */}
        <path
          d="M 2 6 L 172 6 L 172 16 L 12 12 Z"
          fill="rgba(0,0,0,0.34)"
          transform="translate(4, 7)"
        />

        {/* Spring-loaded steel needle tip */}
        <polygon points="0,0 24,-2.2 24,2.2" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.6" />
        <line x1="2" y1="-0.4" x2="23" y2="-1.1" stroke="#ffffff" strokeWidth="0.7" opacity="0.9" />

        {/* Tapered red insulating nose cone */}
        <path
          d="M 24 -3.2 L 48 -6.4 L 48 6.4 L 24 3.2 Z"
          fill="#dc2626"
          stroke="#7f1d1d"
          strokeWidth="0.9"
        />
        <path d="M 26 -2.2 L 46 -4.6" stroke="#fca5a5" strokeWidth="1.1" opacity="0.65" />

        {/* Red finger guard collar */}
        <rect
          x="47"
          y="-9.2"
          width="7.5"
          height="18.4"
          rx="2.5"
          fill="#ef4444"
          stroke="#7f1d1d"
          strokeWidth="0.9"
        />
        <line x1="49" y1="-7.5" x2="49" y2="7.5" stroke="#fecaca" strokeWidth="1" opacity="0.55" />

        {/* Textured matte charcoal ergonomic handle */}
        <rect
          x="54.5"
          y="-7.2"
          width="94"
          height="14.4"
          rx="3"
          fill="#1f262e"
          stroke="#0f141a"
          strokeWidth="1"
        />
        {/* Specular barrel highlight */}
        <rect x="56" y="-5.6" width="90" height="3.2" rx="1.5" fill="#475569" opacity="0.55" />
        {/* Knurled grip grooves */}
        {[66, 71, 76, 81, 86, 91].map((gx) => (
          <line
            key={gx}
            x1={gx}
            y1="-6.3"
            x2={gx}
            y2="6.3"
            stroke="#0f172a"
            strokeWidth="1.2"
            opacity="0.75"
          />
        ))}

        {/* Attenuation 10X/1X mini slide switch detail */}
        <rect
          x="104"
          y="-4"
          width="16"
          height="8"
          rx="1.5"
          fill="#0d1218"
          stroke="#475569"
          strokeWidth="0.7"
        />
        <rect x="112" y="-3" width="6.5" height="6" rx="1" fill="#94a3b8" />

        {/* Rear red strain-relief boot */}
        <path
          d="M 148.5 -6.2 L 170 -3.8 L 170 3.8 L 148.5 6.2 Z"
          fill="#b91c1c"
          stroke="#7f1d1d"
          strokeWidth="0.8"
        />
        {[154, 159, 164].map((rx) => (
          <line key={rx} x1={rx} y1="-4.5" x2={rx} y2="4.5" stroke="#7f1d1d" strokeWidth="1" />
        ))}
      </g>
    </g>
  );
}
