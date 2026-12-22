import { initials } from '../lib/format';

const TONES = ['lime', 'ink', 'sage', 'clay'] as const;

interface ProviderMarkProps {
  name: string;
  seed?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

/**
 * A deterministic monogram tile. The same provider always gets the same colour
 * so the directory, booking page, and slips feel like one ledger.
 */
export function ProviderMark({ name, seed, size = 'md' }: ProviderMarkProps) {
  const source = seed ?? name;
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
  }
  const tone = TONES[hash % TONES.length] ?? 'lime';

  return (
    <span
      className={`provider-mark provider-mark--${tone} provider-mark--${size}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
