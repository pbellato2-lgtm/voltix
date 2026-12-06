import { Link } from 'react-router-dom';

export function Logo({ compact = false, to = '/' }: { compact?: boolean; to?: string }) {
  return (
    <Link to={to} className="logo" aria-label="VOLTIX — início">
      <img src="/logo.svg" alt="" className="logo-mark" width={32} height={32} />
      {compact ? null : (
        <span className="logo-word">
          VOLTIX
          <small>BUILD. CODE. SIMULATE.</small>
        </span>
      )}
    </Link>
  );
}

export function CircuitMotif({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 420 320" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="motif-stroke" x1="0" y1="0" x2="420" y2="320">
          <stop stopColor="#4f7cff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#4f7cff" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <g stroke="url(#motif-stroke)" strokeWidth="1.4">
        <path d="M20 260h80l26-26h58l22-22V120h50" />
        <path d="M30 80h64l28 28h68l30-30h84l24 24h72" />
        <path d="M200 320V228l24-24h86l28 28h62" />
        <path d="M80 40v40M80 40h30M250 260v40M250 260h40M340 240h60" />
        <path d="M140 180v40M140 180h36" />
      </g>
      <g fill="#4f7cff">
        <circle cx="20" cy="260" r="3.5" />
        <circle cx="164" cy="120" r="3.5" />
        <circle cx="30" cy="80" r="3.5" />
        <circle cx="330" cy="54" r="3.5" />
        <circle cx="200" cy="320" r="3.5" />
        <circle cx="420" cy="216" r="3.5" />
        <circle cx="140" cy="180" r="3.5" />
        <circle cx="400" cy="240" r="3.5" />
      </g>
      <g fill="none" stroke="#4f7cff" strokeOpacity="0.35">
        <rect x="250" y="98" width="56" height="44" rx="4" />
        <rect x="76" y="120" width="44" height="30" rx="3" />
        <circle cx="338" cy="146" r="18" />
      </g>
      <g fill="#4f7cff" fillOpacity="0.22" fontFamily="JetBrains Mono, monospace" fontSize="8">
        <text x="252" y="90">ATmega328P</text>
        <text x="80" y="114">R1 220Ω</text>
        <text x="324" y="176">D9</text>
      </g>
    </svg>
  );
}
