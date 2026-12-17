import { Film, ImageIcon } from 'lucide-react';

interface PlaceholderFrameProps {
  label: string;
  hint?: string;
  kind?: 'image' | 'video';
  aspectClassName?: string;
}

export function PlaceholderFrame({
  label,
  hint,
  kind = 'image',
  aspectClassName = 'aspect-[16/9]',
}: PlaceholderFrameProps) {
  const Icon = kind === 'video' ? Film : ImageIcon;

  return (
    <div
      className={`relative flex w-full flex-col items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-12 text-center ${aspectClassName}`}
    >
      <div className="mb-4 flex h-11 w-11 items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="font-[family-name:var(--font-display)] text-base font-medium tracking-wide text-[var(--text-primary)] uppercase">
        {label}
      </p>
      {hint ? (
        <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
