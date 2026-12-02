import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Leaf, MapPin } from 'lucide-react';
import { useLanguageSound } from '../../contexts/LanguageSoundContext';
import SurveyorCharacter from '../characters/SurveyorCharacter';

export default function AuthCharacterShell({
  pose = 'wave',
  greeting,
  hint,
  children,
}) {
  const { t } = useLanguageSound();
  const [cursorOffset, setCursorOffset] = useState({ x: 0, y: 0 });

  const activeMessage = hint || greeting;

  const handleMouseMove = (e) => {
    const x = (e.clientX / window.innerWidth - 0.5) * 2;
    const y = (e.clientY / window.innerHeight - 0.5) * 2;
    setCursorOffset({ x, y });
  };

  return (
    <div className="auth-scene-page" onMouseMove={handleMouseMove}>
      <div className="auth-scene-stage">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              color: '#FFFFFF',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            <ArrowLeft size={16} />
            <span className="brand-mark" style={{ width: 30, height: 30 }}>
              <Leaf size={15} />
            </span>
            <span>Smart Survey</span>
          </Link>

        </div>

        <div style={{ textAlign: 'center', margin: '24px 0' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
              fontSize: 12,
              marginBottom: 14,
            }}
          >
            <MapPin size={13} color="#91C9E6" />
            <span>{t.gpsTitle}: {t.gpsSubtitle}</span>
          </div>

          <div>
            <SurveyorCharacter
              pose={pose}
              cursorOffset={cursorOffset}
              fullBody
              size={195}
            />
          </div>

          <div className="auth-bubble-light caption-animate" key={activeMessage}>
            <div style={{ textAlign: 'left' }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#2F6F92',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Smart Survey Mascot
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{activeMessage}</div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'rgba(230, 243, 250, 0.78)', textAlign: 'center' }}>
          {t.brandSub} • {t.heroTagline}
        </div>
      </div>

      <div className="auth-scene-form-col">{children}</div>
    </div>
  );
}
