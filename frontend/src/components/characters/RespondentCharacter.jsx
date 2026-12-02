/**
 * Distinct Respondent Characters for Realistic Field Interview Scenes.
 * Variants: 'farmer' | 'shopkeeper' | 'student'
 */
const VARIANTS = {
  farmer: {
    skin: '#E6B28A',
    hair: '#2D241E',
    shirt: '#F59E0B',
    accent: '#153A52',
    hatColor: '#D97706',
    hasTurbanOrCap: true,
  },
  shopkeeper: {
    skin: '#F0C09B',
    hair: '#3B2314',
    shirt: '#0EA5E9',
    accent: '#E6F3FA',
    hatColor: null,
    hasTurbanOrCap: false,
  },
  student: {
    skin: '#E9B994',
    hair: '#1E293B',
    shirt: '#2F6F92',
    accent: '#E6F3FA',
    hatColor: null,
    hasTurbanOrCap: false,
  },
};

export default function RespondentCharacter({
  variant = 'farmer',
  speaking = false,
  size = 185,
  onClick,
}) {
  const palette = VARIANTS[variant] || VARIANTS.farmer;

  return (
    <svg
      width={size}
      height={size * 1.15}
      viewBox="0 0 200 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`respondent-svg ${speaking ? 'is-speaking' : ''}`}
      onClick={onClick}
      role="img"
      aria-label={`Field respondent (${variant})`}
      style={{ cursor: onClick ? 'pointer' : 'default', overflow: 'visible' }}
    >
      <ellipse cx="100" cy="218" rx="46" ry="8" fill="#153A52" fillOpacity="0.16" />

      {/* Body */}
      <path
        d="M58 140 C58 122 76 116 100 116 C124 116 142 122 142 140 L146 210 L54 210 Z"
        fill={palette.shirt}
      />
      <path d="M84 116 L100 132 L116 116" fill={palette.accent} opacity="0.85" />

      {/* Expressive hand */}
      <g className={speaking ? 'respondent-gesture' : ''}>
        <path d="M58 142 C40 152 38 168 50 174" stroke={palette.shirt} strokeWidth="13" strokeLinecap="round" />
        <circle cx="52" cy="176" r="7.5" fill={palette.skin} />
      </g>

      {/* Head */}
      <g className="respondent-head">
        <rect x="91" y="100" width="18" height="18" rx="7" fill={palette.skin} />
        <rect x="68" y="44" width="64" height="64" rx="28" fill={palette.skin} />

        {palette.hasTurbanOrCap ? (
          <path d="M64 62 C64 36 82 26 100 26 C118 26 136 36 136 62 Z" fill={palette.hatColor} />
        ) : (
          <path
            d="M68 68 C68 42 84 36 100 36 C116 36 132 42 132 68 C122 56 110 52 100 52 C90 52 78 56 68 68 Z"
            fill={palette.hair}
          />
        )}

        {/* Eyes */}
        <circle cx="87" cy="76" r="3.4" fill="#1F2937" />
        <circle cx="113" cy="76" r="3.4" fill="#1F2937" />

        {/* Mouth (animates when speaking) */}
        {speaking ? (
          <ellipse cx="100" cy="92" rx="6" ry="4" fill="#88392A" />
        ) : (
          <path d="M91 91 Q100 98 109 91" stroke="#88392A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        )}
      </g>
    </svg>
  );
}
