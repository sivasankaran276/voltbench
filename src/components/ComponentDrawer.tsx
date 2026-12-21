import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export interface DrawerComponentItem {
  id: string;
  name: string;
  spec: string;
  category: 'passive' | 'semiconductor' | 'ic' | 'control' | 'machine';
  icon: ReactNode;
}

const CATEGORY_ORDER: readonly { id: DrawerComponentItem['category']; label: string }[] = [
  { id: 'passive', label: 'Passives' },
  { id: 'semiconductor', label: 'Semiconductors' },
  { id: 'ic', label: 'Integrated Circuits' },
  { id: 'control', label: 'Controls' },
  { id: 'machine', label: 'Electromechanical' },
];

const DRAWER_ITEMS: readonly DrawerComponentItem[] = [
  {
    id: 'resistor',
    name: 'Resistors',
    spec: '10 Ω – 1 MΩ · ¼ W',
    category: 'passive',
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
    id: 'capacitor',
    name: 'Capacitors',
    spec: '100 nF · 100 µF',
    category: 'passive',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        {/* Electrolytic can */}
        <rect x="10" y="4" width="16" height="17" rx="3" fill="#2563eb" stroke="#60a5fa" strokeWidth="1" />
        <rect x="21" y="4.5" width="4" height="16" fill="#cbd5e1" opacity="0.85" />
        <line x1="15" y1="21" x2="15" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        <line x1="21" y1="21" x2="21" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        {/* Ceramic disc */}
        <circle cx="46" cy="12" r="8" fill="#d97706" stroke="#fbbf24" strokeWidth="1" />
        <line x1="43" y1="20" x2="43" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
        <line x1="49" y1="20" x2="49" y2="27" stroke="#94a3b8" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: 'diode',
    name: 'Signal Diodes',
    spec: '1N4007 · Vf 0.7 V',
    category: 'semiconductor',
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
    id: 'led',
    name: 'LEDs',
    spec: 'R/G/B · 20 mA max',
    category: 'semiconductor',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        {/* Red LED */}
        <path d="M12 18 L12 10 A6 6 0 0 1 24 10 L24 18 Z" fill="#ef4444" stroke="#fca5a5" strokeWidth="1" />
        <line x1="16" y1="18" x2="16" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="20" y1="18" x2="20" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
        {/* Green LED */}
        <path d="M27 18 L27 10 A6 6 0 0 1 39 10 L39 18 Z" fill="#22c55e" stroke="#86efac" strokeWidth="1" />
        <line x1="31" y1="18" x2="31" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="35" y1="18" x2="35" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
        {/* Blue LED */}
        <path d="M42 18 L42 10 A6 6 0 0 1 54 10 L54 18 Z" fill="#38bdf8" stroke="#bae6fd" strokeWidth="1" />
        <line x1="46" y1="18" x2="46" y2="26" stroke="#94a3b8" strokeWidth="1.6" />
        <line x1="50" y1="18" x2="50" y2="24" stroke="#94a3b8" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    id: 'ic-555',
    name: '555 Timer',
    spec: 'NE555 · DIP-8',
    category: 'ic',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        <rect x="14" y="6" width="36" height="16" rx="2" fill="#181c22" stroke="#64748b" strokeWidth="1.2" />
        <circle cx="19" cy="14" r="2" fill="#475569" />
        <text x="34" y="16.5" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontWeight="700">
          555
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
    id: 'ic-lm741',
    name: 'LM741 Op-Amp',
    spec: 'Aol 10⁵ · ±12 V',
    category: 'ic',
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
    id: 'switch-pot',
    name: 'Switches & Pots',
    spec: 'SPDT · 10 kΩ Pot',
    category: 'control',
    icon: (
      <svg viewBox="0 0 64 28" className="w-11 h-5">
        {/* Toggle switch */}
        <rect x="9" y="14" width="16" height="9" rx="1.5" fill="#334155" stroke="#94a3b8" strokeWidth="1" />
        <line x1="17" y1="14" x2="23" y2="5" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
        {/* Rotary Potentiometer */}
        <circle cx="46" cy="14" r="8.5" fill="#27313d" stroke="#94a3b8" strokeWidth="1.2" />
        <circle cx="46" cy="14" r="4.5" fill="#475569" />
        <line x1="46" y1="14" x2="50" y2="9" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'transformer',
    name: 'Transformer',
    spec: 'Step-Down · 2:1',
    category: 'machine',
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
    name: 'SPDT Relay',
    spec: '100 Ω Coil · NC/NO',
    category: 'machine',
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
    id: 'dc-motor',
    name: 'DC Motor',
    spec: 'Back-EMF · RPM',
    category: 'machine',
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
}

export function ComponentDrawer({
  selectedComponentId,
  onSelectComponent,
}: ComponentDrawerProps) {
  const selectedItem = DRAWER_ITEMS.find((i) => i.id === selectedComponentId) ?? null;

  return (
    <section className="flex flex-col min-h-0 flex-1 overflow-hidden">
      {/* Selected part quick indicator */}
      {selectedItem && (
        <div className="mb-2 px-2 py-1.5 rounded-md bg-cyan-950/55 border border-cyan-400/40 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-cyan-200 truncate">
              {selectedItem.name}
            </div>
            <div className="text-[9px] font-mono-tabular text-cyan-300/75 truncate">
              {selectedItem.spec}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectComponent(null)}
            title="Clear selected part"
            aria-label="Clear selected part"
            className="p-0.5 rounded text-cyan-300 hover:text-white hover:bg-cyan-500/20 cursor-pointer shrink-0"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Full-height categorized parts list */}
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
                      className={`vb-card vb-card-interactive rounded-md p-2 flex flex-col items-center text-center cursor-pointer ${
                        isSelected
                          ? 'border-cyan-400/75 ring-1 ring-cyan-400/40 bg-[#222c37]'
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
