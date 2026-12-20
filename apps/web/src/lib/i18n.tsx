'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { LANG_KEY, getLang, type Lang } from './member';

/**
 * App-shell translations (navigation, account menu, member home, common notices). Keys are the English text,
 * so anything not yet translated falls back to English. Clinical and legal content stays in the language it
 * was written in until professionally translated.
 */
const DICT: Record<Exclude<Lang, 'en'>, Record<string, string>> = {
  hi: {
    'Home': 'होम', 'About HNW': 'HNW के बारे में', 'Health Solutions': 'स्वास्थ्य सेवाएँ', 'Wealth Solutions': 'वित्त सेवाएँ', 'Membership': 'सदस्यता', 'Partners': 'पार्टनर',
    'Infrastructure Marketplace': 'स्वास्थ्य इंफ्रास्ट्रक्चर मार्केटप्लेस', 'Hospitals & OPD': 'अस्पताल और ओपीडी', 'Telemedicine': 'टेलीमेडिसिन', 'Labs & Diagnostics': 'लैब और जाँच', 'Pharmacy': 'फ़ार्मेसी', 'Blood Bank': 'ब्लड बैंक',
    'Wealth & Finance': 'धन और वित्त', 'HNWmart': 'HNWmart', 'Rewards & Referrals': 'रिवॉर्ड और रेफ़रल', 'Wellness & Fitness': 'वेलनेस और फ़िटनेस',
    'Membership plans': 'सदस्यता योजनाएँ', 'Compare cards': 'कार्ड की तुलना', 'My digital card': 'मेरा डिजिटल कार्ड', 'Gift a card': 'कार्ड उपहार दें', 'Corporate membership': 'कॉर्पोरेट सदस्यता',
    'Become a partner': 'पार्टनर बनें', 'Provider portal': 'प्रदाता पोर्टल', 'Partner categories': 'पार्टनर श्रेणियाँ',
    'OTs, doctors & staff, hospital beds, diagnostics': 'ओटी, डॉक्टर और स्टाफ़, अस्पताल बेड, जाँच', 'Find hospitals and book OPD slots': 'अस्पताल खोजें और ओपीडी स्लॉट बुक करें', 'Consult doctors online': 'डॉक्टर से ऑनलाइन परामर्श', 'Tests, scans and reports': 'जाँच, स्कैन और रिपोर्ट', 'Medicines with valid prescriptions': 'वैध पर्चे पर दवाइयाँ', 'Availability and donors': 'उपलब्धता और रक्तदाता',
    'Loans, insurance & savings via licensed partners': 'लाइसेंस प्राप्त पार्टनर से लोन, बीमा और बचत', 'Health & lifestyle marketplace': 'स्वास्थ्य और जीवनशैली मार्केटप्लेस', 'Transparent, capped campaigns': 'पारदर्शी, सीमित अभियान', 'Plans, trackers and challenges': 'योजनाएँ, ट्रैकर और चुनौतियाँ',
    'Oxygen, Silver, Gold, Platinum': 'ऑक्सीजन, सिल्वर, गोल्ड, प्लैटिनम', 'Hospitals, labs, doctors, agencies, equipment': 'अस्पताल, लैब, डॉक्टर, एजेंसियाँ, उपकरण', 'Manage listings, requests and settlements': 'लिस्टिंग, अनुरोध और भुगतान प्रबंधित करें',
    'Live': 'चालू', 'Soon': 'जल्द', 'Login': 'लॉग इन', 'Join HNW': 'HNW से जुड़ें', 'Skip to content': 'सामग्री पर जाएँ', 'Search': 'खोजें', 'Menu': 'मेनू', 'Language': 'भाषा',
    'Signed in as': 'इस रूप में साइन इन', 'My HNW': 'मेरा HNW', 'Digital card': 'डिजिटल कार्ड', 'Calendar': 'कैलेंडर', 'Family': 'परिवार', 'My appointments': 'मेरी अपॉइंटमेंट', 'My teleconsultations': 'मेरे टेली-परामर्श', 'My lab tests': 'मेरी लैब जाँचें', 'Medical records': 'मेडिकल रिकॉर्ड', 'Doctor console': 'डॉक्टर कंसोल', 'My bookings': 'मेरी बुकिंग', 'HNW admin console': 'HNW एडमिन कंसोल', 'Settings': 'सेटिंग्स', 'Privacy & security': 'गोपनीयता और सुरक्षा', 'Help & support': 'मदद और सहायता', 'Sign out': 'साइन आउट',
    'Health summary': 'स्वास्थ्य सारांश', 'Spending & savings': 'ख़र्च और बचत', 'Activity': 'गतिविधि', 'For you': 'आपके लिए', 'Saved': 'सहेजे गए', 'Partner directory': 'पार्टनर निर्देशिका', 'Quick actions': 'त्वरित कार्य', 'Help': 'मदद', 'Customise': 'बदलें',
    'My card': 'मेरा कार्ड', 'Book care': 'इलाज बुक करें', 'Your benefits': 'आपके लाभ', 'Coming up': 'आगामी', 'Latest updates': 'ताज़ा अपडेट', 'All appointments →': 'सभी अपॉइंटमेंट →', 'All →': 'सभी →', 'Ledger →': 'खाता →',
    'Good morning': 'सुप्रभात', 'Good afternoon': 'नमस्कार', 'Good evening': 'शुभ संध्या', 'HNW member': 'HNW सदस्य', 'Finish setting up': 'सेटअप पूरा करें', 'done': 'पूर्ण',
    'Finish setting up to start using HNW benefits.': 'HNW लाभ शुरू करने के लिए सेटअप पूरा करें।',
    'I accept': 'मैं स्वीकार करता/करती हूँ', 'Please review and accept ': 'कृपया पढ़ें और स्वीकार करें: ', 'We’ve updated ': 'हमने अपडेट किया है: ', 'What changed:': 'क्या बदला:', 'version': 'संस्करण', 'and': 'और',
    'Not for emergencies': 'आपातकाल के लिए नहीं', 'In an emergency call 112, or 108 for an ambulance.': 'आपातकाल में 112 पर, या एम्बुलेंस के लिए 108 पर कॉल करें।',
    'Translated: menus and member home. Other screens are in English for now.': 'अनुवादित: मेनू और सदस्य होम। बाकी स्क्रीन अभी अंग्रेज़ी में हैं।',
  },
  mr: {
    'Home': 'मुख्यपृष्ठ', 'About HNW': 'HNW विषयी', 'Health Solutions': 'आरोग्य सेवा', 'Wealth Solutions': 'वित्त सेवा', 'Membership': 'सदस्यत्व', 'Partners': 'भागीदार',
    'Infrastructure Marketplace': 'आरोग्य पायाभूत सुविधा मार्केटप्लेस', 'Hospitals & OPD': 'रुग्णालये आणि ओपीडी', 'Telemedicine': 'टेलिमेडिसिन', 'Labs & Diagnostics': 'लॅब आणि तपासण्या', 'Pharmacy': 'फार्मसी', 'Blood Bank': 'रक्तपेढी',
    'Wealth & Finance': 'संपत्ती आणि वित्त', 'HNWmart': 'HNWmart', 'Rewards & Referrals': 'रिवॉर्ड आणि रेफरल', 'Wellness & Fitness': 'वेलनेस आणि फिटनेस',
    'Membership plans': 'सदस्यत्व योजना', 'Compare cards': 'कार्डांची तुलना', 'My digital card': 'माझे डिजिटल कार्ड', 'Gift a card': 'कार्ड भेट द्या', 'Corporate membership': 'कॉर्पोरेट सदस्यत्व',
    'Become a partner': 'भागीदार व्हा', 'Provider portal': 'प्रदाता पोर्टल', 'Partner categories': 'भागीदार प्रकार',
    'OTs, doctors & staff, hospital beds, diagnostics': 'ओटी, डॉक्टर आणि कर्मचारी, रुग्णालय बेड, तपासण्या', 'Find hospitals and book OPD slots': 'रुग्णालये शोधा आणि ओपीडी वेळ बुक करा', 'Consult doctors online': 'डॉक्टरांचा ऑनलाइन सल्ला', 'Tests, scans and reports': 'तपासण्या, स्कॅन आणि अहवाल', 'Medicines with valid prescriptions': 'वैध प्रिस्क्रिप्शनवर औषधे', 'Availability and donors': 'उपलब्धता आणि रक्तदाते',
    'Loans, insurance & savings via licensed partners': 'परवानाधारक भागीदारांमार्फत कर्ज, विमा आणि बचत', 'Health & lifestyle marketplace': 'आरोग्य आणि जीवनशैली मार्केटप्लेस', 'Transparent, capped campaigns': 'पारदर्शक, मर्यादित मोहिमा', 'Plans, trackers and challenges': 'योजना, ट्रॅकर आणि आव्हाने',
    'Oxygen, Silver, Gold, Platinum': 'ऑक्सिजन, सिल्व्हर, गोल्ड, प्लॅटिनम', 'Hospitals, labs, doctors, agencies, equipment': 'रुग्णालये, लॅब, डॉक्टर, एजन्सी, उपकरणे', 'Manage listings, requests and settlements': 'लिस्टिंग, विनंत्या आणि देयके व्यवस्थापित करा',
    'Live': 'सुरू', 'Soon': 'लवकरच', 'Login': 'लॉग इन', 'Join HNW': 'HNW मध्ये सामील व्हा', 'Skip to content': 'मजकुराकडे जा', 'Search': 'शोधा', 'Menu': 'मेनू', 'Language': 'भाषा',
    'Signed in as': 'या नावाने साइन इन', 'My HNW': 'माझे HNW', 'Digital card': 'डिजिटल कार्ड', 'Calendar': 'कॅलेंडर', 'Family': 'कुटुंब', 'My appointments': 'माझ्या भेटी', 'My teleconsultations': 'माझे टेली-सल्ले', 'My lab tests': 'माझ्या लॅब तपासण्या', 'Medical records': 'वैद्यकीय नोंदी', 'Doctor console': 'डॉक्टर कन्सोल', 'My bookings': 'माझी बुकिंग', 'HNW admin console': 'HNW ॲडमिन कन्सोल', 'Settings': 'सेटिंग्ज', 'Privacy & security': 'गोपनीयता आणि सुरक्षा', 'Help & support': 'मदत आणि सहाय्य', 'Sign out': 'साइन आउट',
    'Health summary': 'आरोग्य सारांश', 'Spending & savings': 'खर्च आणि बचत', 'Activity': 'हालचाली', 'For you': 'तुमच्यासाठी', 'Saved': 'जतन केलेले', 'Partner directory': 'भागीदार यादी', 'Quick actions': 'जलद कृती', 'Help': 'मदत', 'Customise': 'बदला',
    'My card': 'माझे कार्ड', 'Book care': 'उपचार बुक करा', 'Your benefits': 'तुमचे लाभ', 'Coming up': 'पुढील', 'Latest updates': 'ताजी माहिती', 'All appointments →': 'सर्व भेटी →', 'All →': 'सर्व →', 'Ledger →': 'खातेवही →',
    'Good morning': 'सुप्रभात', 'Good afternoon': 'नमस्कार', 'Good evening': 'शुभ संध्याकाळ', 'HNW member': 'HNW सदस्य', 'Finish setting up': 'सेटअप पूर्ण करा', 'done': 'पूर्ण',
    'Finish setting up to start using HNW benefits.': 'HNW लाभ सुरू करण्यासाठी सेटअप पूर्ण करा.',
    'I accept': 'मी स्वीकारतो/स्वीकारते', 'Please review and accept ': 'कृपया वाचा आणि स्वीकारा: ', 'We’ve updated ': 'आम्ही बदल केले आहेत: ', 'What changed:': 'काय बदलले:', 'version': 'आवृत्ती', 'and': 'आणि',
    'Not for emergencies': 'आणीबाणीसाठी नाही', 'In an emergency call 112, or 108 for an ambulance.': 'आणीबाणीत 112 वर, किंवा रुग्णवाहिकेसाठी 108 वर कॉल करा.',
    'Translated: menus and member home. Other screens are in English for now.': 'भाषांतरित: मेनू आणि सदस्य मुख्यपृष्ठ. इतर स्क्रीन सध्या इंग्रजीत आहेत.',
  },
};

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    setLangState(getLang());
    const onStorage = (e: StorageEvent) => { if (e.key === LANG_KEY) setLangState(getLang()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((l: Lang) => { window.localStorage.setItem(LANG_KEY, l); setLangState(l); }, []);
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Returns a translator for the current language; untranslated strings come back in English. */
export function useT() {
  const { lang } = useLang();
  return useCallback((s: string) => (lang === 'en' ? s : DICT[lang]?.[s] ?? s), [lang]);
}

export const TRANSLATED_KEYS = (l: Exclude<Lang, 'en'>) => Object.keys(DICT[l]);
