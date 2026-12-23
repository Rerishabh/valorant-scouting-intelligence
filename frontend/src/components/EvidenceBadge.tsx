import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface EvidenceBadgeProps {
  label: string;
  value: string;
  variant?: 'sky' | 'amber' | 'slate';
  truncateAt?: number;
}

const VARIANT_CLASSES: Record<'sky' | 'amber' | 'slate', string> = {
  sky: 'border-sky-500/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20',
  slate: 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700/80',
};

export function EvidenceBadge({
  label,
  value,
  variant = 'sky',
  truncateAt = 12,
}: EvidenceBadgeProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts; ignore silently.
    }
  };

  const display =
    truncateAt > 0 && value.length > truncateAt
      ? `${value.slice(0, truncateAt)}...`
      : value;

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`${label}: ${value} (click to copy)`}
      aria-label={`Copy ${label} ${value}`}
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${VARIANT_CLASSES[variant]}`}
    >
      <span>
        {label ? `${label}:` : ''}
        {display}
      </span>
      {copied ? (
        <span className="inline-flex items-center gap-0.5 text-emerald-300 font-sans font-medium">
          <Check className="h-2.5 w-2.5" />
          Copied
        </span>
      ) : (
        <Copy className="h-2.5 w-2.5 opacity-60" />
      )}
    </button>
  );
}
