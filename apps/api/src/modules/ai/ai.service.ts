import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { GuestContext, MerchantContext } from '../../common/auth.guard';
import { hasPermission, SupportedLanguageCode } from '@vyapaarmitra/shared-types';
import { mitraChatSchema, vyapaarChatSchema } from '@vyapaarmitra/validation';
import { HeuristicLanguageDetectionProvider } from './voice-providers';
import { LlmRouterService } from './llm-router';

const NUMBER_WORDS: Record<string, number> = {
  one: 1, ek: 1, एक: 1, onnu: 1, ஒன்று: 1, a: 1, an: 1,
  two: 2, do: 2, दो: 2, don: 2, दोन: 2, rendu: 2, இரண்டு: 2,
  three: 3, teen: 3, तीन: 3, moonu: 3, மூன்று: 3,
  four: 4, char: 4, चार: 4, naalu: 4, நான்கு: 4,
  five: 5, paanch: 5, पांच: 5, पाच: 5, anju: 5, ஐந்து: 5,
  six: 6, chhe: 6, aaru: 6, ஆறு: 6,
};

const DISH_SCRIPT_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: 'paneer tikka', aliases: ['पनीर टिक्का', 'पनीर टीका', 'पनीर टिका', 'பனீர் டிக்கா', 'பன்னீர் டிக்கா'] },
  { canonical: 'kadai paneer', aliases: ['कड़ाई पनीर', 'कढ़ाई पनीर', 'कढाई पनीर', 'கடாய் பனீர்'] },
  { canonical: 'butter naan', aliases: ['बटर नान', 'பட்டர் நான்'] },
  { canonical: 'garlic naan', aliases: ['गार्लिक नान', 'लहसुन नान', 'கார்லிக் நான்'] },
  { canonical: 'tandoori roti', aliases: ['तंदूरी रोटी', 'रोटी', 'தந்தூரி ரொட்டி'] },
  { canonical: 'dal makhani', aliases: ['दाल मखनी', 'दाल मक्खनी', 'தால் மக்கனி'] },
  { canonical: 'veg biryani', aliases: ['वेज बिरयानी', 'बिरयानी', 'வெஜ் பிரியாணி', 'பிரியாணி'] },
  { canonical: 'jeera rice', aliases: ['जीरा राइस', 'जीरा चावल', 'ஜீரா ரைஸ்'] },
  { canonical: 'masala chai', aliases: ['मसाला चाय', 'चाय', 'மசாலா சாய்', 'டீ'] },
  { canonical: 'mango lassi', aliases: ['मैंगो लस्सी', 'आम लस्सी', 'लस्सी', 'மாம்பழ லஸ்ஸி', 'லஸ்ஸி'] },
  { canonical: 'gulab jamun', aliases: ['गुलाब जामुन', 'குலாப் ஜாமூன்'] },
];

const INGREDIENT_SYNONYMS: Record<string, string[]> = {
  atta: ['flour', 'maida', 'wheat'],
  maida: ['refined flour', 'flour'],
  dahi: ['curd', 'yogurt'],
  makkhan: ['butter'],
  pyaz: ['onion'],
  tamatar: ['tomato'],
  mirch: ['chilli', 'masala', 'spices'],
  chai: ['tea'],
  kaju: ['cashew'],
  chawal: ['rice', 'basmati'],
};

const MODULE_ROUTE_PERMS: Record<string, string> = {
  overview: 'dashboard:read',
  orders: 'orders:read',
  kds: 'kds:read',
  tables: 'orders:read',
  menu: 'menu:read',
  inventory: 'inventory:read',
  suppliers: 'inventory:read',
  pos: 'pos:read',
  payments: 'payments:read',
  customers: 'customers:read',
  feedback: 'dashboard:read',
  expenses: 'expenses:read',
  reports: 'reports:read',
  staff: 'staff:read',
  integrations: 'integrations:read',
  settings: 'settings:read',
  'vyapaar-ai': 'ai:read',
};

function extractQuantityAroundMatch(lower: string, idx: number, matchLen: number): number {
  // 1. Check prefix window right before the dish name: "Two Paneer Tikka", "Ek Butter Naan"
  const beforeWindow = lower.slice(Math.max(0, idx - 22), idx).trim();
  const beforeTokens = beforeWindow.split(/\s+/);
  for (let i = beforeTokens.length - 1; i >= Math.max(0, beforeTokens.length - 3); i--) {
    const tok = beforeTokens[i].replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, '');
    if (tok === 'and' || tok === 'aur' || tok === 'with') break;
    if (/^\d+$/.test(tok)) return Math.min(20, Math.max(1, parseInt(tok, 10)));
    if (NUMBER_WORDS[tok]) return NUMBER_WORDS[tok];
  }

  // 2. Check post-positional window (stop at conjunctions so we don't grab the next item's quantity!)
  // Matches: "Paneer Tikka ke do plate", "Paneer Tikka teen kar do", "Paneer Tikka 2"
  const afterRaw = lower.slice(idx + matchLen, Math.min(lower.length, idx + matchLen + 26));
  const afterClause = afterRaw.split(/\b(?:and|aur|with|bhi)\b|,/i)[0] || '';
  const afterTokens = afterClause.trim().split(/\s+/);
  for (const raw of afterTokens) {
    const tok = raw.replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, '');
    if (/^\d+$/.test(tok)) return Math.min(20, Math.max(1, parseInt(tok, 10)));
    if (NUMBER_WORDS[tok]) return NUMBER_WORDS[tok];
  }

  return 1;
}

function hasExplicitQuantityOrAddVerb(lower: string): boolean {
  if (/\d+/.test(lower)) return true;
  const words = lower.split(/\s+/).map((w) => w.replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, ''));
  if (words.some((w) => w !== 'a' && w !== 'an' && Boolean(NUMBER_WORDS[w]))) return true;
  return /(add|plate|plates|kar\s*do|order|jod|जोड़|डालो|प्लेट|लगा|कर\s*दो|சேர்க்க|பண்ணுங்க|ஆர்டர்)/i.test(lower);
}

function matchMenuItemsWithSpan<T extends { id: string; name: string }>(lower: string, menuItems: T[]) {
  const matched: Array<{ item: T; idx: number; len: number }> = [];
  const seen = new Set<string>();
  for (const item of menuItems) {
    const en = item.name.toLowerCase();
    const directIdx = lower.indexOf(en);
    if (directIdx !== -1) {
      matched.push({ item, idx: directIdx, len: en.length });
      seen.add(item.id);
      continue;
    }
    const aliasGroup = DISH_SCRIPT_ALIASES.find((g) => en.includes(g.canonical) || g.canonical.includes(en));
    if (aliasGroup) {
      for (const alias of aliasGroup.aliases) {
        const aIdx = lower.indexOf(alias);
        if (aIdx !== -1) {
          matched.push({ item, idx: aIdx, len: alias.length });
          seen.add(item.id);
          break;
        }
      }
    }
  }
  return matched;
}

interface MenuResultRef {
  menuItemId: string;
  name: string;
  price: number;
  isAvailable: boolean;
}

function matchMenuFromContext<T extends { id: string; name: string; isAvailable: boolean; price: unknown }>(
  lower: string,
  menuItems: T[],
  lastResults: MenuResultRef[],
): Array<{ item: T; idx: number; len: number }> {
  if (lastResults.length === 0) return [];
  const tokens = lower
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, ''))
    .filter((w) => w.length >= 4);
  if (tokens.length === 0) return [];

  const scored = lastResults
    .map((ref) => {
      const item = menuItems.find((m) => m.id === ref.menuItemId);
      if (!item) return null;
      const nameTokens = item.name
        .toLowerCase()
        .split(/\s+/)
        .map((w) => w.replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, ''))
        .filter((w) => w.length >= 3);
      let score = 0;
      for (const nt of nameTokens) {
        if (tokens.some((t) => t === nt || (t.length >= 4 && nt.length >= 4 && t.slice(0, 4) === nt.slice(0, 4)))) {
          score += 1;
        }
      }
      return score > 0 ? { item, score } : null;
    })
    .filter((x): x is { item: T; score: number } => x !== null);

  if (scored.length === 0) return [];
  const max = Math.max(...scored.map((s) => s.score));
  return scored
    .filter((s) => s.score === max)
    .map((s) => {
      const nameTokens = s.item.name
        .toLowerCase()
        .split(/\s+/)
        .map((w) => w.replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]/g, ''));
      const idx = Math.max(
        0,
        ...nameTokens
          .filter((nt) => nt.length >= 3)
          .map((nt) => {
            const exact = lower.indexOf(nt);
            if (exact >= 0) return exact;
            const partial = tokens.find((t) => t.length >= 4 && nt.length >= 4 && t.slice(0, 4) === nt.slice(0, 4));
            return partial ? lower.indexOf(partial) : -1;
          }),
      );
      return { item: s.item, idx, len: s.item.name.length };
    });
}

@Injectable()
export class AiService {
  private readonly lidProvider = new HeuristicLanguageDetectionProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    @Optional() private readonly llmRouter?: LlmRouterService,
  ) {}

  private getEngineMode(): 'DETERMINISTIC_FALLBACK' | 'CONFIGURED_LLM' {
    return process.env.LLM_API_KEY && process.env.LLM_PROVIDER !== 'deterministic'
      ? 'CONFIGURED_LLM'
      : 'DETERMINISTIC_FALLBACK';
  }

  private trace(stage: string, data: Record<string, unknown>) {
    if (process.env.VOICE_TRACE === 'false') return;
    console.log(JSON.stringify({ scope: 'mitra', stage, ...data }));
  }

  /**
   * MITRA AI — Context-aware, tool-grounded customer ordering engine
   */
  async handleMitraChat(guest: GuestContext, body: unknown) {
    const traceId = randomUUID();
    const parsed = mitraChatSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid chat message.' });
    }
    const { message, cart, autoDetectLanguage, clientMessageId } = parsed.data;
    const lower = message.toLowerCase().trim();
    this.trace('request', {
      traceId,
      chars: message.length,
      sessionId: parsed.data.sessionId,
      clientMessageId,
      message: process.env.NODE_ENV === 'production' ? undefined : message.slice(0, 160),
    });

    if (clientMessageId) {
      const cached = await this.prisma.idempotencyKey.findUnique({
        where: { tenantId_key_endpoint: { tenantId: guest.tenantId, key: clientMessageId, endpoint: 'guest/mitra/chat' } },
      });
      if (cached) {
        this.trace('idempotent_replay', { traceId, clientMessageId });
        return cached.responseJson as Record<string, unknown>;
      }
    }

    const persistIdempotency = async (response: Record<string, unknown>) => {
      if (!clientMessageId) return;
      try {
        await this.prisma.idempotencyKey.create({
          data: {
            tenantId: guest.tenantId,
            key: clientMessageId,
            endpoint: 'guest/mitra/chat',
            responseJson: response as unknown as object,
            statusCode: 201,
          },
        });
      } catch {}
    };

    // Resume existing session first to preserve language continuity & conversation slots
    const existingSession = parsed.data.sessionId
      ? await this.prisma.agentSession.findFirst({
          where: { id: parsed.data.sessionId, tenantId: guest.tenantId, guestSessionId: guest.guestSessionId },
          include: { messages: { orderBy: { createdAt: 'desc' }, take: 6 } },
        })
      : null;

    const lastAssistantMsg = existingSession?.messages?.find((m) => m.role === 'ASSISTANT');
    const lastMenuResults = (((lastAssistantMsg?.metadataJson as Record<string, unknown> | null)?.menuResults as
      | MenuResultRef[]
      | undefined) ?? []) as MenuResultRef[];

    const fallbackLang = (existingSession?.language as SupportedLanguageCode) || (parsed.data.language as SupportedLanguageCode);
    const detection = autoDetectLanguage
      ? this.lidProvider.detect(message, fallbackLang)
      : {
          language: parsed.data.language as SupportedLanguageCode,
          confidence: 'HIGH' as const,
          score: 1,
          isCodeSwitched: false,
          provider: 'manual-selection',
        };

    // Preserve session language on short/medium-confidence turns
    const language: SupportedLanguageCode =
      existingSession && detection.confidence !== 'HIGH' ? (existingSession.language as SupportedLanguageCode) : detection.language;

    const session =
      existingSession ??
      (await this.prisma.agentSession.create({
        data: {
          tenantId: guest.tenantId,
          outletId: guest.outletId,
          agentType: 'MITRA_AI',
          guestSessionId: guest.guestSessionId,
          language,
        },
        include: { messages: true },
      }));

    if (existingSession && existingSession.language !== language && detection.confidence === 'HIGH') {
      await this.prisma.agentSession.update({ where: { id: session.id }, data: { language } });
    }

    await this.prisma.conversationMessage.create({
      data: {
        agentSessionId: session.id,
        role: 'USER',
        content: message,
        language,
        metadataJson: { traceId, detectedLanguage: detection.language, confidence: detection.confidence },
      },
    });

    if (detection.confidence === 'LOW' && !existingSession) {
      const clarify = 'क्या आप हिंदी में बात करना चाहेंगे, मराठी में, या English में? Please say or tap your preferred language.';
      await this.prisma.conversationMessage.create({
        data: { agentSessionId: session.id, role: 'ASSISTANT', content: clarify, language },
      });
      const clarifyResponse = {
        traceId,
        sessionId: session.id,
        intent: 'CHANGE_LANGUAGE',
        engineMode: this.getEngineMode(),
        detectedLanguage: detection.language,
        languageConfidence: detection.confidence,
        reply: clarify,
        actions: [],
        suggestedItems: [],
        cartUpdates: [],
        readyToConfirm: false,
      };
      await persistIdempotency(clarifyResponse as unknown as Record<string, unknown>);
      return clarifyResponse;
    }

    const menuItems = await this.prisma.menuItem.findMany({
      where: { tenantId: guest.tenantId, outletId: guest.outletId, isArchived: false },
      include: { category: { select: { name: true } } },
    });
    const outlet = await this.prisma.outlet.findUnique({ where: { id: guest.outletId } });
    const taxRatePct = Number(outlet?.taxRatePct ?? 5);

    const computeCartSummary = (currentCart: Array<{ menuItemId: string; quantity: number }>) => {
      const lines = currentCart
        .map((c) => {
          const m = menuItems.find((x) => x.id === c.menuItemId);
          return m ? { menuItemId: m.id, name: m.name, price: Number(m.price), quantity: c.quantity } : null;
        })
        .filter((x): x is { menuItemId: string; name: string; price: number; quantity: number } => x !== null);
      const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
      const tax = Number(((subtotal * taxRatePct) / 100).toFixed(2));
      const total = Number((subtotal + tax).toFixed(2));
      return { lines, subtotal, tax, total };
    };

    const respond = async (payload: {
      intent: string;
      entities?: Record<string, unknown>;
      toolUsed: string;
      reply: string;
      actions?: Array<Record<string, unknown>>;
      suggestedItems?: unknown[];
      cartUpdates?: unknown[];
      shouldPlaceOrder?: boolean;
      readyToConfirm?: boolean;
      estimatedTotal?: number;
      extraMeta?: Record<string, unknown>;
    }) => {
      await this.prisma.conversationMessage.create({
        data: {
          agentSessionId: session.id,
          role: 'ASSISTANT',
          content: payload.reply,
          language,
          metadataJson: {
            traceId,
            intent: payload.intent,
            toolUsed: payload.toolUsed,
            actions: (payload.actions ?? []) as unknown as string,
            ...(payload.extraMeta ?? {}),
          },
        },
      });
      const response = {
        traceId,
        sessionId: session.id,
        intent: payload.intent,
        entities: payload.entities ?? {},
        toolUsed: payload.toolUsed,
        engineMode: this.getEngineMode(),
        detectedLanguage: language,
        languageConfidence: detection.confidence,
        isCodeSwitched: detection.isCodeSwitched,
        reply: payload.reply,
        actions: payload.actions ?? [],
        suggestedItems: payload.suggestedItems ?? [],
        cartUpdates: payload.cartUpdates ?? [],
        shouldPlaceOrder: payload.shouldPlaceOrder ?? false,
        readyToConfirm: payload.readyToConfirm ?? false,
        estimatedTotal: payload.estimatedTotal,
      };
      await persistIdempotency(response as unknown as Record<string, unknown>);
      this.trace('response', {
        traceId,
        sessionId: session.id,
        intent: payload.intent,
        toolUsed: payload.toolUsed,
        actionCount: (payload.actions ?? []).length,
        replyChars: payload.reply.length,
      });
      return response;
    };

    // 1. CLEAR_CART
    if (/(clear\s*cart|empty\s*cart|cart\s*khali|कार्ट\s*खाली)/i.test(lower)) {
      const reply =
        language === 'hi-IN'
          ? 'ठीक है, आपका कार्ट खाली कर दिया गया है।'
          : language === 'mr-IN'
            ? 'ठीक आहे, तुमची कार्ट रिकामी केली आहे.'
            : 'Done! Your cart has been cleared.';
      return respond({ intent: 'CLEAR_CART', toolUsed: 'clear_cart', reply, actions: [{ type: 'CLEAR_CART' }] });
    }

    // 2. VIEW_CART / GET_CART_TOTAL
    if (/(cart\s*mein\s*kya|what.*in.*cart|view\s*cart|show\s*cart|my\s*cart|cart\s*total|total\s*kitna|बिल\s*कितना|कार्ट)/i.test(lower) && !/(add|remove|hatao|kar\s*do|confirm|place)/i.test(lower)) {
      const { lines, total } = computeCartSummary(cart);
      if (lines.length === 0) {
        const reply =
          language === 'hi-IN'
            ? 'आपका कार्ट अभी खाली है। आप मेनू से कुछ चुन सकते हैं या मुझे डिश का नाम बता सकते हैं।'
            : 'Your cart is currently empty. Tell me what you would like to add!';
        return respond({ intent: 'VIEW_CART', toolUsed: 'get_cart', reply });
      }
      const desc = lines.map((l) => `${l.quantity}× ${l.name} (₹${l.price * l.quantity})`).join(', ');
      const reply =
        language === 'hi-IN'
          ? `आपके कार्ट में अभी ${desc} है। टैक्स सहित कुल राशि ₹${total.toFixed(2)} है। क्या मैं ऑर्डर कन्फर्म करूँ?`
          : `In your cart: ${desc}. Total with ${taxRatePct}% tax is ₹${total.toFixed(2)}. Would you like to confirm this order?`;
      return respond({ intent: 'VIEW_CART', toolUsed: 'get_cart', reply, estimatedTotal: total, readyToConfirm: true });
    }

    // 3. PREPARE_ORDER ("Order confirm karo" / "Place order")
    if (/^(order\s*confirm\s*karo|confirm\s*order|place\s*(my\s*)?order|checkout|ऑर्डर\s*कन्फर्म\s*करो)[.!?\s]*$/i.test(lower)) {
      const { lines, total } = computeCartSummary(cart);
      if (lines.length === 0) {
        return respond({
          intent: 'PREPARE_ORDER',
          toolUsed: 'prepare_order_summary',
          reply: language === 'hi-IN' ? 'आपका कार्ट खाली है। पहले कुछ आइटम जोड़ें।' : 'Your cart is empty. Please add items first.',
        });
      }
      const desc = lines.map((l) => `${l.quantity} ${l.name}`).join(', ');
      const reply =
        language === 'hi-IN'
          ? `आपका ऑर्डर है: ${desc}। कुल ₹${total.toFixed(2)} (${taxRatePct}% टैक्स सहित) है। क्या मैं ${guest.tableLabel} के लिए यह ऑर्डर कन्फर्म कर दूँ?`
          : `Your order is ${desc}. Your total is ₹${total.toFixed(2)} (including ${taxRatePct}% tax). Shall I place this order for ${guest.tableLabel}?`;
      return respond({
        intent: 'PREPARE_ORDER',
        toolUsed: 'prepare_order_summary',
        reply,
        actions: [{ type: 'REQUEST_ORDER_CONFIRMATION' }],
        readyToConfirm: true,
        estimatedTotal: total,
      });
    }

    // 4. CONFIRM_PENDING_SUGGESTION or CONFIRM_ORDER ("Haan" / "Yes" / "Confirm" / "Haan confirm kar do")
    const isVoiceConfirm =
      /^(haan|ha|yes|confirm|ok|okay|kar\s*do|add\s*kar\s*do|jod\s*do|place\s*it|send\s*to\s*kitchen|हो|करा|ठीक\s*है|हां|हाँ|जोड़\s*दो|ஆம்|சரி|சேர்க்கவும்)[.!?\s]*$/i.test(lower) ||
      /\b(confirm\s*(?:the\s*|my\s*)?order|place\s*(?:the\s*|my\s*)?order|order\s*(?:ko\s*)?confirm\s*(?:kar\s*do|karo)?|haan\s*confirm|order\s*bhej\s*do|send\s*to\s*kitchen|confirm\s*karo|कन्फर्म\s*कर\s*दो|ऑर्डर\s*कन्फर्म|ऑर्डर\s*भेज\s*दो|हां\s*कन्फर्म)\b/i.test(lower);
    const pendingSuggested = (lastAssistantMsg?.metadataJson as Record<string, unknown> | null)?.pendingSuggestedItem as
      | { menuItemId: string; name: string; price: number; quantity: number }
      | undefined;

    if (isVoiceConfirm && pendingSuggested) {
      const m = menuItems.find((x) => x.id === pendingSuggested.menuItemId && x.isAvailable);
      if (m) {
        const qty = pendingSuggested.quantity || 1;
        const subtotal = cart.reduce((s: number, c: any) => {
          const cm = menuItems.find((x) => x.id === c.menuItemId);
          return s + (cm ? Number(cm.price) * c.quantity : 0);
        }, 0) + Number(m.price) * qty;
        const total = Number((subtotal + (subtotal * taxRatePct) / 100).toFixed(2));
        const reply =
          language === 'hi-IN'
            ? `जी बिल्कुल! ${qty}× ${m.name} आपके कार्ट में जोड़ दिया है (अनुमानित कुल ₹${total.toFixed(2)})। और कुछ चाहिए या ऑर्डर कन्फर्म करूँ?`
            : language === 'ta-IN'
              ? `சரி! ${qty}× ${m.name} உங்கள் கார்ட்டில் சேர்க்கப்பட்டது (மொத்தம் ₹${total.toFixed(2)}). வேறு ஏதாவது வேண்டுமா அல்லது ஆர்டரை உறுதி செய்யலாமா?`
              : language === 'mr-IN'
                ? `हो नक्की! ${qty}× ${m.name} तुमच्या कार्टमध्ये जोडले आहे (एकूण ₹${total.toFixed(2)}). आणखी काही हवे का?`
                : `Done! Added ${qty}× ${m.name} to your cart (est. ₹${total.toFixed(2)} incl. tax). Anything else, or shall we confirm your order?`;
        return respond({
          intent: 'ADD_TO_CART',
          entities: { items: [{ name: m.name, quantity: qty, menuItemId: m.id }] },
          toolUsed: 'add_to_cart',
          reply,
          actions: [{ type: 'ADD_TO_CART', menuItemId: m.id, name: m.name, price: Number(m.price), quantity: qty }],
          cartUpdates: [{ menuItemId: m.id, name: m.name, price: Number(m.price), quantity: qty, available: true }],
          estimatedTotal: total,
          readyToConfirm: true,
        });
      }
    }

    if (isVoiceConfirm && cart.length > 0) {
      const { total } = computeCartSummary(cart);
      const reply =
        language === 'hi-IN'
          ? `ठीक है! मैं ${guest.tableLabel} के लिए ₹${total.toFixed(2)} का ऑर्डर अभी किचन में भेज रहा हूँ।`
          : language === 'ta-IN'
            ? `சரி! ${guest.tableLabel} மேசைக்கான ₹${total.toFixed(2)} ஆர்டரை இப்போது சமையலறைக்கு அனுப்புகிறேன்.`
            : `Got it! Placing your ₹${total.toFixed(2)} order for ${guest.tableLabel} with the kitchen now.`;
      return respond({
        intent: 'CONFIRM_ORDER',
        toolUsed: 'place_confirmed_order',
        reply,
        actions: [{ type: 'PLACE_ORDER' }],
        shouldPlaceOrder: true,
        readyToConfirm: true,
        estimatedTotal: total,
      });
    }

    // 5. GET_ORDER_STATUS
    if (/(order\s*status|where\s*is\s*my\s*order|mera\s*order|ऑर्डर\s*कहाँ)/i.test(lower)) {
      const guestOrders = await this.prisma.order.findMany({
        where: { tenantId: guest.tenantId, guestSessionId: guest.guestSessionId },
        orderBy: { createdAt: 'desc' },
        take: 3,
      });
      if (guestOrders.length === 0) {
        return respond({ intent: 'GET_ORDER_STATUS', toolUsed: 'get_order_status', reply: 'You have not placed an order yet in this table session.' });
      }
      const latest = guestOrders[0];
      return respond({
        intent: 'GET_ORDER_STATUS',
        toolUsed: 'get_order_status',
        reply: `Order ${latest.orderNumber} for ${guest.tableLabel} is currently ${latest.status}.`,
      });
    }

    // 6. ALLERGEN / SAFETY CHECK
    if (/(allerg|peanut|nut|gluten|dairy|milk|lactose|medical|diabetic|एलर्जी|ॲलर्जी)/i.test(lower)) {
      const matched = menuItems.filter((m) => lower.includes(m.name.toLowerCase()));
      const lines = matched.map(
        (m) => `• ${m.name}: ${m.allergens.length > 0 ? `Allergens: ${m.allergens.join(', ')}` : 'No allergens listed — confirm with staff.'}`,
      );
      const reply =
        lines.length > 0
          ? `${lines.join('\n')}\nFor severe allergies, please confirm directly with restaurant staff.`
          : 'For accurate allergen safety, please check each dish’s allergen tags and confirm directly with restaurant staff.';
      return respond({
        intent: 'GET_ITEM_DETAILS',
        toolUsed: 'get_menu_item',
        reply,
        extraMeta: {
          menuResults: matched.map((m) => ({
            menuItemId: m.id,
            name: m.name,
            price: Number(m.price),
            isAvailable: m.isAvailable,
          })),
        },
      });
    }

    // 7. REMOVE_FROM_CART / UPDATE_CART_ITEM / ADD_TO_CART (Multilingual menu item resolution!)
    let effectiveSpans = matchMenuItemsWithSpan(lower, menuItems);
    if (effectiveSpans.length === 0 && lastMenuResults.length > 0 && (hasExplicitQuantityOrAddVerb(lower) || lower.split(/\s+/).length <= 3)) {
      const contextSpans = matchMenuFromContext(lower, menuItems, lastMenuResults);
      if (contextSpans.length > 1) {
        const options = contextSpans.map((c) => c.item.name);
        const reply =
          language === 'hi-IN'
            ? `आपका मतलब कौन सी डिश से है — ${options.join(' या ')}?`
            : language === 'ta-IN'
              ? `எந்த உணவைக் குறிப்பிடுகிறீர்கள் — ${options.join(' அல்லது ')}?`
              : `Which dish did you mean — ${options.join(' or ')}?`;
        return respond({
          intent: 'CLARIFY_ITEM',
          toolUsed: 'clarify_item',
          reply,
          suggestedItems: contextSpans.map((c) => ({
            id: c.item.id,
            name: c.item.name,
            price: Number(c.item.price),
            isAvailable: c.item.isAvailable,
          })),
          extraMeta: {
            menuResults: contextSpans.map((c) => ({
              menuItemId: c.item.id,
              name: c.item.name,
              price: Number(c.item.price),
              isAvailable: c.item.isAvailable,
            })),
          },
        });
      }
      effectiveSpans = contextSpans;
    }

    if (effectiveSpans.length > 0) {
      const isRemove = /(remove|hatao|delete|cancel|nikal|कम\s*करो|हटाओ|நீக்கு|வேண்டாம்)/i.test(lower);
      const isSetQty = /(kar\s*do|set\s*to|ki\s*jagah|instead\s*of|change\s*to|कर\s*दो|மாற்று)/i.test(lower) && !/(add|aur|bhi|plus|डालो|जोड़ो|சேர்)/i.test(lower);

      if (isRemove) {
        const actions: Array<Record<string, unknown>> = [];
        const names: string[] = [];
        for (const { item, idx, len } of effectiveSpans) {
          const qty = extractQuantityAroundMatch(lower, idx, len);
          actions.push({ type: 'REMOVE_FROM_CART', menuItemId: item.id, name: item.name, quantity: qty });
          names.push(`${qty}× ${item.name}`);
        }
        const reply =
          language === 'hi-IN'
            ? `ठीक है, ${names.join(' और ')} कार्ट से हटा दिया गया है।`
            : language === 'ta-IN'
              ? `சரி, ${names.join(' மற்றும் ')} உங்கள் கார்ட்டிலிருந்து நீக்கப்பட்டது.`
              : `Removed ${names.join(', ')} from your cart.`;
        return respond({
          intent: 'REMOVE_FROM_CART',
          entities: { items: names },
          toolUsed: 'remove_from_cart',
          reply,
          actions,
        });
      }

      if (isSetQty) {
        const actions: Array<Record<string, unknown>> = [];
        const names: string[] = [];
        for (const { item, idx, len } of effectiveSpans) {
          const qty = extractQuantityAroundMatch(lower, idx, len);
          if (!item.isAvailable) continue;
          actions.push({ type: 'SET_CART_QTY', menuItemId: item.id, name: item.name, price: Number(item.price), quantity: qty });
          names.push(`${qty}× ${item.name}`);
        }
        const reply =
          language === 'hi-IN'
            ? `अपडेट कर दिया! अब आपके कार्ट में ${names.join(' और ')} हैं। और कुछ चाहिए?`
            : language === 'ta-IN'
              ? `புதுப்பிக்கப்பட்டது! இப்போது உங்கள் கார்ட்டில் ${names.join(', ')} உள்ளது. வேறு ஏதாவது வேண்டுமா?`
              : `Updated! Your cart now has ${names.join(', ')}. Anything else?`;
        return respond({
          intent: 'UPDATE_CART_ITEM',
          entities: { items: names },
          toolUsed: 'update_cart_item',
          reply,
          actions,
        });
      }

      // Conversational confirmation when user expresses interest in a single dish without quantity or "add" verb (e.g. "mujhe paneer tikka chaiye")
      if (effectiveSpans.length === 1 && !hasExplicitQuantityOrAddVerb(lower) && effectiveSpans[0].item.isAvailable) {
        const item = effectiveSpans[0].item;
        const price = Number(item.price);
        const reply =
          language === 'hi-IN'
            ? `जी बिल्कुल! ${item.name} ₹${price} का है। क्या मैं 1 प्लेट आपके कार्ट में जोड़ दूँ?`
            : language === 'ta-IN'
              ? `நிச்சயமாக! ${item.name} ₹${price}. 1 பிளேட் உங்கள் கார்ட்டில் சேர்க்கட்டுமா?`
              : language === 'mr-IN'
                ? `नक्की! ${item.name} ₹${price} ला आहे. मी 1 प्लेट तुमच्या कार्टमध्ये जोडू का?`
                : `Sure! ${item.name} is ₹${price}. Would you like me to add 1 to your cart?`;
        return respond({
          intent: 'GET_ITEM_DETAILS',
          entities: { items: [{ name: item.name, price, menuItemId: item.id }] },
          toolUsed: 'confirm_add_prompt',
          reply,
          suggestedItems: [
            {
              id: item.id,
              name: item.name,
              description: item.description,
              price,
              isVeg: item.isVeg,
              spiceLevel: item.spiceLevel,
              isAvailable: item.isAvailable,
              allergens: item.allergens,
            },
          ],
          extraMeta: {
            pendingSuggestedItem: { menuItemId: item.id, name: item.name, price, quantity: 1 },
            menuResults: [{ menuItemId: item.id, name: item.name, price, isAvailable: item.isAvailable }],
          },
        });
      }

      // ADD_TO_CART (when quantity, "plate", or "add" is given)
      const cartUpdates: Array<{ menuItemId: string; name: string; price: number; quantity: number; available: boolean }> = [];
      for (const { item, idx, len } of effectiveSpans) {
        const qty = extractQuantityAroundMatch(lower, idx, len);
        cartUpdates.push({
          menuItemId: item.id,
          name: item.name,
          price: Number(item.price),
          quantity: qty,
          available: item.isAvailable,
        });
      }

      const availableUpdates = cartUpdates.filter((u) => u.available);
      const unavailableUpdates = cartUpdates.filter((u) => !u.available);
      const actions = availableUpdates.map((u) => ({
        type: 'ADD_TO_CART',
        menuItemId: u.menuItemId,
        name: u.name,
        price: u.price,
        quantity: u.quantity,
      }));

      // Calculate updated cart total
      const mergedMap = new Map<string, { name: string; price: number; qty: number }>();
      for (const c of cart) {
        const m = menuItems.find((x) => x.id === c.menuItemId);
        if (m) mergedMap.set(m.id, { name: m.name, price: Number(m.price), qty: c.quantity });
      }
      for (const u of availableUpdates) {
        const prev = mergedMap.get(u.menuItemId);
        mergedMap.set(u.menuItemId, { name: u.name, price: u.price, qty: (prev?.qty ?? 0) + u.quantity });
      }
      const totalItemsCount = [...mergedMap.values()].reduce((s, x) => s + x.qty, 0);
      const subtotal = [...mergedMap.values()].reduce((s, x) => s + x.price * x.qty, 0);
      const total = Number((subtotal + (subtotal * taxRatePct) / 100).toFixed(2));

      const addedDesc = availableUpdates.map((u) => `${u.quantity} ${u.name}`).join(' और ');
      const addedDescEn = availableUpdates.map((u) => `${u.quantity}× ${u.name}`).join(', ');
      let reply = '';
      if (availableUpdates.length > 0) {
        if (language === 'hi-IN') {
          reply = `ठीक है! ${addedDesc} आपके कार्ट में जोड़ दिए हैं (कार्ट में कुल ${totalItemsCount} आइटम, अनुमानित कुल ₹${total.toFixed(2)})। और कुछ चाहिए या ऑर्डर कन्फर्म करूँ?`;
        } else if (language === 'ta-IN') {
          reply = `சரி! ${addedDescEn} உங்கள் கார்ட்டில் சேர்க்கப்பட்டது (${totalItemsCount} உணவுகள், மொத்தம் ₹${total.toFixed(2)}). வேறு ஏதாவது வேண்டுமா அல்லது ஆர்டரை உறுதி செய்யலாமா?`;
        } else if (language === 'mr-IN') {
          reply = `छान! ${addedDescEn} तुमच्या कार्टमध्ये जोडले आहेत (एकूण ₹${total.toFixed(2)}). आणखी काही हवे आहे का?`;
        } else {
          reply = `Done! Added ${addedDescEn} to your cart (${totalItemsCount} item(s), est. ₹${total.toFixed(2)} incl. tax). Anything else, or shall we confirm the order?`;
        }
      }
      if (unavailableUpdates.length > 0) {
        reply += ` Note: ${unavailableUpdates.map((u) => u.name).join(', ')} is currently sold out.`;
      }

      return respond({
        intent: 'ADD_TO_CART',
        entities: { items: availableUpdates.map((u) => ({ name: u.name, quantity: u.quantity, menuItemId: u.menuItemId })) },
        toolUsed: 'add_to_cart',
        reply,
        actions,
        cartUpdates: availableUpdates,
        estimatedTotal: total,
        readyToConfirm: availableUpdates.length > 0,
        extraMeta: {
          menuResults: availableUpdates.map((u) => ({
            menuItemId: u.menuItemId,
            name: u.name,
            price: u.price,
            isAvailable: true,
          })),
        },
      });
    }

    // 8. GET_RECOMMENDATIONS (Real database order counts & ratings — never fabricated)
    if (/(best|popular|famous|special|sabse\s*achh|zyada\s*pasand|recommend|top\s*dish)/i.test(lower)) {
      const topSold = await this.prisma.orderItem.groupBy({
        by: ['menuItemId', 'itemName'],
        where: { order: { tenantId: guest.tenantId, outletId: guest.outletId, status: { not: 'CANCELLED' } } },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 4,
      });

      const availableTop = topSold
        .map((t) => menuItems.find((m) => m.id === t.menuItemId && m.isAvailable))
        .filter((m): m is (typeof menuItems)[number] => Boolean(m));

      const picks = availableTop.length > 0 ? availableTop : menuItems.filter((m) => m.isAvailable && m.tags.includes('bestseller')).slice(0, 4);
      const listText = picks.map((p) => `${p.name} (₹${Number(p.price)})`).join(', ');
      const basisNote =
        availableTop.length > 0
          ? language === 'hi-IN'
            ? `हाल के ऑर्डर्स के हिसाब से हमारे पॉपुलर व्यंजन हैं: ${listText}। इनमें से क्या जोड़ें?`
            : `Based on recent orders at this outlet, our popular available dishes are: ${listText}. Which would you like to try?`
          : `Our chef-featured available dishes are: ${listText}. (Live order popularity data is still building.)`;

      return respond({
        intent: 'GET_RECOMMENDATIONS',
        toolUsed: 'get_recommendations',
        reply: basisNote,
        suggestedItems: picks.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          price: Number(c.price),
          isVeg: c.isVeg,
          spiceLevel: c.spiceLevel,
          isAvailable: c.isAvailable,
          allergens: c.allergens,
        })),
        extraMeta: {
          menuResults: picks.map((c) => ({
            menuItemId: c.id,
            name: c.name,
            price: Number(c.price),
            isAvailable: c.isAvailable,
          })),
        },
      });
    }

    // 9. SEARCH_MENU_ITEM / FILTER_MENU
    const wantsVeg = /(veg|vegetarian|shakahari|शाकाहारी)/i.test(lower) && !/non[\s-]?veg/i.test(lower);
    const wantsNonVeg = /(non[\s-]?veg|chicken|mutton)/i.test(lower);
    const wantsSpicy = /(spicy|tikha|teekha|masaledar|मसालेदार|तिखट)/i.test(lower);
    const wantsPaneer = /(paneer|पनीर)/i.test(lower);
    const wantsBread = /(naan|roti|bread|नान|रोटी)/i.test(lower);
    const wantsRice = /(rice|biryani|chawal|भात|बिर्याणी)/i.test(lower);
    const wantsDrink = /(chai|tea|lassi|soda|drink|beverage|चाय)/i.test(lower);

    const isBroadSpicyVeg = (wantsVeg || wantsSpicy) && !wantsPaneer && !wantsBread && !wantsRice && !wantsDrink;

    let candidates = menuItems.filter((m) => m.isAvailable);
    if (wantsVeg) candidates = candidates.filter((m) => m.isVeg);
    if (wantsNonVeg) candidates = candidates.filter((m) => !m.isVeg);
    if (wantsSpicy) candidates = candidates.filter((m) => m.spiceLevel === 'SPICY' || m.spiceLevel === 'EXTRA_SPICY');
    if (wantsPaneer) candidates = candidates.filter((m) => m.name.toLowerCase().includes('paneer') || m.tags.includes('paneer'));
    if (wantsBread) candidates = candidates.filter((m) => m.tags.includes('bread') || m.tags.includes('naan') || m.tags.includes('roti'));
    if (wantsRice) candidates = candidates.filter((m) => m.tags.includes('rice') || m.tags.includes('biryani'));
    if (wantsDrink) candidates = candidates.filter((m) => m.tags.includes('drink') || m.tags.includes('chai'));

    if (candidates.length === 0) {
      candidates = menuItems.filter((m) => m.isAvailable && m.tags.includes('bestseller')).slice(0, 5);
    } else {
      candidates = candidates.slice(0, 5);
    }

    const wantsExplicitMenu = /(menu|मेनू|மெனு|list|items|kya\s*hai|क्या\s*है|enna\s*irukku)/i.test(lower);
    const hasFilter = wantsVeg || wantsNonVeg || wantsSpicy || wantsPaneer || wantsBread || wantsRice || wantsDrink || wantsExplicitMenu;

    if (!hasFilter && this.llmRouter) {
      const availableList = menuItems
        .filter((m) => m.isAvailable)
        .map((m) => `${m.name} (₹${Number(m.price)}, ${m.isVeg ? 'Veg' : 'Non-Veg'}, ${m.spiceLevel})`)
        .join('; ');
      const langInstruction =
        language === 'hi-IN'
          ? 'Reply ONLY in natural conversational Hindi (Devanagari script).'
          : language === 'ta-IN'
            ? 'Reply ONLY in natural conversational Tamil (Tamil script).'
            : language === 'mr-IN'
              ? 'Reply ONLY in natural conversational Marathi (Devanagari script).'
              : 'Reply ONLY in natural conversational English.';
      const llmRes = await this.llmRouter.completeJson(
        `You are Mitra AI, a warm, helpful restaurant waiter for ${guest.tableLabel}. ${langInstruction} Answer the customer's question concisely in 1-2 sentences using ONLY these available menu items: ${availableList}. Never invent dishes or prices.`,
        message,
        { timeoutMs: 5000 },
      );
      if (llmRes?.content) {
        return respond({
          intent: 'GENERAL_QA',
          toolUsed: `llm_${llmRes.provider}`,
          reply: llmRes.content,
          suggestedItems: [],
        });
      }
    }

    const namesList = candidates.map((c) => `${c.name} (₹${Number(c.price)})`).join(', ');
    let reply = '';
    if (isBroadSpicyVeg) {
      reply =
        language === 'hi-IN'
          ? `बिल्कुल! आपको पनीर पसंद है, राइस या कुछ स्नैक्स? हमारे पास ${namesList} उपलब्ध हैं।`
          : language === 'ta-IN'
            ? `நிச்சயமாக! உங்களுக்கு பனீர், ரைஸ் அல்லது ஸ்நாக்ஸ் எது விருப்பம்? எங்களிடம் ${namesList} உள்ளது.`
            : language === 'mr-IN'
              ? `नक्की! तुम्हाला पनीर, राइस की स्नॅक्स आवडतील? आमच्याकडे ${namesList} उपलब्ध आहेत.`
              : `Sure! Would you prefer paneer, rice, or a snack? Here are our live spicy vegetarian options: ${namesList}.`;
    } else if (language === 'hi-IN') {
      reply = `हमारे पास ये उपलब्ध विकल्प हैं: ${namesList}। आप इनमें से क्या ऑर्डर करना चाहेंगे?`;
    } else if (language === 'ta-IN') {
      reply = `எங்களிடம் உள்ள உணவுகள்: ${namesList}. இதில் எதை ஆர்டர் செய்ய விரும்புகிறீர்கள்?`;
    } else if (language === 'mr-IN') {
      reply = `आमच्याकडे हे उपलब्ध पर्याय आहेत: ${namesList}. यापैकी तुम्हाला काय ऑर्डर करायला आवडेल?`;
    } else {
      reply = `Here are our available menu options: ${namesList}. Which one would you like to add?`;
    }

    return respond({
      intent: 'SEARCH_MENU_ITEM',
      toolUsed: 'search_menu',
      reply,
      suggestedItems: candidates.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        price: Number(c.price),
        isVeg: c.isVeg,
        spiceLevel: c.spiceLevel,
        isAvailable: c.isAvailable,
        allergens: c.allergens,
      })),
      extraMeta: {
        menuResults: candidates.map((c) => ({
          menuItemId: c.id,
          name: c.name,
          price: Number(c.price),
          isAvailable: c.isAvailable,
        })),
      },
    });
  }

  /**
   * VYAPAAR AI — Intent-Action-Navigation Business Agent
   */
  async handleVyapaarChat(merchant: MerchantContext, body: unknown) {
    const traceId = randomUUID();
    const parsed = vyapaarChatSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid query.' });
    }
    const { message, outletId, language, sessionId } = parsed.data;
    const lower = message.toLowerCase().trim();

    const existing = sessionId
      ? await this.prisma.agentSession.findFirst({
          where: { id: sessionId, tenantId: merchant.tenantId, agentType: 'VYAPAAR_AI', userId: merchant.userId },
        })
      : null;

    const session =
      existing ??
      (await this.prisma.agentSession.create({
        data: {
          tenantId: merchant.tenantId,
          outletId: outletId ?? merchant.outletId ?? null,
          agentType: 'VYAPAAR_AI',
          userId: merchant.userId,
          language,
        },
      }));

    await this.prisma.conversationMessage.create({
      data: { agentSessionId: session.id, role: 'USER', content: message, language, metadataJson: { traceId } },
    });

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const buildResponse = async (opts: {
      intent: string;
      entities?: Record<string, unknown>;
      toolUsed: string;
      toolsUsed?: string[];
      reply: string;
      actions?: Array<Record<string, unknown>>;
      pendingAction?: Record<string, unknown>;
      data?: unknown;
    }) => {
      await this.prisma.conversationMessage.create({
        data: { agentSessionId: session.id, role: 'ASSISTANT', content: opts.reply, language, metadataJson: { traceId, intent: opts.intent } },
      });
      return {
        traceId,
        sessionId: session.id,
        intent: opts.intent,
        entities: opts.entities ?? {},
        engineMode: this.getEngineMode(),
        reply: opts.reply,
        replyMeta: { text: opts.reply, language, speak: true },
        actions: opts.actions ?? [],
        toolUsed: opts.toolUsed,
        toolsUsed: opts.toolsUsed ?? [opts.toolUsed],
        requires_confirmation: Boolean(opts.pendingAction),
        pendingAction: opts.pendingAction,
        data: opts.data,
      };
    };

    const assertRoutePermission = (tab: string) => {
      const reqPerm = MODULE_ROUTE_PERMS[tab];
      if (reqPerm && !hasPermission(merchant.role, reqPerm)) {
        throw new ForbiddenException({
          code: 'PERMISSION_DENIED',
          message: `Role ${merchant.role} is not permitted to open ${tab}.`,
        });
      }
    };

    // 1. OPEN_RECORD: "Open the latest order" / "Open order SG-1001"
    if (/(open|show|find)\s+(the\s+)?latest\s+order/i.test(lower)) {
      assertRoutePermission('orders');
      const latest = await this.prisma.order.findFirst({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}) },
        include: { table: { select: { label: true } } },
        orderBy: { createdAt: 'desc' },
      });
      if (!latest) {
        return buildResponse({
          intent: 'OPEN_RECORD',
          toolUsed: 'open_order_detail',
          reply: 'There are no orders yet. I have opened the Orders view.',
          actions: [{ type: 'NAVIGATE', tab: 'orders' }],
        });
      }
      return buildResponse({
        intent: 'OPEN_RECORD',
        entities: { orderId: latest.id, orderNumber: latest.orderNumber },
        toolUsed: 'open_order_detail',
        reply: `Opened latest order ${latest.orderNumber} (${latest.table?.label ?? 'Counter'}, ${latest.status}, ₹${Number(latest.totalAmount).toFixed(2)}).`,
        actions: [
          { type: 'NAVIGATE', tab: 'orders' },
          { type: 'OPEN_ORDER_DETAIL', orderId: latest.id },
        ],
        data: latest,
      });
    }

    const orderNumMatch = lower.match(/(?:open|find|show|check)\s+order\s+#?([a-z0-9-]+)/i);
    if (orderNumMatch && !/latest/i.test(lower)) {
      assertRoutePermission('orders');
      const token = orderNumMatch[1].trim();
      const found = await this.prisma.order.findFirst({
        where: { tenantId: merchant.tenantId, orderNumber: { contains: token, mode: 'insensitive' } },
        include: { table: { select: { label: true } } },
      });
      if (!found) {
        return buildResponse({
          intent: 'SEARCH_RECORDS',
          toolUsed: 'open_order_detail',
          reply: `No order matching "${token}" was found. Opened Orders list.`,
          actions: [{ type: 'NAVIGATE', tab: 'orders', filters: { search: token } }],
        });
      }
      return buildResponse({
        intent: 'OPEN_RECORD',
        entities: { orderId: found.id, orderNumber: found.orderNumber },
        toolUsed: 'open_order_detail',
        reply: `Opened order ${found.orderNumber} (${found.status}, ₹${Number(found.totalAmount).toFixed(2)}).`,
        actions: [
          { type: 'NAVIGATE', tab: 'orders' },
          { type: 'OPEN_ORDER_DETAIL', orderId: found.id },
        ],
        data: found,
      });
    }

    // 2. WRITE TOOL 1: Adjust / Add inventory stock (with Hindi/Marathi unit & synonym support like "Paanch kilo atta add karo")
    const stockMatch =
      lower.match(/(?:add|increase|restock)\s+(\d+(?:\.\d+)?|ek|do|teen|char|paanch|five|one|two|three|four)\s*(kilo|kilograms?|kg|g|ml|l|pcs)?\s*(?:of\s+)?([a-z\s]+?)(?:\s+to\s+(?:stock|inventory)|\s+stock|\s+inventory|$)/i) ||
      lower.match(/(\d+(?:\.\d+)?|ek|do|teen|char|paanch|five|one|two|three|four)\s*(kilo|kilograms?|kg|g|ml|l|pcs)?\s+([a-z]+)\s+(?:add|daal|dal|jodo)/i);

    if (stockMatch) {
      if (!hasPermission(merchant.role, 'inventory:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Your role cannot modify inventory.' });
      }
      const rawQtyToken = stockMatch[1].toLowerCase();
      const rawQty = NUMBER_WORDS[rawQtyToken] ?? parseFloat(rawQtyToken);
      const unitRaw = (stockMatch[2] || 'g').toLowerCase();
      const unit = unitRaw.startsWith('kilo') || unitRaw === 'kg' ? 'kg' : unitRaw;
      const targetName = stockMatch[3].trim();

      const ingredients = await this.prisma.ingredient.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}) },
      });

      const synonyms = INGREDIENT_SYNONYMS[targetName] ?? [];
      const ing = ingredients.find((i) => {
        const n = i.name.toLowerCase();
        return n.includes(targetName) || targetName.includes(n) || synonyms.some((syn) => n.includes(syn));
      });

      if (!ing) {
        return buildResponse({
          intent: 'UPDATE_RECORD',
          toolUsed: 'searchIngredients',
          reply: `I could not find "${targetName}" in your inventory. Would you like to select an existing ingredient or add it first?`,
          actions: [{ type: 'NAVIGATE', tab: 'inventory' }],
        });
      }

      const deltaInIngUnit = unit === 'kg' && ing.unit === 'g' ? rawQty * 1000 : unit === 'l' && ing.unit === 'ml' ? rawQty * 1000 : rawQty;
      const currentQty = Number(ing.onHandQty);
      const proposedQty = currentQty + deltaInIngUnit;

      const toolRun = await this.prisma.agentToolRun.create({
        data: {
          agentSessionId: session.id,
          tenantId: merchant.tenantId,
          toolName: 'adjustInventoryStock',
          requiresConfirm: true,
          status: 'PENDING_CONFIRMATION',
          inputJson: {
            ingredientId: ing.id,
            ingredientName: ing.name,
            unit: ing.unit,
            delta: deltaInIngUnit,
            currentQty,
            proposedQty,
            reason: `Vyapaar AI stock restock requested by ${merchant.fullName}`,
          },
        },
      });

      return buildResponse({
        intent: 'REQUEST_CONFIRMATION',
        entities: { ingredientId: ing.id, ingredientName: ing.name, delta: deltaInIngUnit },
        toolUsed: 'adjustInventoryStock',
        reply: `Confirmation required: Add +${deltaInIngUnit} ${ing.unit} to "${ing.name}". Current: ${currentQty} ${ing.unit} → Proposed: ${proposedQty} ${ing.unit}. Please confirm to apply.`,
        actions: [{ type: 'NAVIGATE', tab: 'inventory' }],
        pendingAction: {
          actionId: toolRun.id,
          toolName: 'adjustInventoryStock',
          summary: `Add +${deltaInIngUnit} ${ing.unit} to ${ing.name}`,
          currentValue: `${currentQty} ${ing.unit}`,
          proposedValue: `${proposedQty} ${ing.unit}`,
        },
      });
    }

    // 3. WRITE TOOL 2: Toggle menu availability
    const availMatch = lower.match(/(?:mark|set|update|make)\s+(?:the\s+availability\s+of\s+)?([a-z\s]+?)\s+(?:to\s+|as\s+)?(unavailable|sold\s*out|available)/i);
    if (availMatch) {
      if (!hasPermission(merchant.role, 'menu:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Your role cannot update menu availability.' });
      }
      const dishQuery = availMatch[1].trim();
      const targetAvailable = !/(unavailable|sold\s*out)/i.test(availMatch[2]);
      const items = await this.prisma.menuItem.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), isArchived: false },
      });
      const item = items.find((m) => m.name.toLowerCase().includes(dishQuery) || dishQuery.includes(m.name.toLowerCase()));
      if (!item) {
        return buildResponse({
          intent: 'SEARCH_RECORDS',
          toolUsed: 'searchMenu',
          reply: `I could not find a menu item matching "${dishQuery}".`,
          actions: [{ type: 'NAVIGATE', tab: 'menu' }],
        });
      }
      const toolRun = await this.prisma.agentToolRun.create({
        data: {
          agentSessionId: session.id,
          tenantId: merchant.tenantId,
          toolName: 'toggleMenuAvailability',
          requiresConfirm: true,
          status: 'PENDING_CONFIRMATION',
          inputJson: { menuItemId: item.id, name: item.name, isAvailable: targetAvailable },
        },
      });
      return buildResponse({
        intent: 'REQUEST_CONFIRMATION',
        toolUsed: 'toggleMenuAvailability',
        reply: `Confirmation required: Mark "${item.name}" as ${targetAvailable ? 'Available' : 'Unavailable (Sold Out)'}.`,
        actions: [{ type: 'NAVIGATE', tab: 'menu' }],
        pendingAction: {
          actionId: toolRun.id,
          toolName: 'toggleMenuAvailability',
          summary: `Update ${item.name} availability`,
          currentValue: item.isAvailable ? 'Available' : 'Sold Out',
          proposedValue: targetAvailable ? 'Available' : 'Sold Out',
        },
      });
    }

    // 4. WRITE TOOL 3: Purchase Order for low stock
    if (/purchase\s*order/i.test(lower) && /(create|make|generate|low)/i.test(lower)) {
      if (!hasPermission(merchant.role, 'inventory:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Your role cannot create purchase orders.' });
      }
      const low = await this.inventoryService.getLowStock(merchant.tenantId, outletId);
      if (low.length === 0) {
        return buildResponse({ intent: 'ANSWER_QUERY', toolUsed: 'getLowStockItems', reply: 'No ingredients are currently below reorder level.' });
      }
      const supplier = await this.prisma.supplier.findFirst({ where: { tenantId: merchant.tenantId } });
      if (!supplier) {
        return buildResponse({ intent: 'ANSWER_QUERY', toolUsed: 'listSuppliers', reply: 'Please add a supplier before creating a purchase order.' });
      }
      const toolRun = await this.prisma.agentToolRun.create({
        data: {
          agentSessionId: session.id,
          tenantId: merchant.tenantId,
          toolName: 'createLowStockPurchaseOrder',
          requiresConfirm: true,
          status: 'PENDING_CONFIRMATION',
          inputJson: {
            outletId: outletId || low[0].outletId,
            supplierId: supplier.id,
            supplierName: supplier.name,
            items: low.map((l) => ({ ingredientId: l.id, name: l.name, quantity: Math.max(1000, l.reorderLevel * 2), unit: l.unit, unitCost: l.unitCost })),
          },
        },
      });
      return buildResponse({
        intent: 'REQUEST_CONFIRMATION',
        toolUsed: 'createLowStockPurchaseOrder',
        reply: `Confirmation required: Create Purchase Order with ${supplier.name} for ${low.length} low-stock ingredient(s): ${low.map((l) => l.name).join(', ')}.`,
        actions: [{ type: 'NAVIGATE', tab: 'suppliers' }],
        pendingAction: {
          actionId: toolRun.id,
          toolName: 'createLowStockPurchaseOrder',
          summary: `Create PO for ${low.length} low-stock items`,
          currentValue: '0 POs',
          proposedValue: low.map((l) => l.name).join(', '),
        },
      });
    }

    // 5. NAVIGATE_TO_MODULE ("Open orders", "Show today's received orders", "Open inventory", "Open feedback", etc.)
    const navMap: Array<{ pattern: RegExp; tab: string; label: string }> = [
      { pattern: /\b(orders?|received\s*orders?)\b/i, tab: 'orders', label: 'Orders' },
      { pattern: /\b(kds|kitchen)\b/i, tab: 'kds', label: 'Kitchen Display' },
      { pattern: /\b(tables?|qr)\b/i, tab: 'tables', label: 'Tables & QR' },
      { pattern: /\b(menu|dishes)\b/i, tab: 'menu', label: 'Menu' },
      { pattern: /\b(inventory|stock)\b/i, tab: 'inventory', label: 'Inventory' },
      { pattern: /\b(suppliers?|purchase\s*orders?)\b/i, tab: 'suppliers', label: 'Suppliers & PO' },
      { pattern: /\b(pos|billing|bill)\b/i, tab: 'pos', label: 'POS & Billing' },
      { pattern: /\b(payments?|transactions?)\b/i, tab: 'payments', label: 'Payments' },
      { pattern: /\b(customers?)\b/i, tab: 'customers', label: 'Customers' },
      { pattern: /\b(feedback|reviews?|ratings?)\b/i, tab: 'feedback', label: 'Feedback' },
      { pattern: /\b(expenses?)\b/i, tab: 'expenses', label: 'Expenses' },
      { pattern: /\b(reports?|analytics)\b/i, tab: 'reports', label: 'Reports & Analytics' },
      { pattern: /\b(staff|team|permissions?)\b/i, tab: 'staff', label: 'Staff' },
      { pattern: /\b(integrations?)\b/i, tab: 'integrations', label: 'Integrations' },
      { pattern: /\b(settings?)\b/i, tab: 'settings', label: 'Settings' },
      { pattern: /\b(dashboard|overview|home)\b/i, tab: 'overview', label: 'Dashboard Overview' },
    ];

    const isNavigationCommand =
      /^(open|go\s*to|show|navigate|switch\s*to|kholo)\b/i.test(lower) &&
      !/compare|yesterday|how\s*many|kitne|what\s*is|table\s*0?\d+/i.test(lower);
    if (isNavigationCommand) {
      for (const entry of navMap) {
        if (entry.pattern.test(lower)) {
          assertRoutePermission(entry.tab);
          const filters: Record<string, unknown> = {};
          if (/\btoday/i.test(lower)) filters.date = 'today';

          let extraSummary = '';
          if (entry.tab === 'orders') {
            const todayOrders = await this.prisma.order.findMany({
              where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay } },
            });
            const pendingCount = todayOrders.filter((o) => ['PENDING', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)).length;
            extraSummary = ` You have ${todayOrders.length} order(s) today, including ${pendingCount} active/pending.`;
          } else if (entry.tab === 'inventory') {
            const low = await this.inventoryService.getLowStock(merchant.tenantId, outletId);
            extraSummary = ` ${low.length} ingredient(s) are currently low in stock.`;
          } else if (entry.tab === 'feedback') {
            const fbCount = await this.prisma.feedback.count({ where: { tenantId: merchant.tenantId } });
            extraSummary = ` Showing ${fbCount} customer feedback record(s).`;
          }

          return buildResponse({
            intent: 'NAVIGATE_TO_MODULE',
            entities: { module: entry.tab, filters },
            toolUsed: `navigate_to_${entry.tab}`,
            reply: `I've opened ${entry.label}.${extraSummary}`,
            actions: [{ type: 'NAVIGATE', tab: entry.tab, filters }],
          });
        }
      }
    }

    // 6. MULTI-INTENT LONG-SPEECH HANDLER (30-60s compound queries)
    const wantsSales = /(sales|revenue|kamai|collection|cash|yesterday|report|compare|बिक्री|कमाई|कल)/i.test(lower);
    const wantsPending = /(pending|new\s*order|active\s*order|kitne\s*order|पेंडिंग|ऑर्डर)/i.test(lower);
    const wantsLowStock = /(low\s*stock|running\s*low|need\s*purchase|stock|paneer|tomato|स्टॉक|कम\s*स्टॉक)/i.test(lower);
    const intentCount = [wantsSales, wantsPending, wantsLowStock].filter(Boolean).length;

    if (intentCount >= 2) {
      const yesterdayStart = new Date(startOfDay.getTime() - 24 * 60 * 60 * 1000);
      const [todayOrders, yesterdayPayments, todayPayments, lowStock, ingredients] = await Promise.all([
        this.prisma.order.findMany({ where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay } } }),
        this.prisma.payment.findMany({ where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: yesterdayStart, lt: startOfDay }, status: 'PAID' } }),
        this.prisma.payment.findMany({ where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay }, status: 'PAID' } }),
        this.inventoryService.getLowStock(merchant.tenantId, outletId),
        this.inventoryService.listIngredients(merchant.tenantId, outletId),
      ]);

      const parts: string[] = [];
      const toolsUsed: string[] = [];
      if (wantsSales) {
        toolsUsed.push('getSalesComparison');
        const paidToday = todayPayments.reduce((s, p) => s + Number(p.amount), 0);
        const paidYesterday = yesterdayPayments.reduce((s, p) => s + Number(p.amount), 0);
        const grossToday = todayOrders.filter((o) => o.status !== 'CANCELLED').reduce((s, o) => s + Number(o.totalAmount), 0);
        parts.push(`Sales & Revenue: Today's gross orders ₹${grossToday.toFixed(2)}, confirmed paid ₹${paidToday.toFixed(2)} (Yesterday paid: ₹${paidYesterday.toFixed(2)}).`);
      }
      if (wantsPending) {
        toolsUsed.push('getPendingOrders');
        const pending = todayOrders.filter((o) => ['PENDING', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
        parts.push(`Pending Orders: ${pending.length} active order(s) out of ${todayOrders.length} today.`);
      }
      if (wantsLowStock) {
        toolsUsed.push('getInventoryAndLowStock');
        const paneer = ingredients.find((i) => i.name.toLowerCase().includes('paneer'));
        const tomato = ingredients.find((i) => i.name.toLowerCase().includes('tomato'));
        const specific = [paneer, tomato].filter(Boolean).map((i) => `${i!.name}: ${i!.availableQty} ${i!.unit}`).join(', ');
        parts.push(`Inventory: ${specific ? `${specific}. ` : ''}${lowStock.length} item(s) need purchase (${lowStock.map((l) => l.name).join(', ') || 'None'}).`);
      }

      return buildResponse({
        intent: 'ANSWER_QUERY',
        toolUsed: toolsUsed.join('+'),
        toolsUsed,
        reply: parts.join('\n'),
      });
    }

    // 7. FEEDBACK QUERIES ("Aaj kitne feedback aaye?", "Show customer feedback")
    if (/(feedback|rating|star|review|complaint)/i.test(lower)) {
      const feedbacks = await this.prisma.feedback.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}) },
        include: { order: { select: { orderNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      const todayCount = feedbacks.filter((f) => f.createdAt >= startOfDay).length;
      const avg = feedbacks.length > 0 ? (feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(2) : '0.00';
      const reply =
        feedbacks.length === 0
          ? 'No customer feedback has been submitted yet.'
          : `Customer Feedback: ${todayCount} review(s) today (${feedbacks.length} total), average rating ${avg}/5.`;
      return buildResponse({
        intent: 'ANSWER_QUERY',
        toolUsed: 'getCustomerFeedback',
        reply,
        actions: [{ type: 'NAVIGATE', tab: 'feedback' }],
        data: { count: feedbacks.length, todayCount, avg },
      });
    }

    // 8. LOW STOCK
    if (/(low\s*stock|running\s*low|out\s*of\s*stock|khatam|kam\s*hai)/i.test(lower)) {
      const low = await this.inventoryService.getLowStock(merchant.tenantId, outletId);
      const reply =
        low.length === 0
          ? 'All tracked ingredients are currently above their reorder levels.'
          : `You have ${low.length} low-stock ingredient(s): ${low.map((i) => `${i.name} (${i.availableQty} ${i.unit})`).join('; ')}.`;
      return buildResponse({ intent: 'ANSWER_QUERY', toolUsed: 'getLowStockItems', reply, actions: [{ type: 'NAVIGATE', tab: 'inventory' }], data: low });
    }

    // 9. TABLE ORDERS
    const tableMatch = lower.match(/table\s*0?(\d+)/i);
    if (tableMatch) {
      const tableNum = tableMatch[1].padStart(2, '0');
      const orders = await this.prisma.order.findMany({
        where: { tenantId: merchant.tenantId, table: { code: `T${tableNum}` } },
        include: { items: true, table: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      const reply =
        orders.length === 0
          ? `No orders found for Table ${tableNum}.`
          : `Found ${orders.length} order(s) for Table ${tableNum}: ${orders.map((o) => `${o.orderNumber} (${o.status}, ₹${Number(o.totalAmount).toFixed(2)})`).join('; ')}.`;
      return buildResponse({ intent: 'ANSWER_QUERY', toolUsed: 'getOrdersByTable', reply, data: orders });
    }

    // 10. PENDING ORDERS
    if (/(pending|new\s*order|active\s*order|kitne\s*order)/i.test(lower)) {
      const orders = await this.prisma.order.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay } },
        include: { table: { select: { label: true } } },
        orderBy: { createdAt: 'desc' },
      });
      const pending = orders.filter((o) => ['PENDING', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
      return buildResponse({
        intent: 'ANSWER_QUERY',
        toolUsed: 'getOrdersSummary',
        reply: `Today's database summary: ${orders.length} total order(s), ${pending.length} active/pending.`,
        data: { totalToday: orders.length, pendingCount: pending.length },
      });
    }

    // 11. DEFAULT SALES SUMMARY
    const [todayOrders, todayPayments] = await Promise.all([
      this.prisma.order.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay }, status: { not: 'CANCELLED' } },
      }),
      this.prisma.payment.findMany({
        where: { tenantId: merchant.tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: startOfDay }, status: 'PAID' },
      }),
    ]);

    const grossToday = todayOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
    const paidToday = todayPayments.reduce((s, p) => s + Number(p.amount), 0);
    const cashToday = todayPayments.filter((p) => p.method === 'CASH').reduce((s, p) => s + Number(p.amount), 0);

    return buildResponse({
      intent: 'ANSWER_QUERY',
      toolUsed: 'getSalesSummary',
      reply: `Today's live summary: ${todayOrders.length} order(s) (gross ₹${grossToday.toFixed(2)}). Confirmed paid collections: ₹${paidToday.toFixed(2)} (Cash: ₹${cashToday.toFixed(2)}).`,
      data: { todayOrderCount: todayOrders.length, grossToday, paidToday, cashToday },
    });
  }

  async confirmVyapaarAction(merchant: MerchantContext, actionId: string) {
    const toolRun = await this.prisma.agentToolRun.findFirst({
      where: { id: actionId, tenantId: merchant.tenantId, status: 'PENDING_CONFIRMATION' },
    });
    if (!toolRun) {
      throw new NotFoundException({ code: 'ACTION_NOT_FOUND', message: 'Pending confirmation action not found or already executed.' });
    }

    if (toolRun.toolName === 'adjustInventoryStock') {
      if (!hasPermission(merchant.role, 'inventory:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Insufficient permission to adjust inventory.' });
      }
      const input = toolRun.inputJson as { ingredientId: string; delta: number; reason: string; ingredientName: string; unit: string };
      const result = await this.inventoryService.adjustStock(
        merchant.tenantId,
        input.ingredientId,
        { delta: input.delta, movementType: 'PURCHASE', reason: input.reason },
        merchant.userId,
      );

      await this.prisma.agentToolRun.update({
        where: { id: toolRun.id },
        data: { status: 'COMPLETED', confirmedAt: new Date(), confirmedByUserId: merchant.userId, outputJson: { newOnHandQty: Number(result.ingredient.onHandQty) } },
      });

      return {
        actionId: toolRun.id,
        status: 'COMPLETED',
        message: `Updated "${input.ingredientName}" by +${input.delta} ${input.unit}. New on-hand stock: ${Number(result.ingredient.onHandQty)} ${input.unit}.`,
        newOnHandQty: Number(result.ingredient.onHandQty),
      };
    }

    if (toolRun.toolName === 'toggleMenuAvailability') {
      if (!hasPermission(merchant.role, 'menu:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Insufficient permission.' });
      }
      const input = toolRun.inputJson as { menuItemId: string; name: string; isAvailable: boolean };
      await this.prisma.menuItem.update({ where: { id: input.menuItemId }, data: { isAvailable: input.isAvailable } });
      await this.prisma.agentToolRun.update({
        where: { id: toolRun.id },
        data: { status: 'COMPLETED', confirmedAt: new Date(), confirmedByUserId: merchant.userId },
      });
      return { actionId: toolRun.id, status: 'COMPLETED', message: `"${input.name}" is now marked ${input.isAvailable ? 'Available' : 'Sold Out'}.` };
    }

    if (toolRun.toolName === 'createLowStockPurchaseOrder') {
      if (!hasPermission(merchant.role, 'inventory:write')) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Insufficient permission.' });
      }
      const input = toolRun.inputJson as {
        outletId: string;
        supplierId: string;
        supplierName: string;
        items: Array<{ ingredientId: string; name: string; quantity: number; unitCost: number }>;
      };
      const totalAmount = input.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitCost || 0), 0);
      const po = await this.prisma.purchaseOrder.create({
        data: {
          tenantId: merchant.tenantId,
          outletId: input.outletId,
          supplierId: input.supplierId,
          poNumber: `PO-${Date.now().toString().slice(-6)}`,
          totalAmount,
          notes: 'Created via Vyapaar AI voice confirmation',
          items: { create: input.items.map((i) => ({ ingredientId: i.ingredientId, quantity: i.quantity, unitCost: i.unitCost })) },
        },
      });
      await this.prisma.agentToolRun.update({
        where: { id: toolRun.id },
        data: { status: 'COMPLETED', confirmedAt: new Date(), confirmedByUserId: merchant.userId, outputJson: { poNumber: po.poNumber } },
      });
      return { actionId: toolRun.id, status: 'COMPLETED', message: `Purchase Order ${po.poNumber} created with ${input.supplierName}.` };
    }

    throw new BadRequestException({ code: 'UNSUPPORTED_ACTION', message: `Unsupported tool action: ${toolRun.toolName}` });
  }
}

