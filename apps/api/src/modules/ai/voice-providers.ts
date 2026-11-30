import { SupportedLanguageCode } from '@vyapaarmitra/shared-types';

export type LanguageConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface LanguageDetectionResult {
  language: SupportedLanguageCode;
  confidence: LanguageConfidence;
  score: number;
  isCodeSwitched: boolean;
  provider: string;
}

export interface SpeechRecognitionResult {
  transcript: string;
  detectedLanguage?: SupportedLanguageCode;
  confidence: number;
  provider: string;
}

export interface SpeechRecognitionProvider {
  readonly name: string;
  transcribe(audioBuffer: Buffer, mimeType: string, hintLang?: SupportedLanguageCode): Promise<SpeechRecognitionResult>;
}

export interface LanguageDetectionProvider {
  readonly name: string;
  detect(text: string, fallbackLang?: SupportedLanguageCode): LanguageDetectionResult;
}

export interface TranslationProvider {
  readonly name: string;
  translate(text: string, targetLang: SupportedLanguageCode): Promise<{ translatedText: string; provider: string }>;
}

export interface SpeechSynthesisProvider {
  readonly name: string;
  isLanguageSupported(lang: SupportedLanguageCode): boolean;
}

/**
 * Deterministic multilingual script + lexical language detector for English, Hindi, and Marathi
 * (including Hinglish / Romanized code-switching). Swappable with any cloud ASR/LID adapter.
 */
export class HeuristicLanguageDetectionProvider implements LanguageDetectionProvider {
  readonly name = 'heuristic-lid-v1';

  detect(text: string, fallbackLang: SupportedLanguageCode = 'en-IN'): LanguageDetectionResult {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length < 2) {
      return { language: fallbackLang, confidence: 'LOW', score: 0.25, isCodeSwitched: false, provider: this.name };
    }

    const hasDevanagari = /[\u0900-\u097F]/.test(trimmed);
    const hasTamil = /[\u0B80-\u0BFF]/.test(trimmed);
    const lower = trimmed.toLowerCase();

    // Tamil Unicode & Romanized markers
    const tamilRoman = /\b(enakku|venum|vendam|irukka|pannunga|saapadu|enna|kudu|podu|nallaa|konjam|rendu|onnu|moonu|aama|aamam|illai)\b/i.test(lower);
    if (hasTamil || tamilRoman) {
      return { language: 'ta-IN', confidence: 'HIGH', score: 0.94, isCodeSwitched: /[a-zA-Z]/.test(trimmed), provider: this.name };
    }

    // Marathi-specific Devanagari & Romanized markers
    const marathiDevanagari = /(मला|तुम्हाला|आहे|नाही|पाहिजे|तिखट|शाकाहारी|खायचं|काहीतरी|करा|हो|काय|किती|माझं)/.test(trimmed);
    const marathiRoman = /\b(mala|tumhala|aahe|nahi|pahije|tikhat|shakahari|khaycha|kahitari|kasa|kay|kiti|dya|karaycha)\b/i.test(lower);

    // Hindi-specific Devanagari & Romanized (Hinglish) markers
    const hindiDevanagari = /(मुझे|आपको|चाहिए|है|नहीं|कुछ|खाना|मसालेदार|शाकाहारी|पनीर|ऑर्डर|करना|दिखाओ|बताओ|मेनू|हां|हाँ|ठीक|प्लेट|जोड़|हटा)/.test(trimmed);
    const hindiRoman = /\b(mujhe|aapko|chahiye|chaiye|kuch|khana|khane|dikhao|batao|karna|karo|hai|aur|ek|do|teen|char|paanch|masaledar|shakahari|teekha|tikha|bilkul|haan|ha|kya|kitna|kaise|jodo|hatao)\b/i.test(
      lower,
    );

    const englishWords = (lower.match(/\b(i|want|need|order|please|spicy|vegetarian|veg|menu|show|some|two|one|three|four|with|and|for|the|have|prefer|like)\b/g) || [])
      .length;

    if (marathiDevanagari) {
      return { language: 'mr-IN', confidence: 'HIGH', score: 0.94, isCodeSwitched: /[a-zA-Z]/.test(trimmed), provider: this.name };
    }
    if (hindiDevanagari) {
      return { language: 'hi-IN', confidence: 'HIGH', score: 0.94, isCodeSwitched: /[a-zA-Z]/.test(trimmed), provider: this.name };
    }
    if (hasDevanagari) {
      // Devanagari without strong lexical marker -> medium confidence Hindi/Marathi ambiguity
      return { language: fallbackLang === 'mr-IN' ? 'mr-IN' : 'hi-IN', confidence: 'MEDIUM', score: 0.65, isCodeSwitched: false, provider: this.name };
    }

    if (marathiRoman) {
      return { language: 'mr-IN', confidence: 'HIGH', score: 0.88, isCodeSwitched: englishWords > 0, provider: this.name };
    }
    if (hindiRoman) {
      return { language: 'hi-IN', confidence: 'HIGH', score: 0.89, isCodeSwitched: englishWords > 0, provider: this.name };
    }

    if (englishWords >= 1 || /^[a-zA-Z0-9\s.,!?'"-]+$/.test(trimmed)) {
      const conf: LanguageConfidence = englishWords >= 2 || trimmed.split(/\s+/).length >= 3 ? 'HIGH' : 'MEDIUM';
      return { language: 'en-IN', confidence: conf, score: conf === 'HIGH' ? 0.9 : 0.68, isCodeSwitched: false, provider: this.name };
    }

    return { language: fallbackLang, confidence: 'LOW', score: 0.35, isCodeSwitched: false, provider: this.name };
  }
}
