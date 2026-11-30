'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { motion, MotionConfig, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Send,
  ShoppingBag,
  Plus,
  Minus,
  CheckCircle2,
  Clock,
  ChefHat,
  Sparkles,
  Volume2,
  VolumeX,
  AlertTriangle,
  RefreshCw,
  Moon,
  Sun,
  Search,
  ArrowLeft,
  X,
  UtensilsCrossed,
  ShieldCheck,
} from 'lucide-react';
import { CUSTOMER_UI_STRINGS, LANGUAGE_REGISTRY } from '@vyapaarmitra/i18n';
import { MitraVoiceOrb, VoiceOrbState } from '@/components/MitraVoiceOrb';
import { useContinuousVoiceSession, VoiceSessionState } from '@/hooks/useContinuousVoiceSession';

function getDynamicApiUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol}//${host}:4000/api/v1`;
    }
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
}

const API_URL = getDynamicApiUrl();

type LangCode = 'en-IN' | 'hi-IN' | 'mr-IN' | 'ta-IN';
type ScreenView = 'welcome' | 'voice' | 'chat' | 'menu' | 'orders';
type MicPermState = 'not_requested' | 'requesting' | 'granted' | 'denied' | 'unavailable';

interface MenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  isVeg: boolean;
  spiceLevel: string;
  isAvailable: boolean;
  allergens: string[];
}

interface MenuCategory {
  id: string;
  name: string;
  items: MenuItem[];
}

interface SessionData {
  sessionToken: string;
  guestSessionId: string;
  restaurant: { name: string; description?: string; cuisineType?: string; isDemo: boolean; fssaiLicense?: string | null };
  outlet: { id: string; name: string; city: string; taxRatePct: number };
  table: { id: string; code: string; label: string };
}

interface ChatMessage {
  role: 'USER' | 'ASSISTANT';
  content: string;
  timestamp: string;
  detectedLanguage?: LangCode;
  languageConfidence?: 'HIGH' | 'MEDIUM' | 'LOW';
  suggestedItems?: MenuItem[];
}

interface TrackedOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  items: Array<{ id: string; itemName: string; quantity: number; lineTotal: number }>;
}

const ORDER_STEPS = ['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED'];

const LANG_NAMES: Record<LangCode, string> = {
  'en-IN': 'English',
  'hi-IN': 'हिन्दी',
  'mr-IN': 'मराठी',
  'ta-IN': 'தமிழ்',
};

export default function TableQrOrderPage() {
  const params = useParams<{ token: string }>();
  const qrToken = params?.token;

  const [isDark, setIsDark] = useState(false);
  const [view, setView] = useState<ScreenView>('welcome');
  const [session, setSession] = useState<SessionData | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [language, setLanguage] = useState<LangCode>('en-IN');
  const [autoDetect, setAutoDetect] = useState(true);
  const [detectedBadge, setDetectedBadge] = useState<{ lang: LangCode; conf: string } | null>(null);

  // Continuous Voice Session + Feedback state
  const [showPermPrompt, setShowPermPrompt] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, { rating: number; foodRating: number; serviceRating: number; comment: string; submitted?: boolean }>>({});

  // Menu & Cart
  const [vegOnly, setVegOnly] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [cart, setCart] = useState<Record<string, { item: MenuItem; qty: number }>>({});
  const [customerName, setCustomerName] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const idempotencyRef = useRef<string>('');

  // Chat
  const [chatSessionId, setChatSessionId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Orders, Notifications & Covers
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      orderId: string;
      orderItemId: string;
      title: string;
      message: string;
      translatedMessage?: string | null;
      suggestedItemsJson?: Array<{ id: string; name: string; price: number; isVeg?: boolean }>;
    }>
  >([]);
  const [resolvingNotifId, setResolvingNotifId] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState<number | null>(null);
  const [guestCountSaved, setGuestCountSaved] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'polling'>('polling');

  const t = CUSTOMER_UI_STRINGS[language] ?? CUSTOMER_UI_STRINGS['en-IN'];

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, aiThinking]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('vm_cust_theme', next ? 'dark' : 'light');
  };

  const fetchGuestData = useCallback(async (sessionToken: string) => {
    const headers = { 'X-Guest-Session': sessionToken };
    const [menuRes, ordersRes, notifRes] = await Promise.all([
      fetch(`${API_URL}/guest/menu`, { headers }),
      fetch(`${API_URL}/guest/orders`, { headers }),
      fetch(`${API_URL}/guest/notifications`, { headers }),
    ]);
    const menuJson = await menuRes.json();
    const ordersJson = await ordersRes.json();
    const notifJson = await notifRes.json();
    if (menuJson.success) setCategories(menuJson.data.categories);
    if (ordersJson.success) setOrders(ordersJson.data);
    if (notifJson.success) setNotifications(notifJson.data || []);
  }, []);

  const handleGuestCountSelect = async (count: number) => {
    setGuestCount(count);
    if (!session) return;
    try {
      await fetch(`${API_URL}/guest/table-session/guest-count`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Guest-Session': session.sessionToken },
        body: JSON.stringify({ guestCount: count }),
      });
      setGuestCountSaved(true);
    } catch {
      // ignore
    }
  };

  const resolveUnavailableNotification = async (
    notif: { id: string; orderId: string; orderItemId: string },
    action: 'REPLACE' | 'REMOVE' | 'CANCEL_ORDER',
    replacementMenuItemId?: string,
  ) => {
    if (!session) return;
    setResolvingNotifId(notif.id);
    try {
      const res = await fetch(`${API_URL}/guest/orders/${notif.orderId}/resolve-item`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Guest-Session': session.sessionToken },
        body: JSON.stringify({
          notificationId: notif.id,
          orderItemId: notif.orderItemId,
          action,
          replacementMenuItemId,
        }),
      });
      const json = await res.json();
      if (json.success) {
        await fetchGuestData(session.sessionToken);
      }
    } finally {
      setResolvingNotifId(null);
    }
  };

  // Resolve QR without requesting microphone on load
  useEffect(() => {
    if (!qrToken) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`${API_URL}/qr/resolve/${encodeURIComponent(qrToken)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Unable to resolve table QR code.');
        if (!active) return;
        setSession(json.data);
        await fetchGuestData(json.data.sessionToken);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load table session.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [qrToken, fetchGuestData]);

  // Real-time SSE + polling fallback
  useEffect(() => {
    if (!session) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${API_URL}/realtime/guest/stream?session=${encodeURIComponent(session.sessionToken)}`);
      es.onopen = () => setRealtimeStatus('connected');
      es.onmessage = () => fetchGuestData(session.sessionToken);
      es.onerror = () => setRealtimeStatus('polling');
    } catch {
      setRealtimeStatus('polling');
    }
    const poll = setInterval(() => fetchGuestData(session.sessionToken), 8000);
    return () => {
      es?.close();
      clearInterval(poll);
    };
  }, [session, fetchGuestData]);

  const allItems = categories.flatMap((c) => c.items);

  const addToCart = (item: MenuItem, delta = 1) => {
    if (!item.isAvailable) return;
    idempotencyRef.current = `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setCart((prev) => {
      const existing = prev[item.id];
      const nextQty = (existing?.qty ?? 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return { ...prev, [item.id]: { item, qty: nextQty } };
    });
  };

  const cartList = Object.values(cart);
  const subtotal = cartList.reduce((s, c) => s + c.item.price * c.qty, 0);
  const taxRatePct = session?.outlet.taxRatePct ?? 5;
  const taxAmount = Number(((subtotal * taxRatePct) / 100).toFixed(2));
  const grandTotal = Number((subtotal + taxAmount).toFixed(2));

  const sendMitraRef = useRef<(txt?: string, fromVoice?: boolean) => Promise<void>>(async () => {});
  const agentInFlightRef = useRef(false);
  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = session?.sessionToken ?? null;

  const voice = useContinuousVoiceSession({
    language,
    ttsEnabled,
    authKind: 'guest',
    getAuthToken: () => sessionTokenRef.current,
    onConsentGranted: () => {
      if (session) {
        fetch(`${API_URL}/guest/privacy/consent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Guest-Session': session.sessionToken },
          body: JSON.stringify({ purpose: 'VOICE_INTERACTION', granted: true }),
        }).catch(() => {});
      }
    },
    onFinalUtterance: async (transcript) => {
      await sendMitraRef.current(transcript, true);
    },
  });

  const mapStateToOrb = (s: VoiceSessionState): VoiceOrbState => {
    if (s === 'LISTENING' || s === 'SPEECH_DETECTED' || s === 'TRANSCRIBING' || s === 'WAITING_FOR_TURN_END' || s === 'RESUMING_LISTENING') return 'listening';
    if (s === 'UNDERSTANDING' || s === 'EXECUTING_TOOL' || s === 'GENERATING_RESPONSE' || s === 'CONNECTING') return 'processing';
    if (s === 'SPEAKING') return 'speaking';
    if (s === 'REQUESTING_PERMISSION') return 'requesting';
    if (s === 'PAUSED') return 'muted';
    if (s === 'ERROR') return 'error';
    return 'idle';
  };
  const orbState = mapStateToOrb(voice.state);

  const sendMitraMessage = async (textOverride?: string, fromVoice = false) => {
    const text = (textOverride ?? inputText).trim();
    if (!text || !session || agentInFlightRef.current) return;
    agentInFlightRef.current = true;
    if (!fromVoice) setInputText('');

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { role: 'USER', content: text, timestamp: nowTime }]);
    setAiThinking(true);
    const clientMessageId = `mitra-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const res = await fetch(`${API_URL}/guest/mitra/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Guest-Session': session.sessionToken },
        body: JSON.stringify({
          message: text,
          language,
          autoDetectLanguage: autoDetect,
          sessionId: chatSessionId,
          clientMessageId,
          cart: cartList.map((c) => ({ menuItemId: c.item.id, quantity: c.qty })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Mitra AI could not process your request.');

      const data = json.data;
      setChatSessionId(data.sessionId);

      const resolvedLang = (data.detectedLanguage || language) as LangCode;
      if (autoDetect && data.detectedLanguage) {
        setLanguage(resolvedLang);
        setDetectedBadge({ lang: resolvedLang, conf: data.languageConfidence || 'HIGH' });
      }

      if (Array.isArray(data.actions) && data.actions.length > 0) {
        idempotencyRef.current = `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        setCart((prev) => {
          const next = { ...prev };
          for (const act of data.actions) {
            if (act.type === 'CLEAR_CART') {
              return {};
            }
            const found = allItems.find((i) => i.id === act.menuItemId);
            if (!found) continue;
            if (act.type === 'ADD_TO_CART' && found.isAvailable) {
              next[found.id] = { item: found, qty: (next[found.id]?.qty ?? 0) + Number(act.quantity || 1) };
            } else if (act.type === 'SET_CART_QTY' && found.isAvailable) {
              const q = Number(act.quantity || 1);
              if (q <= 0) delete next[found.id];
              else next[found.id] = { item: found, qty: q };
            } else if (act.type === 'REMOVE_FROM_CART') {
              const cur = next[found.id]?.qty ?? 0;
              const rem = Number(act.quantity || 1);
              if (cur - rem <= 0) delete next[found.id];
              else next[found.id] = { item: found, qty: cur - rem };
            }
          }
          return next;
        });
      } else if (Array.isArray(data.cartUpdates) && data.cartUpdates.length > 0) {
        for (const u of data.cartUpdates) {
          const found = allItems.find((i) => i.id === u.menuItemId);
          if (found && found.isAvailable) addToCart(found, u.quantity);
        }
      }

      let finalReply = data.reply as string;

      // Hands-free voice confirmation -> place order atomically
      if (data.shouldPlaceOrder && cartList.length > 0) {
        const key = idempotencyRef.current || `guest-voice-${Date.now()}`;
        const orderRes = await fetch(`${API_URL}/guest/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Session': session.sessionToken,
            'Idempotency-Key': key,
          },
          body: JSON.stringify({
            items: cartList.map((c) => ({ menuItemId: c.item.id, quantity: c.qty })),
            customerName: customerName.trim() || undefined,
            specialInstructions: specialInstructions.trim() || undefined,
            language: resolvedLang,
            source: 'MITRA_QR',
          }),
        });
        const orderJson = await orderRes.json();
        if (orderRes.ok && orderJson.success) {
          setCart({});
          idempotencyRef.current = '';
          await fetchGuestData(session.sessionToken);
          finalReply =
            resolvedLang === 'hi-IN'
              ? `आपका ऑर्डर ${orderJson.data.orderNumber} किचन में भेज दिया गया है! कुल राशि ₹${Number(orderJson.data.totalAmount).toFixed(2)} है।`
              : resolvedLang === 'mr-IN'
                ? `तुमची ऑर्डर ${orderJson.data.orderNumber} किचनकडे पाठवली आहे! एकूण ₹${Number(orderJson.data.totalAmount).toFixed(2)}.`
                : `Order ${orderJson.data.orderNumber} has been sent to the kitchen! Total is ₹${Number(orderJson.data.totalAmount).toFixed(2)}.`;
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'ASSISTANT',
          content: finalReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          detectedLanguage: resolvedLang,
          languageConfidence: data.languageConfidence,
          suggestedItems: data.suggestedItems,
        },
      ]);

      if (!fromVoice && view === 'welcome') setView('chat');
      if (fromVoice || ttsEnabled) {
        voice.speakAndContinue(finalReply, resolvedLang);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Mitra AI.';
      setMessages((prev) => [
        ...prev,
        {
          role: 'ASSISTANT',
          content: msg,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      if (fromVoice || ttsEnabled) voice.speakAndContinue(msg, language);
    } finally {
      agentInFlightRef.current = false;
      setAiThinking(false);
    }
  };

  sendMitraRef.current = sendMitraMessage;

  const startVoiceCapture = async () => {
    setShowPermPrompt(false);
    setView('voice');
    await voice.startSession();
    voice.speakAndContinue(
      language === 'hi-IN'
        ? 'नमस्ते! मैं मित्रा एआई हूँ। आप क्या खाना ऑर्डर करना चाहेंगे?'
        : language === 'mr-IN'
          ? 'नमस्कार! मी मित्रा एआय आहे. आपण काय ऑर्डर करू इच्छिता?'
          : 'Hello! I am Mitra AI. What would you like to order today?',
      language,
    );
  };

  const handleTalkToMitraClick = () => {
    if (voice.micPermission === 'granted') {
      startVoiceCapture();
    } else {
      setShowPermPrompt(true);
    }
  };

  const stopVoiceSession = () => {
    voice.endSession();
    setView(messages.length > 0 ? 'chat' : 'welcome');
  };

  const placeOrder = async () => {
    if (!session || cartList.length === 0 || placingOrder) return;
    setPlacingOrder(true);
    setOrderError(null);
    const key = idempotencyRef.current || `guest-${Date.now()}`;
    idempotencyRef.current = key;

    try {
      const res = await fetch(`${API_URL}/guest/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Session': session.sessionToken,
          'Idempotency-Key': key,
        },
        body: JSON.stringify({
          items: cartList.map((c) => ({ menuItemId: c.item.id, quantity: c.qty })),
          customerName: customerName.trim() || undefined,
          specialInstructions: specialInstructions.trim() || undefined,
          language,
          source: 'MITRA_QR',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Could not place order.');
      setCart({});
      setSpecialInstructions('');
      idempotencyRef.current = '';
      await fetchGuestData(session.sessionToken);
      setView('orders');
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Order failed. Please try again.');
    } finally {
      setPlacingOrder(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-[var(--vm-text-secondary)]">
          <RefreshCw className="h-6 w-6 animate-spin text-[var(--vm-accent)]" />
          <p className="text-sm font-medium">Connecting to your table...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center justify-center p-6">
        <div className="w-full rounded-3xl border border-rose-500/30 bg-[var(--vm-surface)] p-7 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold">QR Session Unavailable</h1>
          <p className="mt-1 text-sm text-[var(--vm-text-secondary)]">{error || 'Please scan the latest QR code on your table.'}</p>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex min-h-screen max-w-md flex-col relative pb-28">
        {/* TOP CONTEXT BAR */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--vm-border)] bg-[var(--vm-bg)]/90 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            {view !== 'welcome' && (
              <button
                type="button"
                onClick={() => setView('welcome')}
                aria-label="Back to welcome"
                className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] p-1.5"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold">{session.restaurant.name}</span>
                {session.restaurant.isDemo && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-amber-700 dark:text-amber-300">
                    DEMO
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-[var(--vm-text-muted)]">
                {session.outlet.name} • <span className="font-semibold text-[var(--vm-accent-text)]">{session.table.label}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Language Preference"
              value={autoDetect ? 'AUTO' : language}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'AUTO') setAutoDetect(true);
                else {
                  setAutoDetect(false);
                  setLanguage(v as LangCode);
                }
              }}
              className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] px-2 py-1.5 text-[11px] font-semibold"
            >
              <option value="AUTO">Auto ({LANG_NAMES[language]})</option>
              {LANGUAGE_REGISTRY.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light/Dark theme"
              className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-1.5 text-[var(--vm-text-secondary)]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Kitchen Item Unavailable Notification Banner */}
        {notifications.length > 0 && (
          <div className="mx-4 mt-3 space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="rounded-2xl border border-amber-500/40 bg-amber-50 p-4 text-xs shadow-sm dark:bg-amber-950/30"
              >
                <p className="font-bold text-amber-900 dark:text-amber-200">{n.title}</p>
                {n.translatedMessage && n.translatedMessage !== n.message ? (
                  <>
                    <p className="mt-1 text-amber-950 dark:text-amber-100">{n.translatedMessage}</p>
                    <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">Staff note: {n.message}</p>
                  </>
                ) : (
                  <p className="mt-1 text-amber-950 dark:text-amber-100">{n.message}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {(n.suggestedItemsJson || []).map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      disabled={resolvingNotifId === n.id}
                      onClick={() => resolveUnavailableNotification(n, 'REPLACE', alt.id)}
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Replace with {alt.name} (₹{alt.price})
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={resolvingNotifId === n.id}
                    onClick={() => resolveUnavailableNotification(n, 'REMOVE')}
                    className="rounded-xl border border-amber-600/40 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 dark:bg-slate-900 dark:text-amber-200"
                  >
                    Remove Item
                  </button>
                  <button
                    type="button"
                    disabled={resolvingNotifId === n.id}
                    onClick={() => resolveUnavailableNotification(n, 'CANCEL_ORDER')}
                    className="rounded-xl border border-rose-500/40 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    Cancel Order
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ============================================================
            EXPERIENCE 1: WELCOME SCREEN
           ============================================================ */}
        {view === 'welcome' && (
          <main className="flex flex-1 flex-col justify-between px-5 py-8">
            <div className="space-y-6">
              <div className="flex justify-center pt-2">
                <MitraVoiceOrb state="idle" />
              </div>

              <div className="space-y-2 text-center">
                <p className="text-sm font-semibold text-[var(--vm-accent-text)]">Hey there! 👋</p>
                <h2 className="text-3xl font-extrabold tracking-tight">
                  Welcome to{' '}
                  <span className="font-display italic font-normal text-[var(--vm-accent)]">{session.restaurant.name}.</span>
                </h2>
                <p className="text-lg font-bold">How can I help you today?</p>
                <p className="text-xs text-[var(--vm-text-secondary)]">
                  Explore the menu, or simply talk to Mitra in English, हिन्दी, or मराठी.
                </p>
              </div>

              {/* Optional Guest Count (Covers) */}
              {!guestCountSaved && (
                <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface-muted)] p-3 text-left">
                  <p className="text-[11px] font-semibold text-[var(--vm-text-secondary)]">
                    {language === 'hi-IN'
                      ? 'आज टेबल पर कितने मेहमान हैं? (वैकल्पिक)'
                      : language === 'ta-IN'
                        ? 'இன்று எத்தனை விருந்தினர்கள் உள்ளனர்? (விருப்பம்)'
                        : 'How many guests are dining today? (Optional)'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleGuestCountSelect(n)}
                        className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                          guestCount === n
                            ? 'bg-[var(--vm-accent)] text-white'
                            : 'border border-[var(--vm-border)] bg-[var(--vm-surface)] text-[var(--vm-text)]'
                        }`}
                      >
                        {n === 6 ? '6+' : n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleTalkToMitraClick}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[var(--vm-accent)] py-4 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--vm-accent-hover)]"
                >
                  <Mic className="h-5 w-5" />
                  Talk to Mitra (Voice)
                </button>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setView('menu')}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] py-3.5 text-xs font-semibold"
                  >
                    <UtensilsCrossed className="h-4 w-4 text-[var(--vm-accent)]" />
                    Browse Menu
                  </button>
                  <button
                    type="button"
                    onClick={() => setView(orders.length > 0 ? 'orders' : 'chat')}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] py-3.5 text-xs font-semibold"
                  >
                    <Sparkles className="h-4 w-4 text-[var(--vm-accent)]" />
                    {orders.length > 0 ? `Track Orders (${orders.length})` : 'Chat with Mitra'}
                  </button>
                </div>
              </div>
            </div>

            <p className="mt-6 text-center text-[11px] text-[var(--vm-text-muted)]">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[var(--vm-accent)]" />
              No app install or login required • Raw voice audio not stored
            </p>
          </main>
        )}

        {/* ============================================================
            EXPERIENCE 2: FULL-SCREEN VOICE ASSISTANT (CENTRAL ORB)
           ============================================================ */}
        {view === 'voice' && (
          <main className="flex flex-1 flex-col items-center justify-between px-5 py-6 text-center">
            <div className="flex w-full items-center justify-between text-xs">
              <span className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3 py-1 font-semibold text-[var(--vm-accent-text)]">
                {autoDetect ? `Auto: ${LANG_NAMES[language]}` : LANG_NAMES[language]}
              </span>
              <span className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3 py-1 font-mono-num text-[11px] text-[var(--vm-text-secondary)]">
                {voice.state}
              </span>
            </div>

            <div className="flex flex-col items-center space-y-6 my-auto">
              <button
                type="button"
                onClick={() => (voice.state === 'PAUSED' || voice.state === 'ERROR' ? voice.resumeSession() : startVoiceCapture())}
                aria-label="Activate or resume voice listening"
                className="focus:outline-none"
              >
                <MitraVoiceOrb state={orbState} amplitude={voice.amplitude} />
              </button>

              <div className="max-w-xs space-y-2">
                <p className="text-base font-bold">
                  {voice.state === 'LISTENING' || voice.state === 'RESUMING_LISTENING'
                    ? t.listening
                    : voice.state === 'TRANSCRIBING' || voice.state === 'WAITING_FOR_TURN_END'
                      ? 'Listening... (finish speaking)'
                      : voice.state === 'UNDERSTANDING' || voice.state === 'EXECUTING_TOOL'
                        ? 'Understanding your request...'
                        : voice.state === 'SPEAKING'
                          ? 'Mitra AI is speaking (speak to interrupt)...'
                          : voice.state === 'PAUSED'
                            ? 'Voice paused — tap orb or Resume'
                            : 'Continuous Voice Active'}
                </p>
                {voice.liveTranscript && (
                  <p className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] px-4 py-2.5 text-sm">
                    “{voice.liveTranscript}”
                  </p>
                )}
                {messages.length > 0 && voice.state !== 'LISTENING' && (
                  <p className="text-xs leading-relaxed text-[var(--vm-text-secondary)]">
                    {messages[messages.length - 1].content}
                  </p>
                )}
                {voice.errorMsg && (
                  <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">{voice.errorMsg}</p>
                )}

                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                  {[
                    language === 'hi-IN' ? '⭐ आज का स्पेशल?' : '⭐ Today\'s Specials',
                    language === 'hi-IN' ? '🍲 पनीर टिक्का और 2 नान' : '🍲 Paneer Tikka & 2 Naan',
                    language === 'hi-IN' ? '🕒 मेरा ऑर्डर कहाँ है?' : '🕒 Order Status',
                    language === 'hi-IN' ? '🧾 बिल लेकर आओ' : '🧾 Request Bill',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        voice.setState('UNDERSTANDING');
                        sendMitraRef.current(prompt);
                      }}
                      className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3 py-1.5 text-xs font-semibold shadow-xs hover:border-[var(--vm-accent)] hover:text-[var(--vm-accent)] active:scale-95 transition"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Real Audio Waveform Bars + Continuous Session Controls */}
            <div className="w-full space-y-4">
              <div className="flex h-8 items-center justify-center gap-1.5">
                {[0.4, 0.75, 1, 0.85, 0.6, 0.95, 0.5].map((mult, idx) => (
                  <motion.div
                    key={idx}
                    animate={{
                      height: orbState === 'listening' ? Math.max(6, Math.round(voice.amplitude * 28 * mult + 6)) : 6,
                    }}
                    transition={{ duration: 0.08 }}
                    className="w-1.5 rounded-full bg-[var(--vm-accent)]"
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => (voice.state === 'PAUSED' ? voice.resumeSession() : voice.pauseSession())}
                  className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-4 py-2.5 text-xs font-semibold"
                >
                  {voice.state === 'PAUSED' ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  onClick={() => setTtsEnabled((v) => !v)}
                  className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] p-2.5"
                  aria-label="Toggle voice output"
                >
                  {ttsEnabled ? <Volume2 className="h-4 w-4 text-[var(--vm-accent)]" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={stopVoiceSession}
                  className="flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-bold text-white dark:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                  End Voice / Chat
                </button>
              </div>
            </div>
          </main>
        )}

        {/* ============================================================
            EXPERIENCE 3: CHAT & FOOD RECOMMENDATION CARDS
           ============================================================ */}
        {view === 'chat' && (
          <main className="flex-1 px-4 py-4 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--vm-text-secondary)]">Mitra AI Conversation</span>
                {detectedBadge && (
                  <span className="rounded-full bg-[var(--vm-accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold">
                    Detected: {LANG_NAMES[detectedBadge.lang]} ({detectedBadge.conf})
                  </span>
                )}
              </div>
              <button type="button" onClick={() => setView('menu')} className="font-semibold text-[var(--vm-accent-text)] underline">
                Full Menu
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Mujhe kuch spicy vegetarian khana hai',
                'मला काहीतरी तिखट शाकाहारी खायचं आहे',
                'Two Paneer Tikka and one Butter Naan',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMitraMessage(q)}
                  className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3 py-1 text-[11px] font-medium text-[var(--vm-accent-text)]"
                >
                  “{q}”
                </button>
              ))}
            </div>

            <div className="space-y-3" aria-live="polite">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex flex-col ${m.role === 'USER' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === 'USER'
                        ? 'bg-[var(--vm-accent)] text-white'
                        : 'border border-[var(--vm-border)] bg-[var(--vm-surface)] shadow-sm'
                    }`}
                  >
                    <p className="whitespace-pre-line">{m.content}</p>
                    <p className="mt-1 text-[10px] opacity-65">{m.timestamp}</p>

                    {/* Real Menu Recommendation Cards (No fake ratings) */}
                    {m.suggestedItems && m.suggestedItems.length > 0 && (
                      <div className="mt-3 space-y-2.5 border-t border-[var(--vm-border)] pt-3">
                        {m.suggestedItems.map((item) => {
                          const qtyInCart = cart[item.id]?.qty ?? 0;
                          return (
                            <div
                              key={item.id}
                              className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className={`h-2 w-2 rounded-full ${item.isVeg ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                  <p className="truncate text-xs font-bold">{item.name}</p>
                                </div>
                                {item.description && (
                                  <p className="line-clamp-2 text-[11px] text-[var(--vm-text-secondary)]">{item.description}</p>
                                )}
                                <div className="flex items-center gap-2 pt-0.5">
                                  <span className="font-mono-num text-xs font-bold">₹{item.price}</span>
                                  {item.allergens?.length > 0 && (
                                    <span className="text-[10px] text-[var(--vm-text-muted)]">
                                      Allergens: {item.allergens.join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="shrink-0">
                                {qtyInCart === 0 ? (
                                  <button
                                    type="button"
                                    disabled={!item.isAvailable}
                                    onClick={() => addToCart(item, 1)}
                                    className="rounded-xl bg-[var(--vm-accent)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                                  >
                                    {item.isAvailable ? '+ Add' : 'Sold Out'}
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-2 py-1 text-white">
                                    <button type="button" onClick={() => addToCart(item, -1)} className="p-0.5">
                                      <Minus className="h-3 w-3" />
                                    </button>
                                    <span className="font-mono-num text-xs font-bold">{qtyInCart}</span>
                                    <button type="button" onClick={() => addToCart(item, 1)} className="p-0.5">
                                      <Plus className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {aiThinking && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] px-4 py-2.5 text-xs text-[var(--vm-text-muted)]">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--vm-accent)]" />
                  Understanding your request...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          </main>
        )}

        {/* MENU VIEW */}
        {view === 'menu' && (
          <main className="flex-1 px-4 py-4 space-y-5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--vm-text-muted)]" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search dishes..."
                  className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] py-2 pl-9 pr-3 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  vegOnly ? 'border-[var(--vm-accent)] bg-[var(--vm-accent-soft)]' : 'border-[var(--vm-border)] bg-[var(--vm-surface)]'
                }`}
              >
                ● {t.vegOnly}
              </button>
            </div>

            {categories.map((cat) => {
              const items = cat.items.filter(
                (i) => (!vegOnly || i.isVeg) && (!menuSearch.trim() || i.name.toLowerCase().includes(menuSearch.trim().toLowerCase())),
              );
              if (items.length === 0) return null;
              return (
                <section key={cat.id} className="space-y-2.5">
                  <h2 className="text-sm font-bold">{cat.name}</h2>
                  {items.map((item) => {
                    const inCart = cart[item.id]?.qty ?? 0;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-start justify-between gap-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 shadow-sm ${
                          item.isAvailable ? '' : 'opacity-55'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`inline-block h-2.5 w-2.5 rounded-full ${item.isVeg ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                            <h3 className="text-sm font-bold">{item.name}</h3>
                          </div>
                          {item.description && <p className="text-xs text-[var(--vm-text-secondary)]">{item.description}</p>}
                          <p className="font-mono-num text-sm font-bold">₹{item.price}</p>
                        </div>
                        <div className="shrink-0">
                          {!item.isAvailable ? (
                            <span className="rounded-xl bg-[var(--vm-surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--vm-text-muted)]">
                              Sold out
                            </span>
                          ) : inCart === 0 ? (
                            <button
                              type="button"
                              onClick={() => addToCart(item, 1)}
                              className="rounded-xl border border-[var(--vm-accent)] bg-[var(--vm-accent-soft)] px-3.5 py-2 text-xs font-semibold"
                            >
                              + Add
                            </button>
                          ) : (
                            <div className="flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-2 py-1 text-white">
                              <button type="button" onClick={() => addToCart(item, -1)} className="p-1"><Minus className="h-3.5 w-3.5" /></button>
                              <span className="font-mono-num text-xs font-bold">{inCart}</span>
                              <button type="button" onClick={() => addToCart(item, 1)} className="p-1"><Plus className="h-3.5 w-3.5" /></button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </main>
        )}

        {/* LIVE ORDERS TRACKING VIEW */}
        {view === 'orders' && (
          <main className="flex-1 px-4 py-4 space-y-4">
            <div className="flex items-center justify-between text-xs text-[var(--vm-text-muted)]">
              <span>{t.liveStatus}</span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${realtimeStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {realtimeStatus === 'connected' ? 'Live sync active' : 'Auto-refresh active'}
              </span>
            </div>

            {orders.map((order) => {
              const currentIdx = ORDER_STEPS.indexOf(order.status);
              return (
                <div key={order.id} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono-num text-sm font-bold">{order.orderNumber}</p>
                      <p className="text-xs text-[var(--vm-text-muted)]">{session.table.label}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--vm-accent-soft)] px-3 py-1 text-xs font-semibold">
                      {order.status === 'PREPARING' ? <ChefHat className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                      {order.status}
                    </span>
                  </div>

                  {order.status !== 'CANCELLED' && (
                    <div className="grid grid-cols-5 gap-1">
                      {ORDER_STEPS.slice(0, 5).map((step, idx) => (
                        <div key={step} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${idx <= currentIdx ? 'bg-[var(--vm-accent)]' : 'bg-[var(--vm-surface-elevated)]'}`} />
                          <p className="text-[9px] text-center text-[var(--vm-text-muted)]">{step}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="divide-y divide-[var(--vm-border)] border-t border-[var(--vm-border)] pt-2 text-xs">
                    {order.items.map((it) => (
                      <div key={it.id} className="flex justify-between py-1.5">
                        <span>{it.quantity}× {it.itemName}</span>
                        <span className="font-mono-num font-medium">₹{Number(it.lineTotal).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between border-t border-[var(--vm-border)] pt-2 text-sm font-bold">
                    <span>Total (incl. tax)</span>
                    <span className="font-mono-num">₹{Number(order.totalAmount).toFixed(2)}</span>
                  </div>

                  {/* Optional Post-Order Feedback & Rating */}
                  {(order.status === 'COMPLETED' || order.status === 'SERVED') && (
                    <div className="border-t border-[var(--vm-border)] pt-3 space-y-2.5">
                      {feedbackDraft[order.id]?.submitted ? (
                        <p className="text-xs font-semibold text-[var(--vm-accent-text)]">
                          ✓ Thank you for your feedback!
                        </p>
                      ) : (
                        <>
                          <p className="text-xs font-bold">
                            {language === 'hi-IN'
                              ? 'आपका अनुभव कैसा रहा? (वैकल्पिक)'
                              : language === 'mr-IN'
                                ? 'तुमचा अनुभव कसा होता? (ऐच्छिक)'
                                : 'How was your experience with us today? (Optional)'}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((star) => {
                              const active = (feedbackDraft[order.id]?.rating ?? 0) >= star;
                              return (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() =>
                                    setFeedbackDraft((p) => ({
                                      ...p,
                                      [order.id]: {
                                        rating: star,
                                        foodRating: p[order.id]?.foodRating ?? star,
                                        serviceRating: p[order.id]?.serviceRating ?? star,
                                        comment: p[order.id]?.comment ?? '',
                                      },
                                    }))
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                                    active
                                      ? 'border-amber-500 bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : 'border-[var(--vm-border)] text-[var(--vm-text-muted)]'
                                  }`}
                                >
                                  {star} ★
                                </button>
                              );
                            })}
                          </div>
                          {feedbackDraft[order.id]?.rating ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                placeholder="Optional comment (food, service, or experience)..."
                                value={feedbackDraft[order.id]?.comment || ''}
                                onChange={(e) =>
                                  setFeedbackDraft((p) => ({
                                    ...p,
                                    [order.id]: { ...p[order.id], comment: e.target.value },
                                  }))
                                }
                                className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const d = feedbackDraft[order.id];
                                  await fetch(`${API_URL}/guest/feedback`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json', 'X-Guest-Session': session.sessionToken },
                                    body: JSON.stringify({
                                      orderId: order.id,
                                      rating: d.rating,
                                      foodRating: d.foodRating,
                                      serviceRating: d.serviceRating,
                                      orderingRating: d.rating,
                                      language,
                                      comment: d.comment || undefined,
                                    }),
                                  });
                                  setFeedbackDraft((p) => ({ ...p, [order.id]: { ...d, submitted: true } }));
                                }}
                                className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white"
                              >
                                Submit Feedback
                              </button>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </main>
        )}

        {/* STICKY BOTTOM COMPOSER + CART BAR (visible on welcome/chat/menu) */}
        {view !== 'voice' && (
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--vm-border)] bg-[var(--vm-surface)]/95 px-4 py-3 backdrop-blur-md">
            <div className="mx-auto max-w-md space-y-2.5">
              {cartList.length > 0 && (
                <div className="rounded-2xl border border-[var(--vm-accent)] bg-[var(--vm-accent-soft)] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShoppingBag className="h-4 w-4" />
                      {cartList.reduce((s, c) => s + c.qty, 0)} item(s) • {session.table.label}
                    </span>
                    <span className="font-mono-num">₹{grandTotal.toFixed(2)} (incl. tax)</span>
                  </div>
                  {orderError && <p className="text-xs text-rose-600">{orderError}</p>}
                  <button
                    type="button"
                    disabled={placingOrder}
                    onClick={placeOrder}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vm-accent)] py-2.5 text-xs font-bold text-white hover:bg-[var(--vm-accent-hover)]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {placingOrder ? 'Sending to Kitchen...' : `${t.placeOrder} • ₹${grandTotal.toFixed(2)}`}
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTalkToMitraClick}
                  aria-label="Activate Mitra Voice Assistant"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--vm-accent)] text-white"
                >
                  <Mic className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && sendMitraMessage()}
                  placeholder={t.typePlaceholder}
                  className="flex-1 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => sendMitraMessage()}
                  disabled={!inputText.trim() || aiThinking}
                  aria-label="Send message"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white disabled:opacity-40 dark:bg-emerald-600"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MICROPHONE PERMISSION EXPLANATION MODAL */}
        <AnimatePresence>
          {showPermPrompt && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
            >
              <motion.div
                initial={{ y: 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 24, opacity: 0 }}
                className="w-full max-w-sm rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 shadow-xl space-y-4"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--vm-accent-soft)] text-[var(--vm-accent-text)]">
                  <Mic className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-extrabold">Let&apos;s talk.</h2>
                  <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
                    Speak naturally in your preferred language. Mitra will understand your request and help you place your order.
                  </p>
                </div>

                {voice.errorMsg && (
                  <div className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                    <p>{voice.errorMsg}</p>
                    {typeof window !== 'undefined' && window.location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(window.location.hostname) && (
                      <a
                        href={`https://15-135-46-255.sslip.io${window.location.pathname}${window.location.search}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                      >
                        🔒 Switch to Trusted HTTPS (Enables Microphone)
                      </a>
                    )}
                  </div>
                )}

                {voice.micPermission === 'denied' && (
                  <p className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    No problem! You can still order using text, or enable microphone access in your browser site settings and retry.
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={startVoiceCapture}
                    className="w-full rounded-2xl bg-[var(--vm-accent)] py-3.5 text-sm font-bold text-white hover:bg-[var(--vm-accent-hover)]"
                  >
                    {voice.micPermission === 'denied' ? 'Retry Microphone Permission' : 'Enable Voice & Talk to Mitra'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPermPrompt(false);
                      setView('chat');
                      voice.speakAndContinue(
                        language === 'hi-IN'
                          ? 'नमस्ते! मैं मित्रा एआई हूँ। आप क्या ऑर्डर करना चाहेंगे?'
                          : language === 'mr-IN'
                            ? 'नमस्कार! मी मित्रा एआय आहे. आपण काय ऑर्डर करू इच्छिता?'
                            : 'Hello! I am Mitra AI. What would you like to order today?',
                        language,
                      );
                    }}
                    className="w-full rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] py-3 text-xs font-semibold"
                  >
                    Continue with Text &amp; AI Speaker
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
