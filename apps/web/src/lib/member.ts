'use client';
import type { AccessibilityPrefs, NotificationPrefs, QuickActionCode } from '@hnw/validation';

export interface Details { id: string; name: string; email: string; emailVerified: boolean; phone: string | null; phoneVerified: boolean; city: string | null; dateOfBirth: string | null; sex: string | null; language: string; createdAt: string; isDemo: boolean; walkthroughDone: boolean }
export interface Prefs { notifications: NotificationPrefs; marketingConsent: boolean; accessibility: AccessibilityPrefs; quickActions: QuickActionCode[]; language: string }
export interface FamilyMember { id: string; name: string; relation: string; dateOfBirth: string; age: number; sex: string; phone: string | null; isDemo: boolean; createdAt: string; card: { id: string; cardNumber: string; issuedAt: string } | null }
export interface Family { membership: { id: string; tier: 'OXYGEN' | 'SILVER' | 'GOLD' | 'PLATINUM' | 'ELITE'; planName: string; familySeats: number; endsAt: string | null } | null; seatsUsed: number; familyBenefits: Array<{ code: string; title: string }>; members: FamilyMember[] }
export interface Address { id: string; label: string; line1: string; line2?: string; landmark?: string; city: string; state: string; pincode: string; isDefault: boolean }
export interface Delivery { id: string; code: string; kind: 'FIRST' | 'REPLACEMENT'; reason: string | null; status: string; city: string; pincode: string; courier: string; trackingNumber: string | null; feePaise: number; events: Array<{ status: string; at: string; note?: string }>; createdAt: string; isDemo: boolean; address?: { label: string; line1: string; line2?: string; landmark?: string; state: string } }
export interface Deliveries { membership: { id: string; tier: string; cardLast4: string; holderName: string } | null; canRequestFirst: boolean; canReplace: boolean; replacementsLeft: number; deliveries: Delivery[] }
export interface Recommendation { id: string; title: string; body: string; why: string; href: string; cta: string; priority: number; kind: 'account' | 'care' | 'membership' | 'security' }
export interface CalendarEvent { id: string; kind: 'OPD' | 'TELE' | 'LAB' | 'BOOKING' | 'FOLLOW_UP' | 'MEMBERSHIP' | 'CARD'; title: string; detail: string; start: string; end: string | null; status: string; href: string }

/** Onboarding text in the languages translated so far. Other languages fall back to English. */
const T = {
  en: {
    tagline: 'One Card for Health & Wealth Solutions',
    chooseLanguage: 'Choose your language',
    languageHint: 'You can change this any time in Settings.',
    continue: 'Continue',
    skip: 'Skip',
    next: 'Next',
    getStarted: 'Get started',
    signIn: 'Sign in',
    createAccount: 'Create an account',
    partial: 'Only some screens are translated so far. The rest of the app is in English.',
    slides: [
      { title: 'One card for your family’s health', body: 'Show your digital HNW card at partner hospitals, labs and clinics. Benefits apply only where a partner has signed up.' },
      { title: 'Book care in minutes', body: 'OPD visits, video consultations with verified doctors, and lab tests with home sample collection.' },
      { title: 'Your records, your consent', body: 'Reports are encrypted and saved to your vault. You choose which doctor sees them, and for how long.' },
      { title: 'Not for emergencies', body: 'In an emergency call 112, or 108 for an ambulance. HNW never guarantees emergency beds or theatres.' },
    ],
  },
  hi: {
    tagline: 'स्वास्थ्य और समृद्धि के लिए एक कार्ड',
    chooseLanguage: 'अपनी भाषा चुनें',
    languageHint: 'आप इसे कभी भी सेटिंग्स में बदल सकते हैं।',
    continue: 'आगे बढ़ें',
    skip: 'छोड़ें',
    next: 'अगला',
    getStarted: 'शुरू करें',
    signIn: 'साइन इन करें',
    createAccount: 'खाता बनाएँ',
    partial: 'अभी कुछ ही स्क्रीन का अनुवाद हुआ है। बाकी ऐप अंग्रेज़ी में है।',
    slides: [
      { title: 'पूरे परिवार के स्वास्थ्य के लिए एक कार्ड', body: 'साझेदार अस्पतालों, लैब और क्लीनिक में अपना डिजिटल HNW कार्ड दिखाएँ। लाभ वहीं मिलते हैं जहाँ साझेदार जुड़े हैं।' },
      { title: 'मिनटों में इलाज बुक करें', body: 'ओपीडी विज़िट, सत्यापित डॉक्टरों से वीडियो परामर्श, और घर से सैंपल लेकर लैब जाँच।' },
      { title: 'आपके रिकॉर्ड, आपकी सहमति', body: 'रिपोर्ट एन्क्रिप्ट होकर आपकी वॉल्ट में सहेजी जाती हैं। कौन सा डॉक्टर कितने समय तक देखे, यह आप तय करते हैं।' },
      { title: 'आपातकाल के लिए नहीं', body: 'आपातकाल में 112 पर, या एम्बुलेंस के लिए 108 पर कॉल करें। HNW आपातकालीन बेड या ऑपरेशन थिएटर की गारंटी नहीं देता।' },
    ],
  },
  mr: {
    tagline: 'आरोग्य आणि समृद्धीसाठी एक कार्ड',
    chooseLanguage: 'तुमची भाषा निवडा',
    languageHint: 'तुम्ही हे कधीही सेटिंग्जमध्ये बदलू शकता.',
    continue: 'पुढे जा',
    skip: 'वगळा',
    next: 'पुढील',
    getStarted: 'सुरू करा',
    signIn: 'साइन इन करा',
    createAccount: 'खाते तयार करा',
    partial: 'सध्या काही स्क्रीनचेच भाषांतर झाले आहे. उर्वरित ॲप इंग्रजीत आहे.',
    slides: [
      { title: 'संपूर्ण कुटुंबाच्या आरोग्यासाठी एक कार्ड', body: 'भागीदार रुग्णालये, लॅब आणि क्लिनिकमध्ये तुमचे डिजिटल HNW कार्ड दाखवा. लाभ फक्त भागीदार जोडलेल्या ठिकाणीच मिळतात.' },
      { title: 'काही मिनिटांत उपचार बुक करा', body: 'ओपीडी भेटी, पडताळणी केलेल्या डॉक्टरांशी व्हिडिओ सल्ला, आणि घरून नमुना घेऊन लॅब तपासणी.' },
      { title: 'तुमचे रेकॉर्ड, तुमची संमती', body: 'अहवाल एन्क्रिप्ट करून तुमच्या व्हॉल्टमध्ये जतन होतात. कोणता डॉक्टर किती काळ पाहील ते तुम्ही ठरवता.' },
      { title: 'आणीबाणीसाठी नाही', body: 'आणीबाणीत 112 वर, किंवा रुग्णवाहिकेसाठी 108 वर कॉल करा. HNW आपत्कालीन बेड किंवा ऑपरेशन थिएटरची हमी देत नाही.' },
    ],
  },
} as const;

export type Lang = keyof typeof T;
export const LANG_KEY = 'hnw-lang';
export function getLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  const l = window.localStorage.getItem(LANG_KEY);
  return l === 'hi' || l === 'mr' ? l : 'en';
}
export const t = (lang: string) => T[(lang in T ? lang : 'en') as Lang];
