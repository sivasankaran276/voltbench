import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ComponentType } from '../engine';

export type DrawerCategoryId = 'sources' | 'passives' | 'semiconductors' | 'electrical';

export interface DrawerComponentItem {
  id: ComponentType;
  componentType: ComponentType;
  name: string;
  spec: string;
  category: DrawerCategoryId;
  icon: ReactNode;
}

const CATEGORY_ORDER: readonly { id: DrawerCategoryId; label: string }[] = [
  { id: 'sources', label: 'Sources' },
  { id: 'passives', label: 'Passives & Control' },
  { id: 'semiconductors', label: 'Semiconductors & ICs' },
  { id: 'electrical', label: 'Electrical' },
];

const DRAWER_ITEMS: readonly DrawerComponentItem[] = [
  // 1. SOURCES (3)
  {
    id: 'ground',
    componentType: 'ground',
    name: 'Ground',
    spec: 'GND · 0 V Ref',
    category: 'sources',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="32" y1="3" x2="32" y2="14" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="18" y1="14" x2="46" y2="14" stroke="#39ff9c" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="23" y1="19" x2="41" y2="19" stroke="#39ff9c" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="28" y1="24" x2="36" y2="24" stroke="#39ff9c" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'dc_source',
    componentType: 'dc_source',
    name: 'DC Source',
    spec: '0 – 24 V DC',
    category: 'sources',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="6" y1="14" x2="21" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
        <line x1="43" y1="14" x2="58" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
        <circle cx="32" cy="14" r="11" fill="#0f172a" stroke="#39ff9c" strokeWidth="1.8" />
        <text x="27" y="17.5" textAnchor="middle" fill="#39ff9c" fontSize="11" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontWeight="700">
          +
        </text>
        <text x="37" y="17.5" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontWeight="700">
          −
        </text>
      </svg>
    ),
  },
  {
    id: 'ac_source',
    componentType: 'ac_source',
    name: 'AC Function Gen',
    spec: 'Sine · Sq · Tri',
    category: 'sources',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="6" y1="14" x2="21" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
        <line x1="43" y1="14" x2="58" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
        <circle cx="32" cy="14" r="11" fill="#0f172a" stroke="#facc15" strokeWidth="1.8" />
        <path
          d="M 24 14 Q 28 7 32 14 T 40 14"
          fill="none"
          stroke="#fde047"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },

  // 2. PASSIVES & CONTROL (5)
  {
    id: 'resistor',
    componentType: 'resistor',
    name: 'Resistor',
    spec: '10 Ω – 1 MΩ · ¼ W',
    category: 'passives',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="2" y1="14" x2="14" y2="14" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="50" y1="14" x2="62" y2="14" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="13" y="6" width="38" height="16" rx="6" fill="#c9a56b" stroke="#7c5d2c" strokeWidth="1.2" />
        <rect x="20" y="6.5" width="3.5" height="15" fill="#7c2d12" />
        <rect x="27" y="6.5" width="3.5" height="15" fill="#18181b" />
        <rect x="34" y="6.5" width="3.5" height="15" fill="#dc2626" />
        <rect x="42" y="6.5" width="3" height="15" fill="#eab308" />
      </svg>
    ),
  },
  {
    id: 'potentiometer',
    componentType: 'potentiometer',
    name: 'Potentiometer',
    spec: '10 kΩ · 3-Pin Wiper',
    category: 'passives',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="4" y1="18" x2="15" y2="18" stroke="#94a3b8" strokeWidth="2" />
        <line x1="49" y1="18" x2="60" y2="18" stroke="#94a3b8" strokeWidth="2" />
        <path
          d="M 15 18 L 19 12 L 25 24 L 31 12 L 37 24 L 43 12 L 49 18"
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="32" y1="2" x2="32" y2="12" stroke="#22d3ee" strokeWidth="2" />
        <polygon points="28,9 36,9 32,14" fill="#22d3ee" />
      </svg>
    ),
  },
  {
    id: 'capacitor',
    componentType: 'capacitor',
    name: 'Capacitor',
    spec: '100 nF – 1000 µF',
    category: 'passives',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <rect x="10" y="4" width="16" height="17" rx="3" fill="#2563eb" stroke="#60a5fa" strokeWidth="1" />
        <rect x="21" y="4.5" width="4" height="16" fill="#cbd5e1" opacity="0.85" />
        <line x1="15" y1="21" x2="15" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        <line x1="21" y1="21" x2="21" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        <circle cx="46" cy="12" r="8" fill="#d97706" stroke="#fbbf24" strokeWidth="1" />
        <line x1="43" y1="20" x2="43" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        <line x1="49" y1="20" x2="49" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: 'inductor',
    componentType: 'inductor',
    name: 'Inductor',
    spec: '100 µH – 1 H Coil',
    category: 'passives',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="3" y1="18" x2="12" y2="18" stroke="#94a3b8" strokeWidth="2.2" />
        <path
          d="M 12 18 A 5 7 0 0 1 22 18 A 5 7 0 0 1 32 18 A 5 7 0 0 1 42 18 A 5 7 0 0 1 52 18"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <line x1="52" y1="18" x2="61" y2="18" stroke="#94a3b8" strokeWidth="2.2" />
      </svg>
    ),
  },
  {
    id: 'switch',
    componentType: 'switch',
    name: 'SPST Switch',
    spec: 'Open / Closed',
    category: 'passives',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="4" y1="18" x2="19" y2="18" stroke="#94a3b8" strokeWidth="2.2" />
        <line x1="45" y1="18" x2="60" y2="18" stroke="#94a3b8" strokeWidth="2.2" />
        <circle cx="20" cy="18" r="3" fill="#0f172a" stroke="#39ff9c" strokeWidth="1.8" />
        <circle cx="44" cy="18" r="3" fill="#0f172a" stroke="#39ff9c" strokeWidth="1.8" />
        <line x1="22" y1="17" x2="43" y2="7" stroke="#39ff9c" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },

  // 3. SEMICONDUCTORS & ICs (6)
  {
    id: 'diode',
    componentType: 'diode',
    name: 'Diode (1N4007)',
    spec: 'Vf 0.7 V · Rectifier',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="2" y1="14" x2="16" y2="14" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="48" y1="14" x2="62" y2="14" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="16" y="7" width="32" height="14" rx="2.5" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
        <rect x="39" y="7.5" width="5" height="13" fill="#e2e8f0" />
      </svg>
    ),
  },
  {
    id: 'zener',
    componentType: 'zener',
    name: 'Zener (5.1 V)',
    spec: 'Vz 5.1 V · Regulator',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <line x1="4" y1="14" x2="22" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
        <polygon points="22,6 38,14 22,22" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" strokeLinejoin="round" />
        <polyline points="35,5 39,7 39,21 43,23" fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="39" y1="14" x2="60" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
      </svg>
    ),
  },
  {
    id: 'led',
    componentType: 'led',
    name: 'LED',
    spec: 'Vf 2.0 V · 20 mA max',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <path d="M12 18 L12 10 A6 6 0 0 1 24 10 L24 18 Z" fill="#ef4444" stroke="#fca5a5" strokeWidth="1" />
        <line x1="16" y1="18" x2="16" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="20" y1="18" x2="20" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
        <path d="M27 18 L27 10 A6 6 0 0 1 39 10 L39 18 Z" fill="#22c55e" stroke="#86efac" strokeWidth="1" />
        <line x1="31" y1="18" x2="31" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="35" y1="18" x2="35" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
        <path d="M42 18 L42 10 A6 6 0 0 1 54 10 L54 18 Z" fill="#38bdf8" stroke="#bae6fd" strokeWidth="1" />
        <line x1="46" y1="18" x2="46" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="50" y1="18" x2="50" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    id: 'opamp',
    componentType: 'opamp',
    name: 'Op-Amp (LM741)',
    spec: 'Aol 10⁵ · ±12 V',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <rect x="14" y="6" width="36" height="16" rx="2" fill="#181c22" stroke="#64748b" strokeWidth="1.2" />
        <text x="32" y="16.5" textAnchor="middle" fill="#38bdf8" fontSize="7.5" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontWeight="700">
          LM741
        </text>
        {[19, 27, 35, 43].map((x) => (
          <g key={x}>
            <rect x={x - 1.5} y="2.5" width="3" height="3.5" fill="#94a3b8" />
            <rect x={x - 1.5} y="22" width="3" height="3.5" fill="#94a3b8" />
          </g>
        ))}
      </svg>
    ),
  },
  {
    id: 'npn_bjt',
    componentType: 'npn_bjt',
    name: 'NPN BJT (2N2222)',
    spec: 'β 100 · C/B/E',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <circle cx="32" cy="14" r="10.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
        <line x1="12" y1="14" x2="27" y2="14" stroke="#94a3b8" strokeWidth="2" />
        <line x1="27" y1="7.5" x2="27" y2="20.5" stroke="#e2e8f0" strokeWidth="2.4" />
        <line x1="27" y1="11" x2="39" y2="4" stroke="#e2e8f0" strokeWidth="1.8" />
        <line x1="27" y1="17" x2="39" y2="24" stroke="#e2e8f0" strokeWidth="1.8" />
        <polygon points="34,21 39.5,24.2 36.2,18.2" fill="#34d399" />
      </svg>
    ),
  },
  {
    id: 'nmos',
    componentType: 'nmos',
    name: 'N-MOSFET (2N7000)',
    spec: 'Vth 2.0V · D/G/S',
    category: 'semiconductors',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <circle cx="32" cy="14" r="10.5" fill="#0f172a" stroke="#a78bfa" strokeWidth="1.5" />
        <line x1="12" y1="18" x2="26" y2="18" stroke="#94a3b8" strokeWidth="2" />
        <line x1="26" y1="7.5" x2="26" y2="20.5" stroke="#e2e8f0" strokeWidth="2" />
        <line x1="29.5" y1="7" x2="29.5" y2="10.8" stroke="#a78bfa" strokeWidth="2.1" />
        <line x1="29.5" y1="12.3" x2="29.5" y2="15.7" stroke="#a78bfa" strokeWidth="2.1" />
        <line x1="29.5" y1="17.2" x2="29.5" y2="21" stroke="#a78bfa" strokeWidth="2.1" />
        <line x1="29.5" y1="8.8" x2="39" y2="8.8" stroke="#e2e8f0" strokeWidth="1.8" />
        <line x1="39" y1="8.8" x2="39" y2="4" stroke="#e2e8f0" strokeWidth="1.8" />
        <line x1="29.5" y1="19.2" x2="39" y2="19.2" stroke="#e2e8f0" strokeWidth="1.8" />
        <line x1="39" y1="19.2" x2="39" y2="24" stroke="#e2e8f0" strokeWidth="1.8" />
      </svg>
    ),
  },

  // 4. ELECTRICAL (3)
  {
    id: 'transformer',
    componentType: 'transformer',
    name: 'Transformer',
    spec: 'Coupled · Ratio n',
    category: 'electrical',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <path d="M12 6 C20 6, 20 11, 12 11 C20 11, 20 17, 12 17 C20 17, 20 22, 12 22" fill="none" stroke="#f59e0b" strokeWidth="2" />
        <line x1="29" y1="5" x2="29" y2="23" stroke="#94a3b8" strokeWidth="2" />
        <line x1="35" y1="5" x2="35" y2="23" stroke="#94a3b8" strokeWidth="2" />
        <path d="M52 6 C44 6, 44 11, 52 11 C44 11, 44 17, 52 17 C44 17, 44 22, 52 22" fill="none" stroke="#38bdf8" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'relay',
    componentType: 'relay',
    name: 'SPDT Relay',
    spec: '100 Ω Coil · NC/NO',
    category: 'electrical',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <rect x="11" y="4" width="42" height="19" rx="2.5" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.2" />
        <rect x="16" y="8" width="12" height="11" rx="1" fill="#0f172a" stroke="#93c5fd" strokeWidth="0.8" />
        <line x1="33" y1="16" x2="46" y2="10" stroke="#facc15" strokeWidth="2" strokeLinecap="round" />
        <circle cx="33" cy="16" r="1.8" fill="#e2e8f0" />
        <circle cx="47" cy="10" r="1.6" fill="#39ff9c" />
        <circle cx="47" cy="18" r="1.6" fill="#94a3b8" />
      </svg>
    ),
  },
  {
    id: 'dc_motor',
    componentType: 'dc_motor',
    name: 'DC Motor',
    spec: 'Back-EMF · RPM',
    category: 'electrical',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <rect x="14" y="5" width="30" height="18" rx="4" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
        <rect x="44" y="11" width="12" height="6" rx="1" fill="#cbd5e1" />
        <circle cx="29" cy="14" r="6" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.2" />
        <text x="29" y="17" textAnchor="middle" fill="#38bdf8" fontSize="8" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontWeight="700">
          M
        </text>
      </svg>
    ),
  },
];

export interface ComponentDrawerProps {
  selectedComponentId: string | null;
  onSelectComponent: (item: DrawerComponentItem | null) => void;
  isDiyMode?: boolean;
}

export function ComponentDrawer({
  selectedComponentId,
  onSelectComponent,
  isDiyMode = false,
}: ComponentDrawerProps) {
  const selectedItem = DRAWER_ITEMS.find((i) => i.id === selectedComponentId) ?? null;

  return (
    <section className="flex flex-col min-h-0 flex-1 overflow-hidden">
      {/* Selected part quick indicator */}
      {selectedItem ? (
        <div className="mb-2 px-2 py-1.5 rounded-md bg-cyan-950/65 border border-cyan-400/55 ring-1 ring-cyan-400/25 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-cyan-200 truncate">
              {isDiyMode ? `Place: ${selectedItem.name}` : selectedItem.name}
            </div>
            <div className="text-[9px] font-mono-tabular text-cyan-300/80 truncate">
              {isDiyMode ? 'Click grid to place · Esc exits' : selectedItem.spec}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectComponent(null)}
            title="Clear selected part (Esc)"
            aria-label="Clear selected part"
            className="p-0.5 rounded text-cyan-300 hover:text-white hover:bg-cyan-500/20 cursor-pointer shrink-0"
          >
            <X size={12} />
          </button>
        </div>
      ) : isDiyMode ? (
        <div className="mb-2 px-2 py-1.5 rounded-md bg-[#111821] border border-slate-700/70 text-[9.5px] text-[#94A3B8] leading-snug shrink-0">
          Pick a part to place on the grid, or click any pin to route wires.
        </div>
      ) : null}

      {/* Full-height categorized parts list (4 categories, 17 student components) */}
      <div className="flex-1 min-h-0 overflow-y-auto vb-scroll space-y-3 pr-0.5">
        {CATEGORY_ORDER.map((cat) => {
          const items = DRAWER_ITEMS.filter((item) => item.category === cat.id);
          if (items.length === 0) return null;

          return (
            <div key={cat.id} className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                  {cat.label}
                </h3>
                <span className="text-[9px] font-mono-tabular text-[#475569]">
                  {items.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {items.map((item) => {
                  const isSelected = selectedComponentId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectComponent(isSelected ? null : item)}
                      aria-pressed={isSelected}
                      className={`vb-card vb-card-interactive rounded-md p-2 flex flex-col items-center text-center cursor-pointer transition-all ${
                        isSelected
                          ? 'border-cyan-400 ring-2 ring-cyan-400/50 bg-[#1e2d3b] shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                          : ''
                      }`}
                    >
                      <div className="h-6 flex items-center justify-center mb-1">
                        {item.icon}
                      </div>
                      <span className="text-[10.5px] font-semibold text-[#F1F5F9] leading-tight">
                        {item.name}
                      </span>
                      <span className="text-[8.5px] text-[#94A3B8] font-mono-tabular leading-tight mt-0.5 truncate w-full">
                        {item.spec}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
