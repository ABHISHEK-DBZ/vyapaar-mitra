export interface LanguageCapability {
  code: 'en-IN' | 'hi-IN' | 'mr-IN' | 'ta-IN';
  label: string;
  nativeLabel: string;
  speechRecognitionLang: string;
  speechSynthesisLang: string;
  voiceSupported: boolean;
  textSupported: boolean;
  status: 'VERIFIED_BROWSER_DEPENDENT' | 'PLANNED';
}

export const LANGUAGE_REGISTRY: LanguageCapability[] = [
  {
    code: 'en-IN',
    label: 'English (India)',
    nativeLabel: 'English',
    speechRecognitionLang: 'en-IN',
    speechSynthesisLang: 'en-IN',
    voiceSupported: true,
    textSupported: true,
    status: 'VERIFIED_BROWSER_DEPENDENT',
  },
  {
    code: 'hi-IN',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    speechRecognitionLang: 'hi-IN',
    speechSynthesisLang: 'hi-IN',
    voiceSupported: true,
    textSupported: true,
    status: 'VERIFIED_BROWSER_DEPENDENT',
  },
  {
    code: 'mr-IN',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    speechRecognitionLang: 'mr-IN',
    speechSynthesisLang: 'mr-IN',
    voiceSupported: true,
    textSupported: true,
    status: 'VERIFIED_BROWSER_DEPENDENT',
  },
  {
    code: 'ta-IN',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    speechRecognitionLang: 'ta-IN',
    speechSynthesisLang: 'ta-IN',
    voiceSupported: true,
    textSupported: true,
    status: 'VERIFIED_BROWSER_DEPENDENT',
  },
];

export const CUSTOMER_UI_STRINGS: Record<'en-IN' | 'hi-IN' | 'mr-IN' | 'ta-IN', Record<string, string>> = {
  'en-IN': {
    welcome: 'Welcome to',
    table: 'Table',
    askMitra: 'Talk to Mitra AI',
    browseMenu: 'Browse Menu',
    cart: 'Your Cart',
    placeOrder: 'Confirm & Place Order',
    listening: 'Listening... speak naturally',
    typePlaceholder: 'Type your order or ask about any dish...',
    vegOnly: 'Veg Only',
    spicy: 'Spicy',
    allergenNote: 'For severe allergies, please confirm directly with restaurant staff.',
    orderPlaced: 'Order Confirmed',
    liveStatus: 'Live Order Status',
    emptyCart: 'Your cart is empty. Add items from the menu or ask Mitra AI.',
  },
  'hi-IN': {
    welcome: 'आपका स्वागत है',
    table: 'टेबल',
    askMitra: 'मित्रा AI से बात करें',
    browseMenu: 'मेनू देखें',
    cart: 'आपका कार्ट',
    placeOrder: 'ऑर्डर कन्फर्म करें',
    listening: 'सुन रहा हूँ... कृपया बोलें',
    typePlaceholder: 'अपना ऑर्डर लिखें या किसी डिश के बारे में पूछें...',
    vegOnly: 'केवल शाकाहारी',
    spicy: 'मसालेदार',
    allergenNote: 'गंभीर एलर्जी के लिए कृपया रेस्टोरेंट स्टाफ से सीधे पुष्टि करें।',
    orderPlaced: 'ऑर्डर कन्फर्म हो गया',
    liveStatus: 'लाइव ऑर्डर स्टेटस',
    emptyCart: 'आपका कार्ट खाली है। मेनू से चुनें या मित्रा AI से कहें।',
  },
  'mr-IN': {
    welcome: 'आपले स्वागत आहे',
    table: 'टेबल',
    askMitra: 'मित्रा AI शी बोला',
    browseMenu: 'मेनू पहा',
    cart: 'तुमची कार्ट',
    placeOrder: 'ऑर्डर निश्चित करा',
    listening: 'ऐकत आहे... कृपया बोला',
    typePlaceholder: 'तुमची ऑर्डर लिहा किंवा पदार्थाबद्दल विचारा...',
    vegOnly: 'फक्त शाकाहारी',
    spicy: 'तिखट',
    allergenNote: 'गंभीर ॲलर्जीसाठी कृपया रेस्टॉरंट कर्मचाऱ्यांशी थेट खात्री करा.',
    orderPlaced: 'ऑर्डर निश्चित झाली',
    liveStatus: 'लाइव्ह ऑर्डर स्थिती',
    emptyCart: 'तुमची कार्ट रिकामी आहे. मेनूमधून निवडा किंवा मित्रा AI ला सांगा.',
  },
  'ta-IN': {
    welcome: 'நல்வரவு',
    table: 'மேசை',
    askMitra: 'மித்ரா AI உடன் பேசுங்கள்',
    browseMenu: 'மெனுவை பார்க்கவும்',
    cart: 'உங்கள் கார்ட்',
    placeOrder: 'ஆர்டரை உறுதி செய்',
    listening: 'கேட்கிறேன்... இயல்பாக பேசுங்கள்',
    typePlaceholder: 'உங்கள் ஆர்டரை தட்டச்சு செய்யவும் அல்லது உணவைப் பற்றி கேட்கவும்...',
    vegOnly: 'சைவம் மட்டும்',
    spicy: 'காரம்',
    allergenNote: 'கடுமையான ஒவ்வாமை இருந்தால் நேரடியாக உணவக ஊழியர்களிடம் உறுதிப்படுத்தவும்.',
    orderPlaced: 'ஆர்டர் உறுதி செய்யப்பட்டது',
    liveStatus: 'நேரலை ஆர்டர் நிலை',
    emptyCart: 'உங்கள் கார்ட் காலியாக உள்ளது. மெனுவிலிருந்து சேர்க்கவும் அல்லது மித்ரா AI-யிடம் கேட்கவும்.',
  },
};
