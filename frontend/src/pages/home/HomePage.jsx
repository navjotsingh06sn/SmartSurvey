import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Landmark,
  Leaf,
  Lock,
  MapPin,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import RespondentCharacter from '../../components/characters/RespondentCharacter';
import SurveyorCharacter from '../../components/characters/SurveyorCharacter';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguageSound } from '../../contexts/LanguageSoundContext';

const INTERVIEW_PHASES = ['asking', 'listening', 'answering', 'marking'];

export default function HomePage() {
  const { user } = useAuth();
  const { t } = useLanguageSound();

  const stageRef = useRef(null);
  const [cursorOffset, setCursorOffset] = useState({ x: 0, y: 0 });
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [respondentIdx, setRespondentIdx] = useState(0);
  const [hoverMessage, setHoverMessage] = useState('');
  const [surveyorPose, setSurveyorPose] = useState('interview');
  const [collectedCount, setCollectedCount] = useState(1);

  const currentPhase = INTERVIEW_PHASES[phaseIdx];
  const respondents = t.respondents;
  const currentRespondent = respondents[respondentIdx % respondents.length];

  useEffect(() => {
    const timer = setInterval(() => {
      setPhaseIdx((prev) => {
        const next = (prev + 1) % INTERVIEW_PHASES.length;
        if (next === 3) {
          setCollectedCount((c) => c + 1);
        }
        return next;
      });
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  const activeCaption = hoverMessage || t.interviewSteps[currentPhase];

  const handleMouseMove = (e) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setCursorOffset({ x, y });
  };

  const handleNextRespondent = () => {
    setRespondentIdx((prev) => (prev + 1) % respondents.length);
    setPhaseIdx(0);
    setHoverMessage('');
  };

  const effectivePose =
    surveyorPose !== 'interview'
      ? surveyorPose
      : currentPhase === 'marking'
        ? 'tap'
        : currentPhase === 'asking'
          ? 'wave'
          : currentPhase === 'listening'
            ? 'walk'
            : 'interview';

  return (
    <div className="landing-shell" onMouseMove={handleMouseMove} ref={stageRef}>
      {/* 1. HERO SECTION with Natural Landscape, Glowing Route & Mascot Scene */}
      <section className="landing-hero" id="home">
        {/* Subtle Natural Landscape & Survey Route Backdrop */}
        <svg
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            width: '100%',
            height: 220,
            opacity: 0.28,
            pointerEvents: 'none',
          }}
        >
          <path
            d="M0,224 C220,160 440,260 720,190 C1000,120 1240,210 1440,165 L1440,320 L0,320 Z"
            fill="#2A6788"
          />
          <path
            d="M0,265 C300,210 560,295 900,235 C1180,188 1320,250 1440,220 L1440,320 L0,320 Z"
            fill="#91C9E6"
            fillOpacity="0.45"
          />
          <path
            d="M80,250 Q420,120 760,210 T1380,145"
            stroke="#E6F3FA"
            strokeWidth="3"
            fill="none"
            className="survey-route-line"
          />
        </svg>

        <header className="landing-nav">
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              color: '#fff',
              textDecoration: 'none',
            }}
          >
            <div className="brand-mark">
              <Leaf size={18} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: '-0.02em' }}>Smart Survey</span>
          </Link>

          <nav className="landing-nav-links" aria-label="Primary">
            <a href="#home">{t.navHome}</a>
            <a href="#how-it-works">{t.navHowItWorks}</a>
            <a href="#features">{t.navFeatures}</a>
            <a href="#benefits">{t.navBenefits}</a>
            <a href="#faq">{t.navFaq}</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {!user && (
              <>
                <Link to="/login" className="btn hero-cta-secondary" style={{ padding: '8px 15px', fontSize: 13.5 }}>
                  {t.navLogin}
                </Link>
                <Link to="/register" className="btn hero-cta-primary" style={{ padding: '8px 16px', fontSize: 13.5 }}>
                  {t.navGetStarted} <ArrowRight size={15} />
                </Link>
              </>
            )}
          </div>
        </header>

        <div className="hero-inner">
          <div>
            <div className="hero-badge">
              <ShieldCheck size={15} />
              <span>{t.brandSub}</span>
            </div>
            <h1 className="hero-h1">{t.heroTitle}</h1>
            <p className="hero-lead">{t.heroSubtitle}</p>

            <div className="hero-cta-row">
              <Link
                to="/register"
                className="btn hero-cta-primary"
                onMouseEnter={() => setHoverMessage(t.registerGreeting)}
                onMouseLeave={() => setHoverMessage('')}
              >
                {t.navGetStarted} <ArrowRight size={16} />
              </Link>
              <Link
                to="/login"
                className="btn hero-cta-secondary"
                onMouseEnter={() => setHoverMessage(t.loginGreeting)}
                onMouseLeave={() => setHoverMessage('')}
              >
                <User size={16} /> {t.navLogin}
              </Link>
            </div>

            <div style={{ fontSize: 14, color: 'var(--ef-soft-mint)', fontStyle: 'italic', opacity: 0.92 }}>
              {t.heroTagline}
            </div>
          </div>

          {/* Interactive Mascot & Field Interview Stage */}
          <div className="character-stage">
            <div className="floating-session-pill">
              <span style={{ width: 8, height: 8, borderRadius: 99, background: '#91C9E6' }} />
              {t.sessionTitle}: {t.sessionActive} • #{collectedCount}
            </div>

            <div
              className="floating-gps-card"
              onMouseEnter={() => setHoverMessage(t.hoverGps)}
              onMouseLeave={() => setHoverMessage('')}
            >
              <div className="gps-pin-pulse" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 12.5 }}>{t.gpsTitle}</div>
                <div style={{ color: '#2F6F92', fontWeight: 600, fontSize: 11.5 }}>
                  <CheckCircle2 size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {t.gpsSubtitle}
                </div>
              </div>
            </div>

            <div
              className="floating-map-card"
              onMouseEnter={() => setHoverMessage(t.hoverGps)}
              onMouseLeave={() => setHoverMessage('')}
              title={t.gpsTitle}
            >
              <svg width="146" height="92" viewBox="0 0 146 92" fill="none">
                <rect width="146" height="92" fill="#E6F3FA" />
                <path d="M0 28 L146 18 M0 62 L146 72 M46 0 L58 92 M104 0 L94 92" stroke="#FFFFFF" strokeWidth="4" />
                <polygon
                  points="44,24 106,20 116,68 40,74"
                  fill="#91C9E6"
                  fillOpacity="0.35"
                  stroke="#2F6F92"
                  strokeWidth="1.5"
                  strokeDasharray="3 2"
                />
                <path d="M22 68 Q62 40 114 34" stroke="#153A52" strokeWidth="2" fill="none" className="survey-route-line" />
                <circle cx="78" cy="46" r="14" fill="#91C9E6" fillOpacity="0.35" />
                <circle cx="78" cy="46" r="6" fill="#153A52" stroke="#FFFFFF" strokeWidth="2" />
              </svg>
            </div>

            <div className="stage-actors">
              <div
                onMouseEnter={() => {
                  setSurveyorPose('wave');
                  setHoverMessage(t.hoverSurveyor);
                }}
                onMouseLeave={() => {
                  setSurveyorPose('interview');
                  setHoverMessage('');
                }}
              >
                <SurveyorCharacter
                  pose={effectivePose}
                  cursorOffset={cursorOffset}
                  fullBody
                  size={185}
                  onTabletHover={() => setHoverMessage(t.hoverTablet)}
                  onClick={() => setPhaseIdx((p) => (p + 1) % INTERVIEW_PHASES.length)}
                />
              </div>

              <div
                onMouseEnter={() => setHoverMessage(`${currentRespondent.name} — ${currentRespondent.topic}`)}
                onMouseLeave={() => setHoverMessage('')}
              >
                <RespondentCharacter
                  variant={currentRespondent.id}
                  speaking={currentPhase === 'answering'}
                  size={155}
                  onClick={handleNextRespondent}
                />
              </div>
            </div>

            {/* Animated Text Speech Bubble (Captions Only, No Audio) */}
            <div className="speech-caption-box caption-animate" key={`${currentPhase}-${hoverMessage}`}>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#2F6F92',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {currentPhase === 'answering' ? currentRespondent.name : 'Smart Survey Mascot'} •{' '}
                  {currentRespondent.topic}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 500, marginTop: 2 }}>{activeCaption}</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flexShrink: 0 }}
                onClick={handleNextRespondent}
              >
                {t.nextInterviewBtn}
              </button>
            </div>
          </div>
        </div>

        {/* 4 Glass Highlight Cards */}
        <div className="hero-highlights">
          {t.highlights.map((h, i) => {
            const icons = [ShieldCheck, Users, ClipboardList, Lock];
            const Icon = icons[i] || ShieldCheck;
            return (
              <div className="highlight-glass" key={h.title}>
                <div className="highlight-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14.5 }}>{h.title}</div>
                  <div style={{ fontSize: 12.5, color: 'rgba(230,243,250,0.8)' }}>{h.desc}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trusted Organizations Strip */}
      <div style={{ background: '#102B3C', color: '#E6F3FA', padding: '16px 24px', textAlign: 'center', fontSize: 13 }}>
        <div style={{ opacity: 0.78, marginBottom: 8 }}>Trusted by Organizations</div>
        <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 28, fontWeight: 600 }}>
          <span><Landmark size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Government</span>
          <span><Building2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Research Teams</span>
          <span><Users size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />NGOs</span>
          <span><GraduationCap size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Institutions</span>
        </div>
      </div>

      {/* 2. HOW IT WORKS (Soft Mint Band) */}
      <div className="landing-band-mint">
        <section className="landing-section" id="how-it-works">
          <h2 className="landing-section-title">{t.howItWorksTitle}</h2>
          <p className="landing-section-sub">{t.howItWorksSub}</p>
          <div className="grid-4-fixed">
            {t.howSteps.map((s) => (
              <div className="mint-card" key={s.step}>
                <span className="badge badge-info" style={{ marginBottom: 10 }}>{s.step}</span>
                <h3 className="card-title" style={{ marginBottom: 6 }}>{s.title}</h3>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. PLATFORM FEATURES (Deep Emerald Forest Band - 2x2 Balanced Grid) */}
      <div className="landing-band-emerald">
        <section className="landing-section" id="features">
          <h2 className="landing-section-title">{t.featuresTitle}</h2>
          <p className="landing-section-sub">{t.featuresSub}</p>
          <div className="grid-2-fixed">
            {t.featuresList.map((f) => (
              <div className="emerald-glass-card" key={f.title}>
                <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600, color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MapPin size={16} color="#91C9E6" />
                  {f.title}
                </h3>
                <p style={{ margin: 0, fontSize: 14, color: 'rgba(230, 243, 250, 0.85)' }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 4. ADMIN & SURVEYOR BENEFITS */}
      <div className="landing-band-mint">
        <section className="landing-section" id="benefits">
          <h2 className="landing-section-title">{t.benefitsTitle}</h2>
          <p className="landing-section-sub">{t.benefitsSub}</p>
          <div className="grid-2-fixed">
            <div className="mint-card" style={{ borderTop: '3px solid var(--ef-deep-emerald)' }}>
              <h3 className="card-title">{t.adminBenefitsTitle}</h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 14, display: 'grid', gap: 10 }}>
                {t.adminBenefits.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
            <div className="mint-card" style={{ borderTop: '3px solid var(--ef-forest-green)' }}>
              <h3 className="card-title">{t.surveyorBenefitsTitle}</h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 14, display: 'grid', gap: 10 }}>
                {t.surveyorBenefits.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>

      {/* 5. DASHBOARD PREVIEW & 6. STATISTICS */}
      <section className="landing-section">
        <div
          className="card"
          style={{
            background: 'radial-gradient(circle at 85% 25%, #2F6F92 0%, #153A52 78%)',
            color: '#FFFFFF',
            marginBottom: 32,
            border: '1px solid rgba(145, 201, 230, 0.3)',
            padding: '28px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
            <div style={{ maxWidth: 420 }}>
              <span className="hero-badge" style={{ marginBottom: 12 }}>
                <CheckCircle2 size={14} /> {t.sessionTitle}: {t.sessionActive}
              </span>
              <h2 style={{ margin: '0 0 8px', fontSize: 24 }}>{t.previewTitle}</h2>
              <p style={{ margin: '0 0 18px', color: 'rgba(230,243,250,0.88)', fontSize: 14 }}>{t.previewSub}</p>
              <Link to="/login" className="btn hero-cta-primary">
                {t.navLogin} <ArrowRight size={15} />
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
              <div className="preview-mockup-panel">
                <div className="preview-kpi-row">
                  <div className="preview-kpi-box">
                    <div style={{ fontSize: 10, color: '#E6F3FA', opacity: 0.8 }}>SURVEYS</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#91C9E6' }}>24</div>
                  </div>
                  <div className="preview-kpi-box">
                    <div style={{ fontSize: 10, color: '#E6F3FA', opacity: 0.8 }}>ACTIVE</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#FFFFFF' }}>14</div>
                  </div>
                  <div className="preview-kpi-box">
                    <div style={{ fontSize: 10, color: '#E6F3FA', opacity: 0.8 }}>GPS LIVE</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#91C9E6' }}>98%</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 54, paddingTop: 6 }}>
                  {[36, 54, 42, 72, 60, 88, 76].map((h, i) => (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        height: `${h}%`,
                        borderRadius: '4px 4px 0 0',
                        background: i % 2 === 0 ? '#91C9E6' : '#E6F3FA',
                        opacity: 0.88,
                      }}
                    />
                  ))}
                </div>
              </div>

              <SurveyorCharacter pose="tap" cursorOffset={cursorOffset} size={115} />
            </div>
          </div>
        </div>

        <h2 className="landing-section-title">{t.statsTitle}</h2>
        <div className="grid-4-fixed" style={{ marginTop: 18 }}>
          {t.statsItems.map((st) => (
            <div className="mint-card stat-card" key={st.label}>
              <div className="stat-value" style={{ color: 'var(--ef-forest-green)' }}>{st.value}</div>
              <div className="stat-label">{st.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. FAQS (Soft Mint Band - 3 Balanced Columns) */}
      <div className="landing-band-mint">
        <section className="landing-section" id="faq">
          <h2 className="landing-section-title">{t.faqTitle}</h2>
          <div className="grid-3-fixed" style={{ marginTop: 18 }}>
            {t.faqs.map((item) => (
              <div className="mint-card" key={item.q}>
                <h3 className="card-title" style={{ fontSize: 15, marginBottom: 8 }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 8. FOOTER */}
      <footer style={{ background: '#0D2433', color: '#E6F3FA', padding: '28px 24px', borderTop: '1px solid rgba(145,201,230,0.2)' }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-mark"><Leaf size={16} /></div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#FFFFFF' }}>Smart Survey</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>{t.footerTagline}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', fontSize: 13 }}>
            <Link to="/login" style={{ color: '#E6F3FA' }}>{t.navLogin}</Link>
            <Link to="/register" style={{ color: '#91C9E6', fontWeight: 600 }}>{t.navGetStarted}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
