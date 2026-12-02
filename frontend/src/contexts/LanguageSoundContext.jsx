import { createContext, useContext, useEffect, useState } from 'react';

const LanguageContext = createContext(null);

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
  { code: 'hi', label: 'हिन्दी' },
];

export const TRANSLATIONS = {
  en: {
    brandSub: 'Smart • Secure • Reliable',
    navHome: 'Home',
    navHowItWorks: 'How It Works',
    navFeatures: 'Features',
    navBenefits: 'Benefits',
    navFaq: 'FAQ',
    navLogin: 'Login',
    navGetStarted: 'Get Started',
    navDashboard: 'Dashboard',
    heroTitle: 'Smart Survey & Live Field Survey Management System',
    heroSubtitle:
      'Create surveys, assign surveyors, collect responses and monitor field activities with GPS tracking.',
    heroTagline: 'Survey Smarter... Grow Better...',
    gpsTitle: 'GPS Tracking',
    gpsSubtitle: 'Inside Assigned Area',
    sessionTitle: 'Field Session',
    sessionActive: 'Active',
    nextInterviewBtn: 'Next Respondent',
    captionsLabel: 'Captions',
    loginGreeting: "Hiii! Welcome back, buddy. Let's start our work!",
    registerGreeting: "Ready to begin? Let's start your journey!",
    hoverSurveyor: 'Hi! Move your cursor around — my eyes follow you while I record field data!',
    hoverTablet: 'Every answer is validated on my tablet and queued offline via IndexedDB.',
    hoverGps: 'GPS routes and pins operate strictly during active field sessions with permission.',
    hoverEmail: 'Enter your registered email address to sign in to your workspace.',
    hoverPassword: 'Protected with Argon2 password hashing and rotating JWT tokens.',
    hoverRole: 'Pick Surveyor for field data, Collaborator for analytics, or initial Admin.',
    interviewSteps: {
      asking: 'Hi! Could you share how clean water access is in your neighborhood?',
      listening: 'Listening carefully and verifying your field zone on the map...',
      answering: 'Yes! Morning supply is much better and cleaner this season.',
      marking: 'Recorded on my tablet! Response synced with your GPS location pin.',
    },
    respondents: [
      { id: 'farmer', name: 'Harpreet (Farmer)', topic: 'Rural Water & Crop Survey' },
      { id: 'shopkeeper', name: 'Meera (Shopkeeper)', topic: 'Local Market Access Survey' },
      { id: 'student', name: 'Arjun (Student)', topic: 'Community Digital Literacy' },
    ],
    highlights: [
      { title: 'Verified Onboarding', desc: 'Secure and trusted access control' },
      { title: 'Role-Based Control', desc: 'Manage roles and permissions' },
      { title: 'Survey Lifecycle', desc: 'Create, assign and analyze surveys' },
      { title: 'Privacy First', desc: 'Your data is always protected' },
    ],
    howItWorksTitle: 'How Smart Survey Works',
    howItWorksSub: 'Four connected stages from survey design to verified ReportLab PDF insights.',
    howSteps: [
      { step: '01', title: 'Design Dynamic Surveys', desc: 'Build 10+ question types with version control and instant publishing.' },
      { step: '02', title: 'Assign Field Teams', desc: 'Dispatch surveys to approved surveyors with priorities and deadlines.' },
      { step: '03', title: 'Collect Online or Offline', desc: 'Capture field and anonymous responses with IndexedDB offline sync.' },
      { step: '04', title: 'Track & Analyze Live', desc: 'Monitor active GPS routes on OpenStreetMap and export PDF reports.' },
    ],
    featuresTitle: 'Platform Features',
    featuresSub: 'Engineered for high-reliability government, research, and field operations.',
    featuresList: [
      { title: 'Dynamic Survey Builder', desc: 'Text, choice, rating, date, number, and image upload questions with versioning.' },
      { title: 'Live GPS & Route History', desc: 'Session-scoped WebSocket location pings and OpenStreetMap route polylines.' },
      { title: 'Offline-First IndexedDB Sync', desc: 'Zero data loss in low-connectivity areas with duplicate prevention.' },
      { title: 'Teams & Collaborator Access', desc: 'Granular permissions for analytics, live maps, and PDF report exports.' },
    ],
    benefitsTitle: 'Built for Admins & Field Surveyors',
    benefitsSub: 'Every role gets a focused, real-time workspace.',
    adminBenefitsTitle: 'For Administrators',
    adminBenefits: [
      'Real-time PostgreSQL KPIs and overdue assignment tracking',
      'Live WebSocket map of active surveyors and field visits',
      'One-click ReportLab PDF survey analytics generation',
    ],
    surveyorBenefitsTitle: 'For Field Surveyors',
    surveyorBenefits: [
      'Mobile-first workspace with clear priorities and deadlines',
      'Explicit Start / End Field Session GPS privacy control',
      'Automatic IndexedDB sync when internet returns',
    ],
    previewTitle: 'Live Dashboard Preview',
    previewSub: 'Real-time visibility across surveys, assignments, and field sessions.',
    statsTitle: 'Platform Capabilities at a Glance',
    statsItems: [
      { value: '10+', label: 'Question Types Supported' },
      { value: '100%', label: 'Offline Sync Idempotency' },
      { value: '3', label: 'Role-Based Workspaces' },
      { value: 'PDF', label: 'ReportLab Instant Exports' },
    ],
    faqTitle: 'Frequently Asked Questions',
    faqs: [
      { q: 'Can respondents submit anonymously without accounts?', a: 'Yes. Every published survey provides a public link (/s/slug) for anonymous submissions.' },
      { q: 'Is GPS tracked in the background?', a: 'Never. GPS tracking runs only while a surveyor explicitly starts an active field session.' },
      { q: 'What happens when field workers lose internet?', a: 'Surveys cache locally in IndexedDB and queued responses auto-sync without duplicates once online.' },
    ],
    footerTagline: 'Emerald Forest Field Intelligence • PostgreSQL + FastAPI + React',
  },
  pa: {
    brandSub: 'ਸਮਾਰਟ • ਸੁਰੱਖਿਅਤ • ਭਰੋਸੇਮੰਦ',
    navHome: 'ਮੁੱਖ ਪੰਨਾ',
    navHowItWorks: 'ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ',
    navFeatures: 'ਵਿਸ਼ੇਸ਼ਤਾਵਾਂ',
    navBenefits: 'ਲਾਭ',
    navFaq: 'ਸਵਾਲ-ਜਵਾਬ',
    navLogin: 'ਲੌਗਇਨ',
    navGetStarted: 'ਸ਼ੁਰੂ ਕਰੋ',
    navDashboard: 'ਡੈਸ਼ਬੋਰਡ',
    heroTitle: 'ਸਮਾਰਟ ਸਰਵੇ ਅਤੇ ਲਾਈਵ ਫੀਲਡ ਸਰਵੇ ਪ੍ਰਬੰਧਨ ਸਿਸਟਮ',
    heroSubtitle:
      'ਸਰਵੇ ਬਣਾਓ, ਸਰਵੇਅਰ ਨਿਯੁਕਤ ਕਰੋ, ਜਵਾਬ ਇਕੱਠੇ ਕਰੋ ਅਤੇ GPS ਟਰੈਕਿੰਗ ਨਾਲ ਫੀਲਡ ਗਤੀਵਿਧੀਆਂ ਦੀ ਨਿਗਰਾਨੀ ਕਰੋ।',
    heroTagline: 'ਸਮਾਰਟ ਸਰਵੇ ਕਰੋ... ਬਿਹਤਰ ਵਧੋ...',
    gpsTitle: 'GPS ਟਰੈਕਿੰਗ',
    gpsSubtitle: 'ਨਿਰਧਾਰਤ ਖੇਤਰ ਦੇ ਅੰਦਰ',
    sessionTitle: 'ਫੀਲਡ ਸੈਸ਼ਨ',
    sessionActive: 'ਸਰਗਰਮ',
    nextInterviewBtn: 'ਅਗਲਾ ਜਵਾਬਦਾਤਾ',
    captionsLabel: 'ਕੈਪਸ਼ਨ',
    loginGreeting: 'ਹੈਲੋ! ਵਾਪਸ ਆਉਣ ਤੇ ਜੀ ਆਇਆਂ ਨੂੰ ਦੋਸਤ। ਚਲੋ ਆਪਣਾ ਕੰਮ ਸ਼ੁਰੂ ਕਰੀਏ!',
    registerGreeting: 'ਸ਼ੁਰੂ ਕਰਨ ਲਈ ਤਿਆਰ ਹੋ? ਚਲੋ ਤੁਹਾਡਾ ਸਫ਼ਰ ਸ਼ੁਰੂ ਕਰੀਏ!',
    hoverSurveyor: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਆਪਣਾ ਕਰਸਰ ਘੁਮਾਓ — ਮੈਂ ਤੁਹਾਡੀ ਨਜ਼ਰ ਨਾਲ ਫੀਲਡ ਡਾਟਾ ਦਰਜ ਕਰਦੀ ਹਾਂ!',
    hoverTablet: 'ਹਰ ਜਵਾਬ ਮੇਰੇ ਟੈਬਲੇਟ ਤੇ ਤਸਦੀਕ ਹੁੰਦਾ ਹੈ ਅਤੇ IndexedDB ਵਿੱਚ ਸੁਰੱਖਿਅਤ ਰਹਿੰਦਾ ਹੈ।',
    hoverGps: 'GPS ਰੂਟ ਅਤੇ ਪਿੰਨ ਸਿਰਫ਼ ਸਰਗਰਮ ਫੀਲਡ ਸੈਸ਼ਨ ਦੌਰਾਨ ਹੀ ਚੱਲਦੇ ਹਨ।',
    hoverEmail: 'ਆਪਣੇ ਵਰਕਸਪੇਸ ਵਿੱਚ ਜਾਣ ਲਈ ਰਜਿਸਟਰਡ ਈਮੇਲ ਦਰਜ ਕਰੋ।',
    hoverPassword: 'Argon2 ਪਾਸਵਰਡ ਹੈਸ਼ਿੰਗ ਅਤੇ JWT ਸੁਰੱਖਿਆ ਨਾਲ ਸੁਰੱਖਿਅਤ।',
    hoverRole: 'ਫੀਲਡ ਕੰਮ ਲਈ Surveyor, ਵਿਸ਼ਲੇਸ਼ਣ ਲਈ Collaborator ਜਾਂ Admin ਚੁਣੋ।',
    interviewSteps: {
      asking: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਕੀ ਤੁਸੀਂ ਆਪਣੇ ਇਲਾਕੇ ਵਿੱਚ ਸਾਫ਼ ਪਾਣੀ ਦੀ ਸਹੂਲਤ ਬਾਰੇ ਦੱਸ ਸਕਦੇ ਹੋ?',
      listening: 'ਧਿਆਨ ਨਾਲ ਸੁਣ ਰਹੀ ਹਾਂ ਅਤੇ ਨਕਸ਼ੇ ਤੇ ਤੁਹਾਡਾ ਖੇਤਰ ਤਸਦੀਕ ਕਰ ਰਹੀ ਹਾਂ...',
      answering: 'ਹਾਂਜੀ! ਇਸ ਸੀਜ਼ਨ ਵਿੱਚ ਸਵੇਰ ਦੀ ਸਪਲਾਈ ਕਾਫ਼ੀ ਸਾਫ਼ ਅਤੇ ਬਿਹਤਰ ਹੈ।',
      marking: 'ਟੈਬਲੇਟ ਤੇ ਦਰਜ ਕਰ ਲਿਆ! ਜਵਾਬ GPS ਲੋਕੇਸ਼ਨ ਪਿੰਨ ਨਾਲ ਸਿੰਕ ਹੋ ਗਿਆ।',
    },
    respondents: [
      { id: 'farmer', name: 'ਹਰਪ੍ਰੀਤ (ਕਿਸਾਨ)', topic: 'ਪੇਂਡੂ ਪਾਣੀ ਅਤੇ ਖੇਤੀ ਸਰਵੇ' },
      { id: 'shopkeeper', name: 'ਮੀਰਾ (ਦੁਕਾਨਦਾਰ)', topic: 'ਸਥਾਨਕ ਬਾਜ਼ਾਰ ਸਹੂਲਤ ਸਰਵੇ' },
      { id: 'student', name: 'ਅਰਜੁਨ (ਵਿਦਿਆਰਥੀ)', topic: 'ਡਿਜੀਟਲ ਸਾਖਰਤਾ ਸਰਵੇ' },
    ],
    highlights: [
      { title: 'ਤਸਦੀਕਸ਼ੁਦਾ ਔਨਬੋਰਡਿੰਗ', desc: 'ਸੁਰੱਖਿਅਤ ਅਤੇ ਭਰੋਸੇਮੰਦ ਪਹੁੰਚ' },
      { title: 'ਰੋਲ-ਅਧਾਰਤ ਕੰਟਰੋਲ', desc: 'ਰੋਲ ਅਤੇ ਅਧਿਕਾਰ ਪ੍ਰਬੰਧਨ' },
      { title: 'ਸਰਵੇ ਜੀਵਨ ਚੱਕਰ', desc: 'ਬਣਾਓ, ਨਿਯੁਕਤ ਕਰੋ ਅਤੇ ਵਿਸ਼ਲੇਸ਼ਣ ਕਰੋ' },
      { title: 'ਪ੍ਰਾਈਵੇਸੀ ਪਹਿਲਾਂ', desc: 'ਤੁਹਾਡਾ ਡਾਟਾ ਹਮੇਸ਼ਾ ਸੁਰੱਖਿਅਤ ਹੈ' },
    ],
    howItWorksTitle: 'ਸਮਾਰਟ ਸਰਵੇ ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ',
    howItWorksSub: 'ਸਰਵੇ ਡਿਜ਼ਾਈਨ ਤੋਂ ਲੈ ਕੇ ReportLab PDF ਰਿਪੋਰਟਾਂ ਤੱਕ ਚਾਰ ਆਸਾਨ ਕਦਮ।',
    howSteps: [
      { step: '01', title: 'ਡਾਇਨਾਮਿਕ ਸਰਵੇ ਬਣਾਓ', desc: '10+ ਸਵਾਲ ਕਿਸਮਾਂ ਅਤੇ ਵਰਜ਼ਨ ਕੰਟਰੋਲ ਨਾਲ ਸਰਵੇ ਤਿਆਰ ਕਰੋ।' },
      { step: '02', title: 'ਫੀਲਡ ਟੀਮਾਂ ਨਿਯੁਕਤ ਕਰੋ', desc: 'ਤਰਜੀਹਾਂ ਅਤੇ ਸਮਾਂ-ਸੀਮਾ ਨਾਲ ਸਰਵੇਅਰਾਂ ਨੂੰ ਕੰਮ ਸੌਂਪੋ।' },
      { step: '03', title: 'ਆਨਲਾਈਨ ਜਾਂ ਆਫ਼ਲਾਈਨ ਸੰਗ੍ਰਹਿ', desc: 'IndexedDB ਆਫ਼ਲਾਈਨ ਸਿੰਕ ਨਾਲ ਬੇਨਾਮ ਅਤੇ ਫੀਲਡ ਜਵਾਬ ਲਓ।' },
      { step: '04', title: 'ਲਾਈਵ ਟਰੈਕਿੰਗ ਅਤੇ ਵਿਸ਼ਲੇਸ਼ਣ', desc: 'OpenStreetMap ਤੇ GPS ਰੂਟ ਦੇਖੋ ਅਤੇ PDF ਰਿਪੋਰਟ ਡਾਊਨਲੋਡ ਕਰੋ।' },
    ],
    featuresTitle: 'ਪਲੇਟਫਾਰਮ ਵਿਸ਼ੇਸ਼ਤਾਵਾਂ',
    featuresSub: 'ਸਰਕਾਰੀ, ਖੋਜ ਅਤੇ ਫੀਲਡ ਟੀਮਾਂ ਲਈ ਭਰੋਸੇਮੰਦ ਤਕਨਾਲੋਜੀ।',
    featuresList: [
      { title: 'ਡਾਇਨਾਮਿਕ ਸਰਵੇ ਬਿਲਡਰ', desc: 'ਟੈਕਸਟ, ਚੋਣ, ਰੇਟਿੰਗ, ਮਿਤੀ, ਨੰਬਰ ਅਤੇ ਚਿੱਤਰ ਅਪਲੋਡ ਸਵਾਲ।' },
      { title: 'ਲਾਈਵ GPS ਅਤੇ ਰੂਟ ਇਤਿਹਾਸ', desc: 'WebSocket ਲਾਈਵ ਲੋਕੇਸ਼ਨ ਪਿੰਨ ਅਤੇ OpenStreetMap ਰੂਟ।' },
      { title: 'ਆਫ਼ਲਾਈਨ IndexedDB ਸਿੰਕ', desc: 'ਇੰਟਰਨੈੱਟ ਤੋਂ ਬਿਨਾਂ ਡਾਟਾ ਸੰਗ੍ਰਹਿ ਅਤੇ ਡੁਪਲੀਕੇਟ ਰੋਕਥਾਮ।' },
      { title: 'ਟੀਮਾਂ ਅਤੇ ਸਹਿਯੋਗੀ ਪਹੁੰਚ', desc: 'ਵਿਸ਼ਲੇਸ਼ਣ, ਲਾਈਵ ਮੈਪ ਅਤੇ PDF ਨਿਰਯਾਤ ਲਈ ਖਾਸ ਅਧਿਕਾਰ।' },
    ],
    benefitsTitle: 'ਐਡਮਿਨ ਅਤੇ ਸਰਵੇਅਰਾਂ ਲਈ ਲਾਭ',
    benefitsSub: 'ਹਰ ਭੂਮਿਕਾ ਲਈ ਸਪਸ਼ਟ ਅਤੇ ਤੇਜ਼ ਵਰਕਸਪੇਸ।',
    adminBenefitsTitle: 'ਐਡਮਿਨ ਲਈ',
    adminBenefits: [
      'ਅਸਲ PostgreSQL ਅੰਕੜੇ ਅਤੇ ਬਕਾਇਆ ਕੰਮਾਂ ਦੀ ਨਿਗਰਾਨੀ',
      'ਸਰਗਰਮ ਸਰਵੇਅਰਾਂ ਅਤੇ ਫੀਲਡ ਵਿਜ਼ਿਟਾਂ ਦਾ ਲਾਈਵ ਮੈਪ',
      'ReportLab PDF ਵਿਸ਼ਲੇਸ਼ਣ ਰਿਪੋਰਟਾਂ ਦੀ ਤੁਰੰਤ ਤਿਆਰੀ',
    ],
    surveyorBenefitsTitle: 'ਫੀਲਡ ਸਰਵੇਅਰਾਂ ਲਈ',
    surveyorBenefits: [
      'ਮੋਬਾਈਲ-ਅਨੁਕੂਲ ਵਰਕਸਪੇਸ ਅਤੇ ਸਪਸ਼ਟ ਤਰਜੀਹਾਂ',
      'ਫੀਲਡ ਸੈਸ਼ਨ ਸ਼ੁਰੂ/ਬੰਦ ਕਰਨ ਤੇ GPS ਪ੍ਰਾਈਵੇਸੀ ਕੰਟਰੋਲ',
      'ਇੰਟਰਨੈੱਟ ਵਾਪਸ ਆਉਣ ਤੇ ਆਟੋਮੈਟਿਕ IndexedDB ਸਿੰਕ',
    ],
    previewTitle: 'ਲਾਈਵ ਡੈਸ਼ਬੋਰਡ ਝਲਕ',
    previewSub: 'ਸਰਵੇ, ਅਸਾਈਨਮੈਂਟਾਂ ਅਤੇ ਫੀਲਡ ਸੈਸ਼ਨਾਂ ਦੀ ਰੀਅਲ-ਟਾਈਮ ਜਾਣਕਾਰੀ।',
    statsTitle: 'ਪਲੇਟਫਾਰਮ ਸਮਰੱਥਾਵਾਂ',
    statsItems: [
      { value: '10+', label: 'ਸਵਾਲਾਂ ਦੀਆਂ ਕਿਸਮਾਂ' },
      { value: '100%', label: 'ਆਫ਼ਲਾਈਨ ਸਿੰਕ ਸੁਰੱਖਿਆ' },
      { value: '3', label: 'ਰੋਲ-ਅਧਾਰਤ ਵਰਕਸਪੇਸ' },
      { value: 'PDF', label: 'ReportLab ਤੁਰੰਤ ਰਿਪੋਰਟਾਂ' },
    ],
    faqTitle: 'ਅਕਸਰ ਪੁੱਛੇ ਜਾਣ ਵਾਲੇ ਸਵਾਲ',
    faqs: [
      { q: 'ਕੀ ਜਵਾਬਦਾਤਾ ਬਿਨਾਂ ਖਾਤੇ ਦੇ ਜਵਾਬ ਦੇ ਸਕਦੇ ਹਨ?', a: 'ਹਾਂ, ਹਰ ਪ੍ਰਕਾਸ਼ਿਤ ਸਰਵੇ ਦਾ ਇੱਕ ਜਨਤਕ ਲਿੰਕ ਹੁੰਦਾ ਹੈ।' },
      { q: 'ਕੀ GPS ਬੈਕਗ੍ਰਾਊਂਡ ਵਿੱਚ ਟਰੈਕ ਹੁੰਦਾ ਹੈ?', a: 'ਨਹੀਂ, GPS ਸਿਰਫ਼ ਸਰਗਰਮ ਫੀਲਡ ਸੈਸ਼ਨ ਦੌਰਾਨ ਹੀ ਸਾਂਝਾ ਹੁੰਦਾ ਹੈ।' },
      { q: 'ਇੰਟਰਨੈੱਟ ਬੰਦ ਹੋਣ ਤੇ ਕੀ ਹੁੰਦਾ ਹੈ?', a: 'ਜਵਾਬ IndexedDB ਵਿੱਚ ਸੁਰੱਖਿਅਤ ਰਹਿੰਦੇ ਹਨ ਅਤੇ ਆਨਲਾਈਨ ਹੋਣ ਤੇ ਸਿੰਕ ਹੋ ਜਾਂਦੇ ਹਨ।' },
    ],
    footerTagline: 'ਐਮਰਾਲਡ ਫੋਰੈਸਟ ਫੀਲਡ ਇੰਟੈਲੀਜੈਂਸ • PostgreSQL + FastAPI + React',
  },
  hi: {
    brandSub: 'स्मार्ट • सुरक्षित • विश्वसनीय',
    navHome: 'होम',
    navHowItWorks: 'यह कैसे काम करता है',
    navFeatures: 'विशेषताएं',
    navBenefits: 'लाभ',
    navFaq: 'सवाल-जवाब',
    navLogin: 'लॉगिन',
    navGetStarted: 'शुरू करें',
    navDashboard: 'डैशबोर्ड',
    heroTitle: 'स्मार्ट सर्वे और लाइव फील्ड सर्वे प्रबंधन प्रणाली',
    heroSubtitle:
      'सर्वे बनाएं, सर्वेयर नियुक्त करें, उत्तर एकत्र करें और GPS ट्रैकिंग के साथ फील्ड गतिविधियों की निगरानी करें।',
    heroTagline: 'स्मार्ट सर्वे करें... बेहतर बढ़ें...',
    gpsTitle: 'GPS ट्रैकिंग',
    gpsSubtitle: 'निर्धारित क्षेत्र के भीतर',
    sessionTitle: 'फील्ड सत्र',
    sessionActive: 'सक्रिय',
    nextInterviewBtn: 'अगला उत्तरदाता',
    captionsLabel: 'कैप्शन',
    loginGreeting: 'नमस्ते! वापस स्वागत है दोस्त। चलिए अपना काम शुरू करें!',
    registerGreeting: 'शुरू करने के लिए तैयार हैं? चलिए आपकी यात्रा शुरू करें!',
    hoverSurveyor: 'नमस्ते! कर्सर घुमाएं — मेरी आंखें आपका अनुसरण करती हैं और मैं फील्ड डेटा दर्ज करती हूं!',
    hoverTablet: 'हर उत्तर टैबलेट पर सत्यापित होता है और IndexedDB के साथ ऑफलाइन सुरक्षित रहता है।',
    hoverGps: 'GPS रूट और पिन केवल सक्रिय फील्ड सत्र के दौरान अनुमति से चलते हैं।',
    hoverEmail: 'अपने कार्यक्षेत्र में प्रवेश करने के लिए पंजीकृत ईमेल दर्ज करें।',
    hoverPassword: 'Argon2 पासवर्ड हैशिंग और JWT सत्रों से सुरक्षित।',
    hoverRole: 'फील्ड संग्रह के लिए Surveyor, विश्लेषण के लिए Collaborator या Admin चुनें।',
    interviewSteps: {
      asking: 'नमस्ते! क्या आप अपने क्षेत्र में स्वच्छ पानी की सुविधा के बारे में बता सकते हैं?',
      listening: 'ध्यान से सुन रही हूं और मानचित्र पर आपका क्षेत्र सत्यापित कर रही हूं...',
      answering: 'जी हां! इस मौसम में सुबह की आपूर्ति काफी साफ और बेहतर हुई है।',
      marking: 'टैबलेट पर दर्ज कर लिया! उत्तर आपके GPS लोकेशन पिन से सिंक हो गया।',
    },
    respondents: [
      { id: 'farmer', name: 'हरप्रीत (किसान)', topic: 'ग्रामीण जल और कृषि सर्वे' },
      { id: 'shopkeeper', name: 'मीरा (दुकानदार)', topic: 'स्थानीय बाज़ार सुविधा सर्वे' },
      { id: 'student', name: 'अर्जुन (छात्र)', topic: 'डिजिटल साक्षरता सर्वे' },
    ],
    highlights: [
      { title: 'सत्यापित ऑनबोर्डिंग', desc: 'सुरक्षित और विश्वसनीय एक्सेस नियंत्रण' },
      { title: 'भूमिका-आधारित नियंत्रण', desc: 'भूमिकाएं और अनुमतियां प्रबंधित करें' },
      { title: 'सर्वे जीवनचक्र', desc: 'सर्वे बनाएं, सौंपें और विश्लेषण करें' },
      { title: 'गोपनीयता प्रथम', desc: 'आपका डेटा हमेशा सुरक्षित रहता है' },
    ],
    howItWorksTitle: 'स्मार्ट सर्वे कैसे काम करता है',
    howItWorksSub: 'सर्वे निर्माण से लेकर ReportLab PDF रिपोर्ट तक चार सरल चरण।',
    howSteps: [
      { step: '01', title: 'डायनामिक सर्वे बनाएं', desc: '10+ प्रश्न प्रकार और संस्करण नियंत्रण के साथ सर्वे तैयार करें।' },
      { step: '02', title: 'फील्ड टीमें नियुक्त करें', desc: 'प्राथमिकता और समय-सीमा के साथ सर्वेयरों को कार्य सौंपें।' },
      { step: '03', title: 'ऑनलाइन या ऑफलाइन संग्रह', desc: 'IndexedDB ऑफलाइन सिंक के साथ अनाम और फील्ड उत्तर लें।' },
      { step: '04', title: 'लाइव ट्रैक और विश्लेषण', desc: 'OpenStreetMap पर GPS रूट देखें और PDF रिपोर्ट डाउनलोड करें।' },
    ],
    featuresTitle: 'प्लेटफ़ॉर्म विशेषताएं',
    featuresSub: 'सरकारी, शोध और फील्ड संचालन के लिए विश्वसनीय प्रणाली।',
    featuresList: [
      { title: 'डायनामिक सर्वे बिल्डर', desc: 'टेक्स्ट, विकल्प, रेटिंग, दिनांक, संख्या और छवि अपलोड प्रश्न।' },
      { title: 'लाइव GPS और रूट इतिहास', desc: 'सत्र-आधारित WebSocket लोकेशन और OpenStreetMap रूट।' },
      { title: 'ऑफलाइन IndexedDB सिंक', desc: 'कम नेटवर्क क्षेत्रों में भी बिना डुप्लिकेट के सुरक्षित डेटा सिंक।' },
      { title: 'टीमें और सहयोगी अनुमतियां', desc: 'विश्लेषण, लाइव मैप और PDF रिपोर्ट के लिए सटीक अनुमतियां।' },
    ],
    benefitsTitle: 'एडमिन और फील्ड सर्वेयरों के लिए लाभ',
    benefitsSub: 'हर भूमिका के लिए स्पष्ट और रीयल-टाइम कार्यक्षेत्र।',
    adminBenefitsTitle: 'एडमिनिस्ट्रेटर के लिए',
    adminBenefits: [
      'रीयल-टाइम PostgreSQL आँकड़े और लंबित कार्य ट्रैकिंग',
      'सक्रिय सर्वेयरों और फील्ड विज़िट का लाइव मानचित्र',
      'ReportLab PDF सर्वे रिपोर्ट एक क्लिक में डाउनलोड',
    ],
    surveyorBenefitsTitle: 'फील्ड सर्वेयर के लिए',
    surveyorBenefits: [
      'मोबाइल-अनुकूल कार्यक्षेत्र और स्पष्ट प्राथमिकताएं',
      'सत्र शुरू/समाप्त करने पर पूर्ण GPS गोपनीयता नियंत्रण',
      'इंटरनेट लौटते ही स्वचालित IndexedDB सिंक',
    ],
    previewTitle: 'लाइव डैशबोर्ड झलक',
    previewSub: 'सर्वे, असाइनमेंट और फील्ड सत्रों की वास्तविक समय दृश्यता।',
    statsTitle: 'प्लेटफ़ॉर्म क्षमताएं एक नज़र में',
    statsItems: [
      { value: '10+', label: 'प्रश्न प्रकार समर्थित' },
      { value: '100%', label: 'ऑफलाइन सिंक सुरक्षा' },
      { value: '3', label: 'भूमिका-आधारित कार्यक्षेत्र' },
      { value: 'PDF', label: 'ReportLab त्वरित रिपोर्ट' },
    ],
    faqTitle: 'अक्सर पूछे जाने वाले प्रश्न',
    faqs: [
      { q: 'क्या उत्तरदाता बिना खाते के सर्वे भर सकते हैं?', a: 'हां, हर प्रकाशित सर्वे के लिए अनाम सार्वजनिक लिंक उपलब्ध होता है।' },
      { q: 'क्या GPS बैकग्राउंड में ट्रैक होता है?', a: 'नहीं, GPS केवल सक्रिय फील्ड सत्र शुरू करने पर ही साझा होता है।' },
      { q: 'इंटरनेट न होने पर क्या होता है?', a: 'उत्तर IndexedDB में सहेजे जाते हैं और ऑनलाइन आते ही अपने आप सिंक हो जाते हैं।' },
    ],
    footerTagline: 'एमराल्ड फ़ॉरेस्ट फील्ड इंटेलिजेंस • PostgreSQL + FastAPI + React',
  },
};

export function LanguageSoundProvider({ children }) {
  const [language, setLanguage] = useState(() => localStorage.getItem('ss_lang') || 'en');

  useEffect(() => {
    localStorage.setItem('ss_lang', language);
  }, [language]);

  const t = TRANSLATIONS[language] || TRANSLATIONS.en;

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguageSound() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguageSound must be used inside LanguageSoundProvider');
  return ctx;
}
