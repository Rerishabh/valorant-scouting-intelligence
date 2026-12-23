import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface EvidenceBadgeProps {
  label: string;
  value: string;
  variant?: 'sky' | 'amber' | 'slate';
  truncateAt?: number;
}

const VARIANT_CLASSES: Record<'sky' | 'amber' | 'slate', string> = {
  sky: 'border-[#334155] bg-[#1C232E] text-[#CBD5E1] hover:bg-[#273140]',
  amber: 'border-[#334155] bg-[#1C232E] text-[#CBD5E1] hover:bg-[#273140]',
  slate: 'border-[#334155] bg-[#1C232E] text-[#CBD5E1] hover:bg-[#273140]',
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
      className={`inline-flex max-w-full items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4655] ${VARIANT_CLASSES[variant]}`}
    >
      <span>
        {label ? `${label}:` : ''}
        {display}
      </span>
      {copied ? (
        <span aria-live="polite" className="inline-flex items-center gap-0.5 font-sans font-medium text-[#10B981]">
          <Check className="h-2.5 w-2.5" />
          Copied
        </span>
      ) : (
        <Copy className="h-2.5 w-2.5 opacity-60" />
      )}
    </button>
  );
}
