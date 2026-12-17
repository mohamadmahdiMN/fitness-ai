import { cn } from '@/utils/cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-shimmer rounded-2xl bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200 bg-[length:200%_100%] dark:from-slate-800 dark:via-slate-700/60 dark:to-slate-800',
        className
      )}
    />
  );
}

export function ProgressRing({
  value,
  max,
  size = 160,
  stroke = 12,
  label,
  sublabel,
  tone = 'emerald',
}: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  label: string;
  sublabel?: string;
  tone?: 'emerald' | 'rose' | 'amber';
}) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gradients = {
    emerald: ['#10b981', '#0d9488'],
    rose: ['#fb7185', '#e11d48'],
    amber: ['#fbbf24', '#d97706'],
  } as const;
  const over = value > max;
  const [gFrom, gTo] = gradients[over ? 'rose' : tone];
  const gradId = `ring-${tone}-${over ? 'over' : 'ok'}`;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 drop-shadow-[0_6px_16px_rgb(5_150_105/0.25)]">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={gFrom} />
            <stop offset="100%" stopColor={gTo} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200/80 dark:stroke-slate-800" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{label}</span>
        {sublabel && <span className="text-xs text-slate-500 dark:text-slate-400">{sublabel}</span>}
      </div>
    </div>
  );
}

export function MacroBar({
  label,
  value,
  max,
  color,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="text-slate-500 dark:text-slate-400">
          {Math.round(value)} / {Math.round(max)}g
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200/70 shadow-inner dark:bg-slate-800">
        <div
          className={cn('h-full rounded-full shadow-sm transition-all duration-700', color)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
