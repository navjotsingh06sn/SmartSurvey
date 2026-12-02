/**
 * Permanent Smart Survey Mascot — Exact Reference Character Asset:
 * - Warm expressive face, blinking & cursor-following eyes
 * - Dark brown hair with wavy high ponytail
 * - Deep emerald green cap (#153A52) with 4-bar SmartSurvey emblem
 * - Crisp white collared shirt with rolled sleeves
 * - Bright lime-mint safety vest with reflective bands
 * - Deep emerald backpack & shoulder straps
 * - Slate-dark tablet with glowing mint screen
 */
export default function SurveyorCharacter({
  pose = 'interview', // 'interview' | 'wave' | 'tap' | 'gesture' | 'walk'
  cursorOffset = { x: 0, y: 0 },
  size = 240,
  fullBody = false,
  onHover,
  onTabletHover,
  onClick,
  ariaLabel = 'SmartSurvey Mascot Surveyor',
}) {
  const eyeX = Math.max(-3.2, Math.min(3.2, cursorOffset.x * 3.2));
  const eyeY = Math.max(-2.2, Math.min(2.2, cursorOffset.y * 2.2));
  const headRotate = Math.max(-5, Math.min(5, cursorOffset.x * 4.5));
  const handShiftX = Math.max(-4, Math.min(4, cursorOffset.x * 4));
  const showLegs = fullBody || pose === 'walk';

  return (
    <svg
      width={size}
      height={showLegs ? size * 1.38 : size * 1.15}
      viewBox={showLegs ? '0 0 260 360' : '0 0 260 300'}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`surveyor-svg pose-${pose}`}
      onMouseEnter={onHover}
      onClick={onClick}
      role="img"
      aria-label={ariaLabel}
      style={{ cursor: onClick || onHover ? 'pointer' : 'default', overflow: 'visible' }}
    >
      <defs>
        <linearGradient id="efLimeVestGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#B4F042" />
          <stop offset="55%" stopColor="#81DB4F" />
          <stop offset="100%" stopColor="#269A64" />
        </linearGradient>
        <linearGradient id="efCapGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2A6788" />
          <stop offset="100%" stopColor="#153A52" />
        </linearGradient>
        <linearGradient id="efBackpackGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0A5C46" />
          <stop offset="100%" stopColor="#0D2433" />
        </linearGradient>
        <linearGradient id="efScreenGlow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E6F3FA" />
          <stop offset="100%" stopColor="#91C9E6" />
        </linearGradient>
        <filter id="efSoftShadow" x1="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#153A52" floodOpacity="0.22" />
        </filter>
      </defs>

      {/* Ground Shadow */}
      <ellipse
        cx="130"
        cy={showLegs ? 346 : 285}
        rx="64"
        ry="10"
        fill="#153A52"
        fillOpacity="0.2"
      />

      {/* Legs (visible in fullBody or walk pose) */}
      {showLegs && (
        <g className={pose === 'walk' ? 'surveyor-legs-walk' : ''}>
          <g className={pose === 'walk' ? 'leg-left' : ''} style={{ transformOrigin: '112px 266px' }}>
            <rect x="98" y="264" width="24" height="72" rx="10" fill="#1E3A5F" />
            <ellipse cx="109" cy="340" rx="15" ry="7" fill="#153A52" />
          </g>
          <g className={pose === 'walk' ? 'leg-right' : ''} style={{ transformOrigin: '148px 266px' }}>
            <rect x="138" y="264" width="24" height="72" rx="10" fill="#162E4D" />
            <ellipse cx="151" cy="340" rx="15" ry="7" fill="#153A52" />
          </g>
        </g>
      )}

      {/* Entire upper body wrapper for subtle walking bob */}
      <g className={pose === 'walk' ? 'surveyor-walk-bob' : ''}>
        {/* Deep Emerald Backpack behind torso */}
        <g filter="url(#efSoftShadow)">
          <rect x="64" y="148" width="42" height="96" rx="16" fill="url(#efBackpackGrad)" />
          <rect x="68" y="166" width="22" height="38" rx="8" fill="#2A6788" opacity="0.7" />
        </g>

        {/* Torso / White Collared Shirt + Rolled Sleeves + Bright Lime Safety Vest */}
        <g className="surveyor-torso" filter="url(#efSoftShadow)">
          {/* White collared shirt */}
          <path
            d="M80 162 C80 144 100 138 130 138 C160 138 180 144 180 162 L186 258 C186 267 179 272 170 272 L90 272 C81 272 74 267 74 258 Z"
            fill="#FFFFFF"
            stroke="#DCE7E0"
            strokeWidth="2"
          />
          <path d="M110 138 L130 160 L150 138" fill="#F7FAF7" stroke="#C3D4CA" strokeWidth="2" />

          {/* Bright Lime-Green Safety Vest */}
          <path d="M84 146 L114 140 L122 272 L76 272 L80 162 Z" fill="url(#efLimeVestGrad)" />
          <path d="M176 146 L146 140 L138 272 L184 272 L180 162 Z" fill="url(#efLimeVestGrad)" />
          {/* Vest center seam / zipper */}
          <line x1="130" y1="160" x2="130" y2="272" stroke="#2F6F92" strokeWidth="2" opacity="0.45" />

          {/* Backpack shoulder straps over vest */}
          <path d="M92 142 C88 164 88 188 94 210" stroke="#153A52" strokeWidth="8" strokeLinecap="round" opacity="0.88" />
          <path d="M168 142 C172 164 172 188 166 210" stroke="#153A52" strokeWidth="8" strokeLinecap="round" opacity="0.88" />

          {/* Reflective mint-silver horizontal stripes */}
          <rect x="78" y="216" width="42" height="9" rx="3" fill="#E6F3FA" opacity="0.95" />
          <rect x="140" y="216" width="42" height="9" rx="3" fill="#E6F3FA" opacity="0.95" />
          <rect x="77" y="234" width="43" height="7" rx="3" fill="#E6F3FA" opacity="0.86" />
          <rect x="140" y="234" width="43" height="7" rx="3" fill="#E6F3FA" opacity="0.86" />

          {/* Vest ID Badge */}
          <rect x="148" y="168" width="24" height="15" rx="3" fill="#FFFFFF" stroke="#153A52" strokeWidth="1.5" />
          <rect x="152" y="172" width="11" height="3" rx="1" fill="#2F6F92" />
          <rect x="152" y="177" width="16" height="2.5" rx="1" fill="#91C9E6" />
        </g>

        {/* Left Arm (waves, gestures toward form, or supports tablet) */}
        <g
          className={`surveyor-left-arm ${
            pose === 'wave' ? 'arm-wave' : pose === 'gesture' ? 'arm-gesture' : ''
          }`}
          style={{ transformOrigin: '80px 162px' }}
        >
          {pose === 'wave' ? (
            <g>
              <path d="M80 162 C62 150 52 132 52 114" stroke="#FFFFFF" strokeWidth="16" strokeLinecap="round" />
              <path d="M52 114 L52 94" stroke="#F4C7A1" strokeWidth="12" strokeLinecap="round" />
              <circle cx="52" cy="89" r="10" fill="#F4C7A1" />
            </g>
          ) : pose === 'gesture' ? (
            <g>
              <path d="M82 162 C58 164 40 156 26 148" stroke="#FFFFFF" strokeWidth="16" strokeLinecap="round" />
              <circle cx="20" cy="146" r="10" fill="#F4C7A1" />
            </g>
          ) : (
            <g>
              <path d="M82 162 C68 184 74 202 96 206" stroke="#FFFFFF" strokeWidth="15" strokeLinecap="round" />
              <circle cx="101" cy="206" r="8.5" fill="#F4C7A1" />
            </g>
          )}
        </g>

        {/* Head, Wavy Ponytail & Emerald Cap */}
        <g
          className="surveyor-head"
          style={{
            transform: `rotate(${headRotate}deg)`,
            transformOrigin: '130px 135px',
            transition: 'transform 0.18s ease-out',
          }}
        >
          {/* Full wavy dark-brown ponytail flowing behind */}
          <path
            d="M90 84 C54 88 44 128 56 164 C66 172 78 156 80 132 C82 114 90 100 96 94 Z"
            fill="#3B2314"
          />
          <path
            d="M84 94 C64 108 58 134 66 154"
            stroke="#543320"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />

          {/* Neck */}
          <rect x="119" y="122" width="22" height="22" rx="9" fill="#EAB892" />

          {/* Ears */}
          <circle cx="94" cy="96" r="7" fill="#F4C7A1" />
          <circle cx="166" cy="96" r="7" fill="#F4C7A1" />

          {/* Face */}
          <rect x="94" y="54" width="72" height="76" rx="34" fill="#F7CFAF" />

          {/* Side-swept dark brown bangs */}
          <path
            d="M93 86 C94 54 114 46 132 46 C152 46 167 58 167 86 C156 72 142 66 126 68 C110 70 101 76 93 86 Z"
            fill="#4A2C1A"
          />

          {/* Eyebrows */}
          <path d="M106 82 Q115 77 123 82" stroke="#3B2314" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M137 82 Q145 77 154 82" stroke="#3B2314" strokeWidth="2.4" strokeLinecap="round" />

          {/* Expressive Eyes with blinking & cursor-following pupils */}
          <g className="surveyor-eyes">
            <ellipse cx="115" cy="94" rx="7" ry="7.4" fill="#FFFFFF" />
            <circle cx={115 + eyeX} cy={94 + eyeY} r="4.1" fill="#2A1B12" />
            <circle cx={116.5 + eyeX} cy={92.2 + eyeY} r="1.4" fill="#FFFFFF" />

            <ellipse cx="145" cy="94" rx="7" ry="7.4" fill="#FFFFFF" />
            <circle cx={145 + eyeX} cy={94 + eyeY} r="4.1" fill="#2A1B12" />
            <circle cx={146.5 + eyeX} cy={92.2 + eyeY} r="1.4" fill="#FFFFFF" />
          </g>

          {/* Warm Blush & Smile */}
          <ellipse cx="105" cy="105" rx="6" ry="3.2" fill="#F29E8E" opacity="0.48" />
          <ellipse cx="155" cy="105" rx="6" ry="3.2" fill="#F29E8E" opacity="0.48" />
          <path
            d="M119 109 Q130 119 141 109"
            stroke="#9A4834"
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />

          {/* Deep Emerald Cap */}
          <path d="M90 68 C90 40 108 26 130 26 C152 26 170 40 170 68 Z" fill="url(#efCapGrad)" />
          {/* Cap Visor */}
          <path d="M88 67 Q134 56 186 73 Q158 78 128 73 Q102 70 88 67 Z" fill="#0D2433" />
          {/* Cap 4-bar SmartSurvey Emblem (matching reference) */}
          <rect x="119" y="50" width="3" height="7" rx="1.2" fill="#E6F3FA" />
          <rect x="124" y="46" width="3" height="11" rx="1.2" fill="#91C9E6" />
          <rect x="129" y="43" width="3" height="14" rx="1.2" fill="#E6F3FA" />
          <rect x="134" y="39" width="3" height="18" rx="1.2" fill="#91C9E6" />
        </g>

        {/* Tablet & Right Tapping Hand */}
        <g
          className="surveyor-tablet-group"
          onMouseEnter={onTabletHover}
          style={{
            transform: `translate(${handShiftX * 0.5}px, 0px)`,
            transition: 'transform 0.2s ease-out',
          }}
        >
          <rect
            x="104"
            y="184"
            width="76"
            height="56"
            rx="8"
            fill="#1E293B"
            stroke="#153A52"
            strokeWidth="2"
            transform="rotate(-8 142 212)"
          />
          <rect
            x="110"
            y="190"
            width="64"
            height="44"
            rx="4"
            fill="url(#efScreenGlow)"
            transform="rotate(-8 142 212)"
          />
          <g transform="rotate(-8 142 212)">
            <rect x="116" y="197" width="30" height="4" rx="2" fill="#153A52" opacity="0.82" />
            <rect x="116" y="205" width="46" height="3" rx="1.5" fill="#2F6F92" opacity="0.68" />
            <rect x="116" y="212" width="38" height="3" rx="1.5" fill="#2F6F92" opacity="0.68" />
            <circle cx="159" cy="219" r="7.5" fill="#2F6F92" />
            <path
              d="M155.5 219 L158 221.5 L163 216.5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Right Arm (rolled white cuff + hand tapping tablet) */}
          <g className={pose === 'tap' || pose === 'interview' || pose === 'walk' ? 'hand-tap' : ''}>
            <path d="M180 162 C194 188 186 212 165 214" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
            <circle cx="160" cy="214" r="8.5" fill="#F4C7A1" />
          </g>
        </g>
      </g>
    </svg>
  );
}
