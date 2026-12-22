import { Link } from 'react-router-dom';

interface LogoProps {
  to?: string;
  tone?: 'ink' | 'light';
}

export function Logo({ to = '/', tone = 'ink' }: LogoProps) {
  const square = tone === 'light' ? '#FBFCF8' : '#123229';
  const lines = tone === 'light' ? '#123229' : '#FBFCF8';

  return (
    <Link to={to} className={`logo logo--${tone}`} aria-label="ZeroClash home">
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect x="1" y="1" width="30" height="30" rx="9" fill={square} />
        <path
          d="M10 9.5h12M10 15h12M10 20.5h12M14 7v18M20 7v18"
          stroke={lines}
          strokeOpacity="0.32"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <rect x="14.6" y="15.6" width="4.8" height="4.2" rx="1.1" fill="#D9F26B" />
        <circle cx="11.9" cy="11.2" r="1.4" fill="#D9F26B" fillOpacity="0.6" />
      </svg>
      <span className="logo-word">ZeroClash</span>
    </Link>
  );
}
