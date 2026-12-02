// ==============================
//  CountryFlag & ConstructorBadge — Crisp Vector Badges for Matrix & Dashboard Tables
// ==============================

export function CountryFlag({ code, label = '' }) {
  const cc = String(code || '').toUpperCase();
  const common = {
    className: 'gp-flag',
    viewBox: '0 0 21 15',
    width: 20,
    height: 14,
    'aria-hidden': 'true',
  };

  switch (cc) {
    case 'IT':
      return (
        <svg {...common}>
          <rect width="7" height="15" fill="#009246" />
          <rect x="7" width="7" height="15" fill="#fff" />
          <rect x="14" width="7" height="15" fill="#ce2b37" />
        </svg>
      );
    case 'FR':
      return (
        <svg {...common}>
          <rect width="7" height="15" fill="#0055a4" />
          <rect x="7" width="7" height="15" fill="#fff" />
          <rect x="14" width="7" height="15" fill="#ef4135" />
        </svg>
      );
    case 'BE':
      return (
        <svg {...common}>
          <rect width="7" height="15" fill="#18181b" />
          <rect x="7" width="7" height="15" fill="#fddb27" />
          <rect x="14" width="7" height="15" fill="#ef3340" />
        </svg>
      );
    case 'MX':
      return (
        <svg {...common}>
          <rect width="7" height="15" fill="#006847" />
          <rect x="7" width="7" height="15" fill="#fff" />
          <rect x="14" width="7" height="15" fill="#ce1126" />
          <circle cx="10.5" cy="7.5" r="1.6" fill="#8b5a2b" />
        </svg>
      );
    case 'NL':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#ae1c28" />
          <rect y="5" width="21" height="5" fill="#fff" />
          <rect y="10" width="21" height="5" fill="#21468b" />
        </svg>
      );
    case 'HU':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#ce2939" />
          <rect y="5" width="21" height="5" fill="#fff" />
          <rect y="10" width="21" height="5" fill="#477050" />
        </svg>
      );
    case 'AT':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#ed2939" />
          <rect y="5" width="21" height="5" fill="#fff" />
          <rect y="10" width="21" height="5" fill="#ed2939" />
        </svg>
      );
    case 'DE':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#111" />
          <rect y="5" width="21" height="5" fill="#dd0000" />
          <rect y="10" width="21" height="5" fill="#ffce00" />
        </svg>
      );
    case 'ES':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#aa151b" />
          <rect y="3.8" width="21" height="7.4" fill="#f1bf00" />
          <rect x="4.2" y="5.4" width="2.4" height="4.2" rx="0.5" fill="#aa151b" />
        </svg>
      );
    case 'MC':
      return (
        <svg {...common}>
          <rect width="21" height="7.5" fill="#ce1126" />
          <rect y="7.5" width="21" height="7.5" fill="#fff" />
        </svg>
      );
    case 'SG':
      return (
        <svg {...common}>
          <rect width="21" height="7.5" fill="#ef3340" />
          <rect y="7.5" width="21" height="7.5" fill="#fff" />
          <circle cx="5.2" cy="3.8" r="2.2" fill="#fff" />
          <circle cx="6.1" cy="3.8" r="1.9" fill="#ef3340" />
        </svg>
      );
    case 'JP':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#fff" />
          <circle cx="10.5" cy="7.5" r="4" fill="#bc002d" />
        </svg>
      );
    case 'CN':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#de2910" />
          <polygon
            points="4.2,2.2 4.8,4 6.7,4 5.2,5.1 5.7,6.9 4.2,5.8 2.7,6.9 3.2,5.1 1.7,4 3.6,4"
            fill="#ffde00"
          />
        </svg>
      );
    case 'CA':
      return (
        <svg {...common}>
          <rect width="5.5" height="15" fill="#ff0000" />
          <rect x="5.5" width="10" height="15" fill="#fff" />
          <rect x="15.5" width="5.5" height="15" fill="#ff0000" />
          <polygon
            points="10.5,3.8 11.7,6.5 13.7,6.1 12.2,8.4 13.4,10 11,9.7 11,11.6 10,11.6 10,9.7 7.6,10 8.8,8.4 7.3,6.1 9.3,6.5"
            fill="#ff0000"
          />
        </svg>
      );
    case 'US':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#b22234" />
          <path d="M0,2.2H21M0,5H21M0,7.8H21M0,10.6H21M0,13.4H21" stroke="#fff" strokeWidth="1.2" />
          <rect width="9.5" height="8" fill="#3c3b6e" />
          <circle cx="2.5" cy="2.5" r="0.6" fill="#fff" />
          <circle cx="5" cy="2.5" r="0.6" fill="#fff" />
          <circle cx="7.5" cy="2.5" r="0.6" fill="#fff" />
          <circle cx="3.8" cy="4.4" r="0.6" fill="#fff" />
          <circle cx="6.2" cy="4.4" r="0.6" fill="#fff" />
          <circle cx="2.5" cy="6.2" r="0.6" fill="#fff" />
          <circle cx="5" cy="6.2" r="0.6" fill="#fff" />
          <circle cx="7.5" cy="6.2" r="0.6" fill="#fff" />
        </svg>
      );
    case 'GB':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#012169" />
          <path d="M0,0L21,15M21,0L0,15" stroke="#fff" strokeWidth="2.8" />
          <path d="M0,0L21,15M21,0L0,15" stroke="#c8102e" strokeWidth="1.4" />
          <path d="M10.5,0V15M0,7.5H21" stroke="#fff" strokeWidth="4.4" />
          <path d="M10.5,0V15M0,7.5H21" stroke="#c8102e" strokeWidth="2.4" />
        </svg>
      );
    case 'AU':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#00008b" />
          <rect width="10" height="7.5" fill="#012169" />
          <path d="M0,0L10,7.5M10,0L0,7.5" stroke="#fff" strokeWidth="1.4" />
          <path d="M5,0V7.5M0,3.75H10" stroke="#fff" strokeWidth="2.2" />
          <path d="M5,0V7.5M0,3.75H10" stroke="#c8102e" strokeWidth="1.2" />
          <circle cx="15.5" cy="4" r="0.9" fill="#fff" />
          <circle cx="17.8" cy="6.8" r="0.9" fill="#fff" />
          <circle cx="15.2" cy="9.5" r="0.9" fill="#fff" />
          <circle cx="13" cy="6.5" r="0.9" fill="#fff" />
          <circle cx="5" cy="11.4" r="1.4" fill="#fff" />
        </svg>
      );
    case 'BH':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#ce1126" />
          <polygon
            points="0,0 6.5,0 8.5,1.5 6.5,3 8.5,4.5 6.5,6 8.5,7.5 6.5,9 8.5,10.5 6.5,12 8.5,13.5 6.5,15 0,15"
            fill="#fff"
          />
        </svg>
      );
    case 'QA':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#8d1b3d" />
          <polygon
            points="0,0 6.5,0 8.5,1.5 6.5,3 8.5,4.5 6.5,6 8.5,7.5 6.5,9 8.5,10.5 6.5,12 8.5,13.5 6.5,15 0,15"
            fill="#fff"
          />
        </svg>
      );
    case 'SA':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#006c35" />
          <path
            d="M5,10.5H16M6.5,6H14.5M8.5,4.2H12.5"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'AE':
      return (
        <svg {...common}>
          <rect width="5.5" height="15" fill="#ff0000" />
          <rect x="5.5" width="15.5" height="5" fill="#00732f" />
          <rect x="5.5" y="5" width="15.5" height="5" fill="#fff" />
          <rect x="5.5" y="10" width="15.5" height="5" fill="#111" />
        </svg>
      );
    case 'AZ':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#00b5e2" />
          <rect y="5" width="21" height="5" fill="#ef3340" />
          <rect y="10" width="21" height="5" fill="#509e2f" />
          <circle cx="10.2" cy="7.5" r="1.7" fill="#fff" />
          <circle cx="10.8" cy="7.5" r="1.3" fill="#ef3340" />
        </svg>
      );
    case 'BR':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#009c3b" />
          <polygon points="10.5,2.2 18.2,7.5 10.5,12.8 2.8,7.5" fill="#ffdf00" />
          <circle cx="10.5" cy="7.5" r="2.8" fill="#002776" />
        </svg>
      );
    case 'MY':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#cc0001" />
          <path d="M0,2.8H21M0,6.2H21M0,9.6H21M0,13H21" stroke="#fff" strokeWidth="1.5" />
          <rect width="10.5" height="8.5" fill="#010066" />
          <circle cx="4.8" cy="4.2" r="2.1" fill="#ffcc00" />
          <circle cx="5.6" cy="4.2" r="1.7" fill="#010066" />
        </svg>
      );
    case 'PT':
      return (
        <svg {...common}>
          <rect width="8" height="15" fill="#006600" />
          <rect x="8" width="13" height="15" fill="#ff0000" />
          <circle cx="8" cy="7.5" r="2.6" fill="#ff0" />
        </svg>
      );
    case 'TR':
      return (
        <svg {...common}>
          <rect width="21" height="15" fill="#e30a17" />
          <circle cx="8.5" cy="7.5" r="3.4" fill="#fff" />
          <circle cx="9.6" cy="7.5" r="2.7" fill="#e30a17" />
        </svg>
      );
    case 'RU':
      return (
        <svg {...common}>
          <rect width="21" height="5" fill="#fff" />
          <rect y="5" width="21" height="5" fill="#0039a6" />
          <rect y="10" width="21" height="5" fill="#d52b1e" />
        </svg>
      );
    default:
      return (
        <span className="cc" title={label || cc}>
          {cc || 'GP'}
        </span>
      );
  }
}

const SHORT_TEAM_CODES = {
  mercedes: 'MER',
  ferrari: 'FER',
  mclaren: 'MCL',
  red_bull: 'RBR',
  aston_martin: 'AMR',
  alpine: 'ALP',
  williams: 'WIL',
  rb: 'RB',
  racing_bulls: 'RB',
  alphatauri: 'AT',
  haas: 'HAA',
  sauber: 'SAU',
  kick_sauber: 'SAU',
  alfa: 'ALF',
  audi: 'AUD',
  cadillac: 'CAD',
  renault: 'REN',
};

export function ConstructorMark({ constructorId, constructorName, teamColor }) {
  const cid = String(constructorId || '').toLowerCase();
  const label = constructorName || cid.toUpperCase();

  if (cid === 'mercedes') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <circle cx="8" cy="8" r="6.4" fill="none" stroke={teamColor} strokeWidth="1.25" />
        <path d="M8 2.2V8M8 8L3.2 11.4M8 8L12.8 11.4" stroke={teamColor} strokeWidth="1.25" />
      </svg>
    );
  }
  if (cid === 'ferrari') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <rect x="3" y="2" width="10" height="12" rx="2" fill="#facc15" />
        <path d="M3 4.2H13" stroke="#16a34a" strokeWidth="1.4" />
        <path d="M6.4 11.5L7.6 7.4L9.8 6L9.4 11.5Z" fill="#111" />
      </svg>
    );
  }
  if (cid === 'mclaren') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <path
          d="M2.2 10.6C5 6.8 9.2 4.6 13.8 5.2C11.4 6.6 9.8 8.3 8.8 10.6C7.6 8.9 5.3 9.2 2.2 10.6Z"
          fill={teamColor}
        />
      </svg>
    );
  }
  if (cid === 'red_bull') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <circle cx="8" cy="8" r="3.4" fill="#facc15" />
        <path d="M2.2 9.4L7 7.6L6.4 10.6ZM13.8 9.4L9 7.6L9.6 10.6Z" fill="#ef4444" />
      </svg>
    );
  }
  if (cid === 'alpine') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <path
          d="M2.5 12L8.4 3.4L10.5 3.4L7 9H12.5L13.5 12H11L10.3 10.2H5.6L4.4 12Z"
          fill={teamColor}
        />
      </svg>
    );
  }
  if (cid === 'aston_martin') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <path d="M1.5 6.5L8 8.6L14.5 6.5L12.6 10.4L8 9.4L3.4 10.4Z" fill={teamColor} />
      </svg>
    );
  }
  if (cid === 'audi') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 18 16" aria-hidden="true" title={label}>
        <circle cx="3.8" cy="8" r="2.2" fill="none" stroke={teamColor} strokeWidth="1.2" />
        <circle cx="6.6" cy="8" r="2.2" fill="none" stroke={teamColor} strokeWidth="1.2" />
        <circle cx="9.4" cy="8" r="2.2" fill="none" stroke={teamColor} strokeWidth="1.2" />
        <circle cx="12.2" cy="8" r="2.2" fill="none" stroke={teamColor} strokeWidth="1.2" />
      </svg>
    );
  }
  if (cid === 'cadillac') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <polygon
          points="3,3 13,3 11.5,11.5 8,13.5 4.5,11.5"
          fill="none"
          stroke={teamColor}
          strokeWidth="1.3"
        />
        <path d="M4.5 6.5H11.5M8 3.5V12.5" stroke={teamColor} strokeWidth="1" />
      </svg>
    );
  }
  if (cid === 'racing_bulls' || cid === 'rb') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <circle cx="8" cy="8" r="5.5" fill="none" stroke={teamColor} strokeWidth="1.3" />
        <path
          d="M5 10.5V5.5H8.5C9.7 5.5 10.3 6.1 10.3 7C10.3 7.8 9.7 8.4 8.5 8.4H5M8.2 8.4L10.6 10.5"
          stroke={teamColor}
          strokeWidth="1.25"
          fill="none"
        />
      </svg>
    );
  }
  if (cid === 'haas') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <path
          d="M3.5 3V13M12.5 3V13M3.5 8H12.5"
          stroke="#ef4444"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (cid === 'williams') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <path
          d="M2 5L4.8 11.5L8 6.4L11.2 11.5L14 5"
          fill="none"
          stroke={teamColor}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (cid === 'kick_sauber' || cid === 'sauber') {
    return (
      <svg className="gp-team-icon" viewBox="0 0 16 16" aria-hidden="true" title={label}>
        <rect
          x="3"
          y="3"
          width="10"
          height="10"
          rx="2.5"
          fill="none"
          stroke={teamColor}
          strokeWidth="1.5"
        />
        <path
          d="M6 5.5V10.5M6 8L10 5.5M6 8L10 10.5"
          stroke={teamColor}
          strokeWidth="1.35"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const tag = SHORT_TEAM_CODES[cid] || label.slice(0, 3).toUpperCase();
  return (
    <span className="gp-team-tag" style={{ color: teamColor }} title={label}>
      {tag}
    </span>
  );
}
