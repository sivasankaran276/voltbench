import { Power } from 'lucide-react';

export interface PowerButtonProps {
  active: boolean;
  onToggle: () => void;
  label?: string;
  accent?: 'green' | 'cyan';
  size?: 'sm' | 'md';
}

export function IlluminatedPowerButton({
  active,
  onToggle,
  label = 'Output Power',
  accent = 'green',
  size = 'md',
}: PowerButtonProps) {
  const dim = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const iconSize = size === 'sm' ? 13 : 15;
  const activeStyles =
    accent === 'green'
      ? 'border-emerald-400/70 text-emerald-300 bg-emerald-950/80 shadow-[0_0_12px_rgba(57,255,156,0.45),inset_0_1px_1px_rgba(255,255,255,0.2)]'
      : 'border-cyan-400/70 text-cyan-300 bg-cyan-950/80 shadow-[0_0_12px_rgba(34,211,238,0.45),inset_0_1px_1px_rgba(255,255,255,0.2)]';

  const inactiveStyles =
    'border-slate-600/70 text-slate-500 bg-[#1a2028] shadow-[inset_0_2px_4px_rgba(0,0,0,0.75)] hover:text-slate-300';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      title={`${label}: ${active ? 'ON' : 'OFF'}`}
      className={`${dim} rounded-full border flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95 ${
        active ? activeStyles : inactiveStyles
      }`}
    >
      <Power size={iconSize} strokeWidth={2.4} />
    </button>
  );
}

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onLabel?: string;
  offLabel?: string;
  danger?: boolean;
  ariaLabel: string;
}

export function TactileToggleSwitch({
  checked,
  onChange,
  onLabel = 'ON',
  offLabel = 'OFF',
  danger = false,
  ariaLabel,
}: ToggleSwitchProps) {
  const activeBg = danger
    ? 'bg-red-500/25 border-red-400/70 shadow-[0_0_12px_rgba(239,68,68,0.4),inset_0_1px_3px_rgba(0,0,0,0.6)]'
    : 'bg-emerald-500/25 border-emerald-400/70 shadow-[0_0_10px_rgba(57,255,156,0.35),inset_0_1px_3px_rgba(0,0,0,0.6)]';

  const thumbColor = checked
    ? danger
      ? 'bg-gradient-to-b from-red-300 to-red-500 translate-x-[24px]'
      : 'bg-gradient-to-b from-emerald-200 to-emerald-400 translate-x-[24px]'
    : 'bg-gradient-to-b from-slate-300 to-slate-500 translate-x-0';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex items-center w-[48px] h-[22px] rounded-full border p-[2px] transition-all duration-150 cursor-pointer ${
        checked
          ? activeBg
          : 'bg-[#10151c] border-slate-600/60 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
      }`}
    >
      <span
        className={`absolute text-[8px] font-bold tracking-wider vb-mono pointer-events-none select-none ${
          checked ? 'left-1.5 text-red-200' : 'right-1.5 text-slate-400'
        }`}
      >
        {checked ? onLabel : offLabel}
      </span>
      <span
        className={`w-[16px] h-[16px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.8)] transition-transform duration-150 ${thumbColor}`}
      />
    </button>
  );
}
