'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Sparkles,
  ClipboardList,
  ChefHat,
  UtensilsCrossed,
  Package,
  QrCode,
  Wallet,
  Plug,
  LogOut,
  Mic,
  MicOff,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Download,
  ExternalLink,
  RotateCw,
  Shield,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Menu as MenuIcon,
  X,
  Plus,
  Truck,
  Users,
  MessageSquareHeart,
  CreditCard,
  BarChart3,
  Settings,
  Star,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { apiFetch, API_URL, getAccessToken, setAccessToken } from '@/lib/api';
import { ThemeToggle, useTheme } from '@/components/ThemeProvider';
import { useContinuousVoiceSession } from '@/hooks/useContinuousVoiceSession';
import { QrPrintDesignerModal, PrintableTableQr } from '@/components/QrPrintDesignerModal';
import { InvoicePreviewModal } from '@/components/InvoicePreviewModal';
import { Printer, History, ArrowDown } from 'lucide-react';

type TabKey =
  | 'overview'
  | 'orders'
  | 'kds'
  | 'tables'
  | 'menu'
  | 'inventory'
  | 'suppliers'
  | 'pos'
  | 'payments'
  | 'customers'
  | 'feedback'
  | 'expenses'
  | 'vyapaar-ai'
  | 'reports'
  | 'staff'
  | 'integrations'
  | 'settings';

interface AuthMeResponse {
  user: { id: string; email: string; fullName: string; role: string; permissions: string[] };
  tenant: {
    id: string;
    name: string;
    isDemo: boolean;
    settings?: { defaultTaxRatePercent: number; gstin?: string; fssaiLicense?: string; invoicePrefix?: string; orderPrefix?: string };
    restaurants: Array<{
      id: string;
      name: string;
      outlets: Array<{ id: string; name: string; city: string; taxRatePct: number }>;
    }>;
  };
}

interface PendingAiAction {
  actionId: string;
  toolName: string;
  summary: string;
  currentValue: string;
  proposedValue: string;
}

interface AiMessage {
  role: 'USER' | 'ASSISTANT';
  content: string;
  toolUsed?: string;
  engineMode?: string;
  pendingAction?: PendingAiAction;
  confirmed?: boolean;
}

export default function MerchantDashboardPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [me, setMe] = useState<AuthMeResponse | null>(null);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [dateDays, setDateDays] = useState<number>(30);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<'connected' | 'polling'>('polling');
  const [toast, setToast] = useState<string | null>(null);

  // Domain Data States
  const [overview, setOverview] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [kdsTickets, setKdsTickets] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [menuCategories, setMenuCategories] = useState<any[]>([]);
  const [ingredients, setIngredients] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [feedbackData, setFeedbackData] = useState<any>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Forms & Modals
  const [posCart, setPosCart] = useState<Record<string, { item: any; qty: number }>>({});
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [newItemForm, setNewItemForm] = useState({ name: '', price: '', categoryId: '', isVeg: true, spiceLevel: 'MEDIUM' });
  const [newTableForm, setNewTableForm] = useState({ code: '', label: '', capacity: '4', tableType: 'DINE_IN', floorSection: '', notes: '' });
  const [bulkTableForm, setBulkTableForm] = useState({ prefix: 'T', startNumber: '12', count: '3', capacity: '4', floorSection: '' });
  const [customQrForm, setCustomQrForm] = useState<{ qrType: 'OUTLET_GENERAL' | 'MENU_ONLY'; label: string }>({ qrType: 'OUTLET_GENERAL', label: '' });
  const [outletQrs, setOutletQrs] = useState<any[]>([]);
  const [qrDesignerItems, setQrDesignerItems] = useState<PrintableTableQr[] | null>(null);
  const [invoiceBill, setInvoiceBill] = useState<any | null>(null);
  const [unavailModal, setUnavailModal] = useState<{ orderId: string; item: any } | null>(null);
  const [unavailReason, setUnavailReason] = useState('Ingredient out of stock');
  const [unavailMsg, setUnavailMsg] = useState('');
  const [unavailSuggestedIds, setUnavailSuggestedIds] = useState<string[]>([]);
  const [newSupplierForm, setNewSupplierForm] = useState({ name: '', contactName: '', phone: '', gstin: '', category: '' });
  const [newPoForm, setNewPoForm] = useState({ supplierId: '', ingredientId: '', quantity: '10', unitCost: '200', notes: '' });
  const [receivePoModal, setReceivePoModal] = useState<any | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});
  const [receiveInvoiceNo, setReceiveInvoiceNo] = useState('');
  const [expFilters, setExpFilters] = useState({ from: '', to: '', search: '' });
  const [expForm, setExpForm] = useState({ categoryName: 'Raw Ingredients', amount: '', description: '' });
  const [settingsForm, setSettingsForm] = useState({ defaultTaxRatePercent: '5', gstin: '', fssaiLicense: '' });
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);

  // Vyapaar AI State + History + Smart Scroll + Global Continuous Voice
  const [vyapaarSessionId, setVyapaarSessionId] = useState<string | undefined>(undefined);
  const [vyapaarSessions, setVyapaarSessions] = useState<any[]>([]);
  const [vyapaarHistorySearch, setVyapaarHistorySearch] = useState('');
  const aiScrollRef = useRef<HTMLDivElement | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [hasNewOffscreenMsg, setHasNewOffscreenMsg] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([
    {
      role: 'ASSISTANT',
      content:
        'Namaste! I am Vyapaar AI. Tap "Talk to Vyapaar AI" once for a continuous voice session, or type below — ask about sales, pending orders, low stock, feedback, or say "Add 5 kg of paneer to stock".',
    },
  ]);
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [vyapaarVoiceLang, setVyapaarVoiceLang] = useState<'en-IN' | 'hi-IN' | 'mr-IN'>('en-IN');

  const hasPerm = useCallback(
    (perm: string) => {
      const perms = me?.user.permissions ?? [];
      return perms.includes('*') || perms.includes(perm);
    },
    [me],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const refreshData = useCallback(async (authData: AuthMeResponse, outletId: string, days = 30) => {
    const perms = authData.user.permissions;
    const can = (p: string) => perms.includes('*') || perms.includes(p);
    const q = outletId ? `?outletId=${encodeURIComponent(outletId)}` : '';
    const oq = `${q}${q ? '&' : '?'}days=${days}`;

    // Stage 1: Critical visible data loaded first
    const primaryTasks: Array<Promise<void>> = [];
    if (can('dashboard:read')) {
      primaryTasks.push(apiFetch(`/reports/overview${oq}`).then(setOverview).catch(() => {}));
    }
    if (can('orders:read')) primaryTasks.push(apiFetch<any[]>(`/orders${q}`).then(setOrders).catch(() => {}));
    if (can('kds:read')) primaryTasks.push(apiFetch<any[]>(`/kds/tickets${q}`).then(setKdsTickets).catch(() => {}));
    if (outletId) primaryTasks.push(apiFetch<any[]>(`/outlets/${outletId}/tables`).then(setTables).catch(() => {}));
    await Promise.allSettled(primaryTasks);

    // Stage 2: Background modules loaded without blocking primary interface
    const secondaryTasks: Array<Promise<void>> = [];
    if (can('dashboard:read')) secondaryTasks.push(apiFetch(`/feedback${q}`).then(setFeedbackData).catch(() => {}));
    if (can('menu:read')) {
      secondaryTasks.push(apiFetch<any[]>(`/menu/items${q}`).then(setMenuItems).catch(() => {}));
      secondaryTasks.push(apiFetch<any[]>(`/menu/categories${q}`).then(setMenuCategories).catch(() => {}));
    }
    if (can('inventory:read')) {
      secondaryTasks.push(apiFetch<any[]>(`/inventory/ingredients${q}`).then(setIngredients).catch(() => {}));
      secondaryTasks.push(apiFetch<any[]>('/inventory/suppliers').then(setSuppliers).catch(() => {}));
      secondaryTasks.push(apiFetch<any[]>(`/inventory/purchase-orders${q}`).then(setPurchaseOrders).catch(() => {}));
    }
    if (outletId) {
      secondaryTasks.push(apiFetch<any[]>(`/outlets/${outletId}/qrs`).then(setOutletQrs).catch(() => {}));
    }
    if (can('ai:read')) secondaryTasks.push(apiFetch<any[]>('/ai/vyapaar/sessions').then(setVyapaarSessions).catch(() => {}));
    if (can('payments:read')) secondaryTasks.push(apiFetch<any[]>(`/payments/transactions${q}`).then(setTransactions).catch(() => {}));
    if (can('customers:read')) secondaryTasks.push(apiFetch<any[]>('/customers').then(setCustomers).catch(() => {}));
    if (can('expenses:read')) secondaryTasks.push(apiFetch<any[]>(`/expenses${q}`).then(setExpenses).catch(() => {}));
    if (can('integrations:read')) secondaryTasks.push(apiFetch<any[]>('/integrations').then(setIntegrations).catch(() => {}));
    if (can('staff:read')) secondaryTasks.push(apiFetch<any[]>('/staff').then(setStaff).catch(() => {}));
    if (can('audit:read')) secondaryTasks.push(apiFetch<any[]>('/audit-logs').then(setAuditLogs).catch(() => {}));
    await Promise.allSettled(secondaryTasks);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiFetch<AuthMeResponse>('/auth/me');
        if (!active) return;
        setMe(data);
        setSettingsForm({
          defaultTaxRatePercent: String(data.tenant.settings?.defaultTaxRatePercent ?? 5),
          gstin: data.tenant.settings?.gstin || '',
          fssaiLicense: data.tenant.settings?.fssaiLicense || '',
        });
        if (data.user.role === 'KITCHEN_STAFF') setActiveTab('kds');
        else if (data.user.role === 'CASHIER') setActiveTab('pos');
        else if (data.user.role === 'INVENTORY_MANAGER') setActiveTab('inventory');
        const firstOutlet = data.tenant.restaurants?.[0]?.outlets?.[0]?.id ?? '';
        setSelectedOutletId(firstOutlet);
        // Instantly unblock dashboard rendering
        setLoading(false);
        await refreshData(data, firstOutlet, dateDays);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Please sign in.');
          router.push('/login');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router, refreshData, dateDays]);

  useEffect(() => {
    if (!me) return;
    const token = getAccessToken();
    let es: EventSource | null = null;
    if (token) {
      try {
        es = new EventSource(
          `${API_URL}/realtime/merchant/stream?token=${encodeURIComponent(token)}${
            selectedOutletId ? `&outletId=${encodeURIComponent(selectedOutletId)}` : ''
          }`,
        );
        es.onopen = () => setSseStatus('connected');
        es.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data);
            if (parsed.eventType === 'ORDER_CREATED') showToast(`New Order ${parsed.payload?.orderNumber} (${parsed.payload?.tableLabel})`);
            else if (parsed.eventType === 'PAYMENT_CONFIRMED') showToast(`Payment confirmed for ${parsed.payload?.orderNumber}`);
          } catch {}
          refreshData(me, selectedOutletId, dateDays);
        };
        es.onerror = () => setSseStatus('polling');
      } catch {
        setSseStatus('polling');
      }
    }
    const poll = setInterval(() => refreshData(me, selectedOutletId, dateDays), 12000);
    return () => {
      es?.close();
      clearInterval(poll);
    };
  }, [me, selectedOutletId, dateDays, refreshData]);

  const sendVyapaarRef = useRef<(txt?: string, fromVoice?: boolean) => Promise<void>>(async () => {});
  const vyapaarInFlightRef = useRef(false);

  const voice = useContinuousVoiceSession({
    language: vyapaarVoiceLang,
    ttsEnabled: true,
    apiBaseUrl: API_URL,
    authKind: 'merchant',
    getAuthToken: () => getAccessToken(),
    onFinalUtterance: async (transcript) => {
      await sendVyapaarRef.current(transcript, true);
    },
  });

  const executeAgentActions = useCallback(
    (actions: Array<{ type: string; tab?: string; orderId?: string; filters?: { search?: string; date?: string } }>) => {
      if (!Array.isArray(actions) || actions.length === 0) return;
      for (const act of actions) {
        if (act.type === 'NAVIGATE' && act.tab) {
          const allowedPerm = act.tab === 'overview' ? 'dashboard:read' : undefined;
          if (!allowedPerm || hasPerm(allowedPerm)) {
            setActiveTab(act.tab as TabKey);
          }
          if (act.filters?.search) setSearchQuery(act.filters.search);
          else if (act.filters?.date === 'today') setDateDays(1);
        } else if (act.type === 'OPEN_ORDER_DETAIL' && act.orderId) {
          apiFetch(`/orders/${act.orderId}`)
            .then((ord) => setSelectedOrderDetail(ord))
            .catch(() => {});
        }
      }
    },
    [hasPerm],
  );

  const sendVyapaarAi = async (textOverride?: string, fromVoice = false) => {
    const query = (textOverride ?? aiInput).trim();
    if (!query || vyapaarInFlightRef.current) return;
    vyapaarInFlightRef.current = true;
    if (!fromVoice) setAiInput('');
    setAiMessages((p) => [...p, { role: 'USER', content: query }]);
    setAiLoading(true);
    try {
      const res = await apiFetch<any>('/ai/vyapaar/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: query,
          outletId: selectedOutletId || undefined,
          sessionId: vyapaarSessionId,
          language: vyapaarVoiceLang,
        }),
      });
      if (res.sessionId && res.sessionId !== vyapaarSessionId) {
        setVyapaarSessionId(res.sessionId);
      }
      setAiMessages((p) => [
        ...p,
        { role: 'ASSISTANT', content: res.reply, toolUsed: res.toolUsed, engineMode: res.engineMode, pendingAction: res.pendingAction },
      ]);
      if (!isNearBottom) setHasNewOffscreenMsg(true);
      apiFetch<any[]>('/ai/vyapaar/sessions').then(setVyapaarSessions).catch(() => {});
      if (Array.isArray(res.actions) && res.actions.length > 0) {
        executeAgentActions(res.actions);
      }
      if (fromVoice || voiceOpen) voice.speakAndContinue(res.reply, vyapaarVoiceLang);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Vyapaar AI.';
      setAiMessages((p) => [...p, { role: 'ASSISTANT', content: msg }]);
      if (fromVoice || voiceOpen) voice.speakAndContinue(msg, vyapaarVoiceLang);
    } finally {
      vyapaarInFlightRef.current = false;
      setAiLoading(false);
    }
  };
  sendVyapaarRef.current = sendVyapaarAi;

  const toggleGlobalVoice = async () => {
    if (voice.state === 'IDLE' || voice.state === 'ENDED' || voice.state === 'ERROR' || !voiceOpen) {
      setVoiceOpen(true);
      await voice.startSession();
      voice.speakAndContinue(
        vyapaarVoiceLang === 'hi-IN'
          ? 'नमस्ते! व्यापार एआई वॉइस मोड चालू है। आप आज की बिक्री या ऑर्डर्स के बारे में पूछ सकते हैं।'
          : vyapaarVoiceLang === 'mr-IN'
            ? 'नमस्कार! व्यापार एआय व्हॉइस मोड चालू आहे.'
            : 'Hello! Vyapaar AI voice is active. Ask me about today sales, pending orders, or stock.',
        vyapaarVoiceLang,
      );
    } else {
      voice.endSession();
      setVoiceOpen(false);
    }
  };

  const handleLogout = async () => {
    voice.endSession();
    await fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    setAccessToken(null);
    router.push('/login');
  };

  const advanceOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/orders/${orderId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      showToast(`Order updated to ${status}`);
      if (me) await refreshData(me, selectedOutletId, dateDays);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const recordOrderPayment = async (orderId: string, amount: number, method: 'CASH' | 'UPI_SIMULATED') => {
    try {
      await apiFetch('/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': `pay-${orderId}-${method}-${Date.now()}` },
        body: JSON.stringify({ orderId, amount, method }),
      });
      showToast(method === 'CASH' ? 'Cash payment recorded!' : 'Simulated UPI demo payment recorded!');
      if (me) await refreshData(me, selectedOutletId, dateDays);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed');
    }
  };

  const submitPosOrder = async () => {
    const entries = Object.values(posCart);
    if (!selectedOutletId || entries.length === 0 || posSubmitting) return;
    setPosSubmitting(true);
    try {
      await apiFetch('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': `pos-${Date.now()}` },
        body: JSON.stringify({
          outletId: selectedOutletId,
          source: 'MANUAL_POS',
          fulfillmentType: 'TAKEAWAY',
          items: entries.map((e) => ({ menuItemId: e.item.id, quantity: e.qty })),
        }),
      });
      setPosCart({});
      showToast('POS order created and sent to Kitchen Display!');
      if (me) await refreshData(me, selectedOutletId, dateDays);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'POS order failed');
    } finally {
      setPosSubmitting(false);
    }
  };

  const confirmVyapaarAction = async (actionId: string, msgIndex: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/ai/vyapaar/confirm/${actionId}`, { method: 'POST' });
      setAiMessages((prev) =>
        prev.map((m, idx) => (idx === msgIndex ? { ...m, confirmed: true } : m)).concat({
          role: 'ASSISTANT',
          content: `Confirmed & executed: ${res.message}`,
        }),
      );
      if (me) await refreshData(me, selectedOutletId, dateDays);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Confirmation failed');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center vm-bg">
        <RefreshCw className="h-6 w-6 animate-spin text-[var(--vm-accent)]" />
      </div>
    );
  }
  if (error || !me) return <div className="p-8 text-center text-sm text-rose-500">{error || 'Unauthorized'}</div>;

  const allOutlets = me.tenant.restaurants.flatMap((r) => r.outlets);

  const navGroups: Array<{ group: string; items: Array<{ key: TabKey; label: string; icon: any; perm?: string }> }> = [
    {
      group: 'Overview',
      items: [{ key: 'overview', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard:read' }],
    },
    {
      group: 'Operations',
      items: [
        { key: 'orders', label: 'Orders', icon: ClipboardList, perm: 'orders:read' },
        { key: 'kds', label: 'Kitchen (KDS)', icon: ChefHat, perm: 'kds:read' },
        { key: 'tables', label: 'Tables & QR', icon: QrCode, perm: 'orders:read' },
      ],
    },
    {
      group: 'Products',
      items: [
        { key: 'menu', label: 'Menu', icon: UtensilsCrossed, perm: 'menu:read' },
        { key: 'inventory', label: 'Inventory', icon: Package, perm: 'inventory:read' },
        { key: 'suppliers', label: 'Suppliers & PO', icon: Truck, perm: 'inventory:read' },
      ],
    },
    {
      group: 'Business',
      items: [
        { key: 'pos', label: 'POS & Billing', icon: CreditCard, perm: 'pos:read' },
        { key: 'payments', label: 'Payments', icon: Wallet, perm: 'payments:read' },
        { key: 'customers', label: 'Customers', icon: Users, perm: 'customers:read' },
        { key: 'feedback', label: 'Feedback', icon: MessageSquareHeart, perm: 'dashboard:read' },
        { key: 'expenses', label: 'Expenses', icon: Wallet, perm: 'expenses:read' },
      ],
    },
    {
      group: 'Intelligence',
      items: [
        { key: 'vyapaar-ai', label: 'Vyapaar AI', icon: Sparkles, perm: 'ai:read' },
        { key: 'reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'reports:read' },
      ],
    },
    {
      group: 'Administration',
      items: [
        { key: 'staff', label: 'Staff', icon: Shield, perm: 'staff:read' },
        { key: 'integrations', label: 'Integrations', icon: Plug, perm: 'integrations:read' },
        { key: 'settings', label: 'Settings', icon: Settings, perm: 'settings:read' },
      ],
    },
  ];

  const visibleGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || hasPerm(i.perm)) }))
    .filter((g) => g.items.length > 0);

  const qLower = searchQuery.trim().toLowerCase();
  const filteredOrders = qLower
    ? orders.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(qLower) ||
          (o.table?.label || '').toLowerCase().includes(qLower) ||
          o.status.toLowerCase().includes(qLower),
      )
    : orders;
  const filteredMenu = qLower ? menuItems.filter((m) => m.name.toLowerCase().includes(qLower)) : menuItems;
  const filteredIngredients = qLower ? ingredients.filter((i) => i.name.toLowerCase().includes(qLower)) : ingredients;

  const chartBarColor = resolvedTheme === 'dark' ? '#10B981' : '#047857';
  const chartGridColor = resolvedTheme === 'dark' ? '#262F38' : '#E5E1D8';
  const chartAxisColor = resolvedTheme === 'dark' ? '#9CA3AF' : '#6B7280';

  return (
    <div className="flex h-screen overflow-hidden vm-bg vm-text">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden h-full shrink-0 flex-col justify-between overflow-hidden bg-[var(--vm-sidebar-bg)] p-3 text-[var(--vm-sidebar-text)] transition-all md:flex ${
          sidebarCollapsed ? 'w-20' : 'w-60'
        }`}
      >
        <div className="flex flex-col flex-1 min-h-0 space-y-4">
          <div className="flex shrink-0 items-center justify-between px-1.5 pt-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold text-white">
                VM
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{me.tenant.name}</p>
                  <p className="font-mono-num text-[10px] text-emerald-400">{me.user.role}</p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label="Toggle sidebar"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto space-y-4 pr-1">
            {visibleGroups.map((g) => (
              <div key={g.group} className="space-y-1">
                {!sidebarCollapsed && (
                  <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">{g.group}</p>
                )}
                {g.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveTab(item.key)}
                      title={item.label}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                        active ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="shrink-0 border-t border-white/10 pt-3 space-y-2">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-64 overflow-y-auto bg-[var(--vm-sidebar-bg)] p-4 text-white space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">{me.tenant.name}</span>
              <button type="button" onClick={() => setMobileNavOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            {visibleGroups.map((g) => (
              <div key={g.group} className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase text-slate-500">{g.group}</p>
                {g.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                        activeTab === item.key ? 'bg-emerald-600 text-white' : 'text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" /> {item.label}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar with Global "Talk to Vyapaar AI" */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--vm-border)] bg-[var(--vm-surface)]/95 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => setMobileNavOpen(true)} className="rounded-xl border border-[var(--vm-border)] p-2 md:hidden">
              <MenuIcon className="h-4 w-4" />
            </button>
            <h1 className="text-base font-bold capitalize">{activeTab.replace('-', ' ')}</h1>
            {me.tenant.isDemo && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-700 dark:text-amber-300">
                DEMO
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-0.5 text-[11px]">
              <span className={`h-2 w-2 rounded-full ${sseStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {sseStatus === 'connected' ? 'Live SSE' : 'Sync'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasPerm('ai:read') && (
              <button
                type="button"
                onClick={toggleGlobalVoice}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white transition ${
                  voice.state === 'LISTENING' || voice.state === 'SPEAKING'
                    ? 'bg-rose-600 animate-pulse'
                    : 'bg-[var(--vm-accent)] hover:bg-[var(--vm-accent-hover)]'
                }`}
              >
                {voice.state === 'LISTENING' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {voice.state === 'IDLE' || voice.state === 'ENDED' ? 'Talk to Vyapaar AI' : `Voice: ${voice.state}`}
              </button>
            )}

            <div className="relative hidden lg:block">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--vm-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-44 rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] py-1.5 pl-8 pr-3 text-xs"
              />
            </div>

            {allOutlets.length > 0 && (
              <select
                value={selectedOutletId}
                onChange={(e) => {
                  setSelectedOutletId(e.target.value);
                  refreshData(me, e.target.value, dateDays);
                }}
                className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs font-medium"
              >
                {allOutlets.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            )}

            <ThemeToggle compact />
          </div>
        </header>

        {/* Global Continuous Voice Bar */}
        {voiceOpen && (
          <div className="mx-4 mt-4 rounded-2xl border border-[var(--vm-accent)] bg-[var(--vm-surface)] p-4 shadow-md lg:mx-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--vm-accent)] animate-pulse" />
                <span>Vyapaar AI Continuous Voice • {voice.state === 'LISTENING' ? 'Active & Ready' : voice.state}</span>
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300 font-mono-num font-semibold">
                  {voice.diagnostics.sttProvider === 'sarvam-saaras-v4-ws' ? 'Sarvam AI Voice' : voice.diagnostics.sttProvider}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 text-xs">
                  {(['en-IN', 'hi-IN', 'mr-IN'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setVyapaarVoiceLang(code)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        vyapaarVoiceLang === code
                          ? 'bg-[var(--vm-accent)] text-white shadow-sm'
                          : 'border border-[var(--vm-border)] bg-[var(--vm-bg)] text-[var(--vm-text-secondary)] hover:border-[var(--vm-accent)]'
                      }`}
                    >
                      {code === 'en-IN' ? 'English' : code === 'hi-IN' ? 'हिन्दी' : 'मराठी'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => (voice.state === 'PAUSED' ? voice.resumeSession() : voice.pauseSession())}
                  className="rounded-lg border border-[var(--vm-border)] px-3 py-1 text-xs font-semibold"
                >
                  {voice.state === 'PAUSED' ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    voice.endSession();
                    setVoiceOpen(false);
                  }}
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
                >
                  End Session
                </button>
              </div>
            </div>
            {voice.errorMsg && (
              <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                <span>{voice.errorMsg}</span>
                {typeof window !== 'undefined' && window.location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(window.location.hostname) && (
                  <a
                    href={`https://15-135-46-255.sslip.io${window.location.pathname}${window.location.search}`}
                    className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white shadow-sm hover:bg-emerald-700"
                  >
                    🔒 Switch to Trusted HTTPS (Enables Microphone)
                  </a>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[var(--vm-border)]/50 text-xs">
              <span className="text-[var(--vm-text-muted)] text-[11px] font-semibold">Quick Voice Commands:</span>
              {[
                vyapaarVoiceLang === 'hi-IN' ? '📊 आज की कुल बिक्री?' : '📊 Today\'s Total Sales?',
                vyapaarVoiceLang === 'hi-IN' ? '⏳ पेंडिंग ऑर्डर्स दिखाओ' : '⏳ Show Pending Orders',
                vyapaarVoiceLang === 'hi-IN' ? '⚠️ लो स्टॉक आइटम्स' : '⚠️ Low Stock Alert',
                vyapaarVoiceLang === 'hi-IN' ? '🍳 KDS किचन स्थिति' : '🍳 Kitchen Status',
              ].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => {
                    voice.setState('UNDERSTANDING');
                    sendVyapaarRef.current(cmd, true);
                  }}
                  className="rounded-lg border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--vm-accent)] hover:text-[var(--vm-accent)] active:scale-95 transition"
                >
                  {cmd}
                </button>
              ))}
            </div>
            {voice.liveTranscript && (
              <p className="rounded-xl bg-[var(--vm-bg)] px-3 py-2 text-xs">
                <strong>Hearing ({vyapaarVoiceLang === 'en-IN' ? 'English' : vyapaarVoiceLang === 'hi-IN' ? 'Hindi' : 'Marathi'}):</strong> “{voice.liveTranscript}”
              </p>
            )}
            {aiMessages.length > 1 && (
              <p className="text-xs text-[var(--vm-text-secondary)]">
                <strong>Latest Reply:</strong> {aiMessages[aiMessages.length - 1].content}
              </p>
            )}
            {aiMessages[aiMessages.length - 1]?.pendingAction && !aiMessages[aiMessages.length - 1]?.confirmed && (
              <button
                type="button"
                onClick={() => confirmVyapaarAction(aiMessages[aiMessages.length - 1].pendingAction!.actionId, aiMessages.length - 1)}
                className="rounded-xl bg-[var(--vm-accent)] px-3.5 py-1.5 text-xs font-bold text-white"
              >
                Confirm: {aiMessages[aiMessages.length - 1].pendingAction!.summary}
              </button>
            )}
          </div>
        )}

        {toast && (
          <div className="mx-4 mt-4 flex items-center justify-between rounded-xl border border-[var(--vm-accent)] bg-[var(--vm-accent-soft)] px-4 py-2.5 text-xs font-semibold lg:mx-6">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)}>×</button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[var(--vm-text-secondary)]">Live PostgreSQL metrics for selected outlet</p>
                <div className="flex gap-1 rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-1 text-xs">
                  {[
                    { label: 'Today', d: 1 },
                    { label: '7 Days', d: 7 },
                    { label: '30 Days', d: 30 },
                  ].map((f) => (
                    <button
                      key={f.d}
                      type="button"
                      onClick={() => setDateDays(f.d)}
                      className={`rounded-lg px-3 py-1 font-semibold ${dateDays === f.d ? 'bg-[var(--vm-accent)] text-white' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Confirmed Paid Collections', value: `₹${overview.metrics.paidCollections.toFixed(2)}`, sub: `Gross orders: ₹${overview.metrics.grossOrderValue.toFixed(2)}` },
                  { label: 'Active / Pending Orders', value: String(overview.metrics.pendingOrders), sub: `${overview.metrics.completedOrders} completed • AOV ₹${overview.metrics.avgOrderValue.toFixed(0)}` },
                  { label: 'Covers & Guest Insights', value: `${overview.metrics.totalCoversServed ?? 0} Covers`, sub: `Avg ${overview.metrics.avgCoversPerOrder ?? 0} / order • ${overview.metrics.countedTableSessions ?? 0} counted` },
                  { label: 'Low Stock & Feedback', value: `${overview.metrics.lowStockCount} Low`, sub: `Avg Rating: ${feedbackData?.summary?.avgRating || '—'} ★` },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 shadow-sm">
                    <p className="text-xs font-medium text-[var(--vm-text-muted)]">{kpi.label}</p>
                    <p className="mt-2 font-mono-num text-2xl font-extrabold">{kpi.value}</p>
                    <p className="mt-1 text-[11px] text-[var(--vm-text-secondary)]">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 shadow-sm">
                  <h2 className="text-sm font-bold mb-4">Top Selling Dishes (Revenue ₹)</h2>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.bestSellers.slice(0, 6)}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ backgroundColor: resolvedTheme === 'dark' ? '#151A1F' : '#FFFFFF', borderColor: chartGridColor, borderRadius: 12, fontSize: 12 }} />
                        <Bar dataKey="revenue" fill={chartBarColor} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 shadow-sm">
                  <h2 className="text-sm font-bold">Recent Orders</h2>
                  <div className="mt-3 divide-y divide-[var(--vm-border)] text-xs">
                    {overview.recentOrders.slice(0, 6).map((o: any) => (
                      <div key={o.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-mono-num font-bold">{o.orderNumber}</p>
                          <p className="text-[var(--vm-text-muted)]">{o.table?.label ?? 'Counter'} • {o.source}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono-num font-bold">₹{Number(o.totalAmount).toFixed(2)}</p>
                          <span className="rounded bg-[var(--vm-surface-elevated)] px-1.5 py-0.5 text-[10px] font-semibold">{o.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* FEEDBACK & RATINGS (NEW MODULE L) */}
          {activeTab === 'feedback' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5">
                  <p className="text-xs text-[var(--vm-text-muted)]">Average Rating</p>
                  <p className="mt-2 font-mono-num text-3xl font-extrabold">{feedbackData?.summary?.avgRating ?? 0} ★</p>
                </div>
                <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5">
                  <p className="text-xs text-[var(--vm-text-muted)]">Total Feedback Entries</p>
                  <p className="mt-2 font-mono-num text-3xl font-extrabold">{feedbackData?.summary?.totalCount ?? 0}</p>
                </div>
                <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5">
                  <p className="text-xs text-[var(--vm-text-muted)]">Low-Rating Alerts (≤ 2 ★)</p>
                  <p className="mt-2 font-mono-num text-3xl font-extrabold text-rose-600 dark:text-rose-400">
                    {feedbackData?.summary?.lowRatingAlertCount ?? 0}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-3">
                <h2 className="text-sm font-bold">Customer Reviews &amp; Resolution</h2>
                {(!feedbackData?.items || feedbackData.items.length === 0) ? (
                  <p className="py-8 text-center text-xs text-[var(--vm-text-muted)]">
                    No customer feedback submitted yet. Guests can submit optional ratings after their order completes.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--vm-border)] text-xs">
                    {feedbackData.items.map((fb: any) => (
                      <div key={fb.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num font-bold">{fb.order?.orderNumber}</span>
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-300">
                              <Star className="h-3 w-3 fill-amber-400" /> {fb.rating}/5
                            </span>
                            <span className="rounded bg-[var(--vm-surface-elevated)] px-2 py-0.5 text-[10px]">{fb.originalLanguage}</span>
                          </div>
                          {fb.comment && <p className="text-[var(--vm-text-secondary)]">“{fb.comment}”</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={fb.resolutionStatus}
                            onChange={async (e) => {
                              await apiFetch(`/feedback/${fb.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ resolutionStatus: e.target.value }),
                              });
                              showToast('Feedback status updated.');
                              if (me) await refreshData(me, selectedOutletId, dateDays);
                            }}
                            className="rounded-lg border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1 text-xs"
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="IN_REVIEW">IN_REVIEW</option>
                            <option value="RESOLVED">RESOLVED</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUPPLIERS & PURCHASE ORDERS (MODULE H) */}
          {activeTab === 'suppliers' && (
            <div className="space-y-6">
              {hasPerm('inventory:write') && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newSupplierForm.name.trim()) return;
                      await apiFetch('/inventory/suppliers', { method: 'POST', body: JSON.stringify(newSupplierForm) });
                      setNewSupplierForm({ name: '', contactName: '', phone: '', gstin: '', category: '' });
                      showToast('Supplier added.');
                      if (me) await refreshData(me, selectedOutletId, dateDays);
                    }}
                    className="grid gap-2.5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 sm:grid-cols-2"
                  >
                    <p className="sm:col-span-2 text-xs font-bold">+ Add Supplier</p>
                    <input required placeholder="Supplier Name" value={newSupplierForm.name} onChange={(e) => setNewSupplierForm((p) => ({ ...p, name: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input placeholder="Contact Person" value={newSupplierForm.contactName} onChange={(e) => setNewSupplierForm((p) => ({ ...p, contactName: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input placeholder="Phone" value={newSupplierForm.phone} onChange={(e) => setNewSupplierForm((p) => ({ ...p, phone: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input placeholder="GSTIN (optional)" value={newSupplierForm.gstin} onChange={(e) => setNewSupplierForm((p) => ({ ...p, gstin: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input placeholder="Category (Dairy, Produce...)" value={newSupplierForm.category} onChange={(e) => setNewSupplierForm((p) => ({ ...p, category: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-bold text-white">Save Supplier</button>
                  </form>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!selectedOutletId || !newPoForm.supplierId || !newPoForm.ingredientId) return;
                      await apiFetch('/inventory/purchase-orders', {
                        method: 'POST',
                        body: JSON.stringify({
                          outletId: selectedOutletId,
                          supplierId: newPoForm.supplierId,
                          status: 'DRAFT',
                          notes: newPoForm.notes || undefined,
                          items: [{ ingredientId: newPoForm.ingredientId, quantity: Number(newPoForm.quantity), unitCost: Number(newPoForm.unitCost) }],
                        }),
                      });
                      setNewPoForm((p) => ({ ...p, notes: '' }));
                      showToast('Draft Purchase Order created (inventory unchanged until received).');
                      if (me) await refreshData(me, selectedOutletId, dateDays);
                    }}
                    className="grid gap-2.5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 sm:grid-cols-2"
                  >
                    <p className="sm:col-span-2 text-xs font-bold">+ Create Purchase Order</p>
                    <select required value={newPoForm.supplierId} onChange={(e) => setNewPoForm((p) => ({ ...p, supplierId: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs">
                      <option value="">Select Supplier</option>
                      {suppliers.filter((s) => s.isActive !== false).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <select required value={newPoForm.ingredientId} onChange={(e) => setNewPoForm((p) => ({ ...p, ingredientId: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs">
                      <option value="">Select Ingredient</option>
                      {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                    </select>
                    <input required type="number" step="0.1" placeholder="Quantity" value={newPoForm.quantity} onChange={(e) => setNewPoForm((p) => ({ ...p, quantity: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input required type="number" step="0.1" placeholder="Unit Cost ₹" value={newPoForm.unitCost} onChange={(e) => setNewPoForm((p) => ({ ...p, unitCost: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input placeholder="Notes / Delivery instructions" value={newPoForm.notes} onChange={(e) => setNewPoForm((p) => ({ ...p, notes: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-bold text-white">Create Draft PO</button>
                  </form>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {suppliers.map((s) => (
                  <div key={s.id} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm">{s.name}</h3>
                      <span className="rounded-full bg-[var(--vm-surface-elevated)] px-2 py-0.5 text-[10px] font-semibold">{s.category || 'General'}</span>
                    </div>
                    <p className="text-xs text-[var(--vm-text-secondary)]">{s.contactName || '—'} • {s.phone || '—'} {s.gstin ? `• GSTIN: ${s.gstin}` : ''}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-3">
                <h2 className="text-sm font-bold">Purchase Orders</h2>
                {purchaseOrders.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--vm-text-muted)]">
                    No purchase orders yet. Create one above or ask Vyapaar AI.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--vm-border)] text-xs">
                    {purchaseOrders.map((po) => (
                      <div key={po.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-mono-num font-bold">{po.poNumber} • {po.supplier?.name} • ₹{Number(po.totalAmount).toFixed(2)}</p>
                          <p className="text-[var(--vm-text-muted)]">
                            {po.items?.map((i: any) => `${Number(i.receivedQty || 0)}/${i.quantity} ${i.ingredient?.unit} ${i.ingredient?.name}`).join(', ')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            {po.status}
                          </span>
                          {po.status === 'DRAFT' && hasPerm('inventory:write') && (
                            <button type="button" onClick={async () => { await apiFetch(`/inventory/purchase-orders/${po.id}/submit`, { method: 'POST' }); showToast('Submitted for approval.'); if (me) await refreshData(me, selectedOutletId, dateDays); }} className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white">Submit</button>
                          )}
                          {po.status === 'PENDING_APPROVAL' && (me?.user.role === 'TENANT_OWNER' || me?.user.role === 'RESTAURANT_MANAGER') && (
                            <button type="button" onClick={async () => { await apiFetch(`/inventory/purchase-orders/${po.id}/approve`, { method: 'POST' }); showToast('PO Approved.'); if (me) await refreshData(me, selectedOutletId, dateDays); }} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white">Approve</button>
                          )}
                          {po.status === 'APPROVED' && hasPerm('inventory:write') && (
                            <button type="button" onClick={async () => { await apiFetch(`/inventory/purchase-orders/${po.id}/send`, { method: 'POST' }); showToast('PO marked Sent.'); if (me) await refreshData(me, selectedOutletId, dateDays); }} className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white">Mark Sent</button>
                          )}
                          {['ORDERED', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(po.status) && hasPerm('inventory:write') && (
                            <button
                              type="button"
                              onClick={() => {
                                const init: Record<string, string> = {};
                                (po.items || []).forEach((it: any) => {
                                  init[it.id] = String(Math.max(0, Number(it.quantity) - Number(it.receivedQty || 0)));
                                });
                                setReceiveQtys(init);
                                setReceiveInvoiceNo('');
                                setReceivePoModal(po);
                              }}
                              className="rounded-lg bg-[var(--vm-accent)] px-3 py-1 font-semibold text-white"
                            >
                              Receive Goods
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* POS & BILLING (MODULE I) */}
          {activeTab === 'pos' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-4">
                <h2 className="text-sm font-bold">Counter POS — Select Items</h2>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {filteredMenu.filter((m) => m.isAvailable).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPosCart((p) => ({ ...p, [item.id]: { item, qty: (p[item.id]?.qty ?? 0) + 1 } }))}
                      className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-3 text-left hover:border-[var(--vm-accent)]"
                    >
                      <p className="text-xs font-bold">{item.name}</p>
                      <p className="font-mono-num text-xs text-[var(--vm-accent-text)]">₹{Number(item.price)}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <h2 className="text-sm font-bold">Active POS Cart</h2>
                  {Object.values(posCart).length === 0 ? (
                    <p className="text-xs text-[var(--vm-text-muted)]">Tap items on the left to build a counter order.</p>
                  ) : (
                    <div className="divide-y divide-[var(--vm-border)] text-xs">
                      {Object.values(posCart).map(({ item, qty }) => (
                        <div key={item.id} className="flex justify-between py-2">
                          <span>{qty}× {item.name}</span>
                          <span className="font-mono-num font-bold">₹{(Number(item.price) * qty).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="border-t border-[var(--vm-border)] pt-4 space-y-3">
                  <div className="flex justify-between text-sm font-bold">
                    <span>Subtotal</span>
                    <span className="font-mono-num">
                      ₹{Object.values(posCart).reduce((s, c) => s + Number(c.item.price) * c.qty, 0).toFixed(2)}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={posSubmitting || Object.keys(posCart).length === 0}
                    onClick={submitPosOrder}
                    className="w-full rounded-xl bg-[var(--vm-accent)] py-3 text-xs font-bold text-white disabled:opacity-40"
                  >
                    {posSubmitting ? 'Creating Order...' : 'Create POS Order & Send to Kitchen'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PAYMENTS & TRANSACTIONS (MODULE J) */}
          {activeTab === 'payments' && (
            <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--vm-border)] bg-[var(--vm-surface-elevated)] text-[var(--vm-text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Amount (₹)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vm-border)]">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 font-mono-num font-bold">{tx.bill?.order?.orderNumber || '—'}</td>
                      <td className="px-4 py-3">{tx.method}</td>
                      <td className="px-4 py-3">
                        {tx.isSimulated ? (
                          <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            SIMULATED
                          </span>
                        ) : (
                          'DIRECT'
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-num font-bold">₹{Number(tx.amount).toFixed(2)}</td>
                      <td className="px-4 py-3">{tx.status}</td>
                      <td className="px-4 py-3 font-mono-num text-[var(--vm-text-muted)]">
                        <div className="flex items-center gap-2">
                          <span>{tx.externalRef || '—'}</span>
                          {tx.bill?.order?.id && (
                            <button
                              type="button"
                              onClick={async () => {
                                const fullBill = await apiFetch<any>(`/billing/orders/${tx.bill.order.id}/bill`);
                                setInvoiceBill(fullBill);
                              }}
                              className="rounded-lg border border-[var(--vm-border)] px-2 py-1 text-[11px] font-semibold text-[var(--vm-text)] hover:bg-[var(--vm-bg)]"
                            >
                              View / Print Invoice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* CUSTOMERS (MODULE K) */}
          {activeTab === 'customers' && (
            <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5">
              <h2 className="text-sm font-bold mb-3">Guest &amp; Registered Customers</h2>
              {customers.length === 0 ? (
                <p className="text-xs text-[var(--vm-text-muted)]">No named customer profiles yet (anonymous QR dining requires zero signup).</p>
              ) : (
                <div className="divide-y divide-[var(--vm-border)] text-xs">
                  {customers.map((c) => (
                    <div key={c.id} className="flex justify-between py-2.5">
                      <div>
                        <p className="font-bold">{c.name || 'Guest'}</p>
                        <p className="text-[var(--vm-text-muted)]">{c.phone || 'No phone'} • {c.preferredLanguage}</p>
                      </div>
                      <span className="font-mono-num font-semibold">{c._count?.orders ?? 0} order(s)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VYAPAAR AI WORKSPACE (Persistent History + Fixed-Height Smart Scroll) */}
          {activeTab === 'vyapaar-ai' && (
            <div className="grid gap-4 lg:grid-cols-12 h-[calc(100vh-10.5rem)] min-h-[480px]">
              {/* History Sidebar */}
              <div className="lg:col-span-4 flex flex-col rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] overflow-hidden">
                <div className="p-3 border-b border-[var(--vm-border)] space-y-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <History className="h-3.5 w-3.5 text-[var(--vm-accent)]" /> Conversation History
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVyapaarSessionId(undefined);
                        setAiMessages([
                          {
                            role: 'ASSISTANT',
                            content: 'Started a new Vyapaar AI conversation. Ask about sales, orders, inventory, or say "Open orders".',
                          },
                        ]);
                      }}
                      className="rounded-lg bg-[var(--vm-accent)] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      + New Chat
                    </button>
                  </div>
                  <input
                    type="search"
                    placeholder="Search history..."
                    value={vyapaarHistorySearch}
                    onChange={(e) => setVyapaarHistorySearch(e.target.value)}
                    className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--vm-border)]">
                  {vyapaarSessions
                    .filter(
                      (s) =>
                        !vyapaarHistorySearch.trim() ||
                        s.title.toLowerCase().includes(vyapaarHistorySearch.toLowerCase()) ||
                        s.lastMessage.toLowerCase().includes(vyapaarHistorySearch.toLowerCase()),
                    )
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={async () => {
                          const detail = await apiFetch<any>(`/ai/vyapaar/sessions/${s.id}`);
                          setVyapaarSessionId(s.id);
                          setAiMessages(
                            (detail.messages || []).map((m: any) => ({
                              role: m.role,
                              content: m.content,
                              toolUsed: m.metadataJson?.toolUsed,
                            })),
                          );
                          setHasNewOffscreenMsg(false);
                        }}
                        className={`w-full text-left p-3 hover:bg-[var(--vm-bg)]/60 transition ${
                          vyapaarSessionId === s.id ? 'bg-[var(--vm-accent-soft)]' : ''
                        }`}
                      >
                        <p className="truncate text-xs font-bold">{s.title}</p>
                        <p className="truncate text-[11px] text-[var(--vm-text-muted)]">{s.lastMessage}</p>
                        <p className="mt-1 font-mono-num text-[10px] text-[var(--vm-text-muted)]">
                          {new Date(s.updatedAt).toLocaleString()}
                        </p>
                      </button>
                    ))}
                  {vyapaarSessions.length === 0 && (
                    <p className="p-4 text-center text-xs text-[var(--vm-text-muted)]">No saved conversations yet.</p>
                  )}
                </div>
              </div>

              {/* Chat Thread */}
              <div className="lg:col-span-8 flex flex-col rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] overflow-hidden relative">
                {/* Sticky Header */}
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vm-border)] bg-[var(--vm-surface)] px-4 py-3">
                  <div>
                    <p className="text-xs font-bold">
                      {vyapaarSessionId
                        ? vyapaarSessions.find((s) => s.id === vyapaarSessionId)?.title || 'Active Conversation'
                        : 'New Vyapaar AI Conversation'}
                    </p>
                    <p className="text-[10px] text-[var(--vm-text-muted)]">Voice &amp; text business assistant</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['Show today’s sales', 'Show low stock items', 'Open orders'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendVyapaarAi(q)}
                        className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--vm-accent-text)]"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Independent Message Scroll Area */}
                <div
                  ref={aiScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    setIsNearBottom(near);
                    if (near) setHasNewOffscreenMsg(false);
                  }}
                  className="flex-1 overflow-y-auto p-4 space-y-3"
                >
                  {aiMessages.map((m, idx) => (
                    <div key={idx} className={`flex flex-col ${m.role === 'USER' ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                          m.role === 'USER' ? 'bg-[var(--vm-accent)] text-white' : 'border border-[var(--vm-border)] bg-[var(--vm-bg)]'
                        }`}
                      >
                        <p>{m.content}</p>
                        {m.toolUsed && <p className="mt-1 font-mono-num text-[10px] opacity-70">Tool: {m.toolUsed}</p>}
                        {m.pendingAction && !m.confirmed && (
                          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-2">
                            <p className="font-bold">Confirm Write Operation</p>
                            <p>{m.pendingAction.summary}</p>
                            <button
                              type="button"
                              onClick={() => confirmVyapaarAction(m.pendingAction!.actionId, idx)}
                              className="rounded-lg bg-[var(--vm-accent)] px-3 py-1.5 font-semibold text-white"
                            >
                              Confirm &amp; Execute
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {hasNewOffscreenMsg && (
                  <button
                    type="button"
                    onClick={() => {
                      aiScrollRef.current?.scrollTo({ top: aiScrollRef.current.scrollHeight, behavior: 'smooth' });
                      setHasNewOffscreenMsg(false);
                    }}
                    className="absolute bottom-20 right-6 inline-flex items-center gap-1 rounded-full bg-[var(--vm-accent)] px-3 py-1.5 text-xs font-bold text-white shadow-lg"
                  >
                    <ArrowDown className="h-3.5 w-3.5" /> Jump to latest
                  </button>
                )}

                {/* Sticky Bottom Composer */}
                <div className="shrink-0 flex items-center gap-2 border-t border-[var(--vm-border)] bg-[var(--vm-surface)] p-3">
                  <button
                    type="button"
                    onClick={toggleGlobalVoice}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--vm-accent)] text-white"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendVyapaarAi()}
                    placeholder="Ask Vyapaar AI or speak naturally..."
                    className="flex-1 rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2 text-sm"
                  />
                  <button type="button" onClick={() => sendVyapaarAi()} className="rounded-xl bg-[var(--vm-accent)] px-4 py-2.5 text-xs font-bold text-white">
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* KDS (With Item-Level Unavailability Controls) */}
          {activeTab === 'kds' && (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {kdsTickets.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-10 text-center text-sm text-[var(--vm-text-muted)]">
                  No active kitchen tickets.
                </div>
              ) : (
                kdsTickets.map((ticket) => (
                  <div key={ticket.id} className="rounded-2xl border-2 border-[var(--vm-accent)] bg-[var(--vm-surface)] p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-lg font-extrabold">{ticket.order.orderNumber}</span>
                        <div className="flex items-center gap-1.5">
                          {ticket.order.resolutionState === 'NEEDS_CUSTOMER_ACTION' && (
                            <span className="rounded-lg bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                              AWAITING CUSTOMER
                            </span>
                          )}
                          <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-bold">{ticket.order.status}</span>
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-[var(--vm-accent-text)]">{ticket.order.table?.label ?? 'Counter'}</p>
                      <ul className="mt-3 space-y-2 border-t border-[var(--vm-border)] pt-3 text-sm font-bold">
                        {ticket.order.items.map((it: any) => (
                          <li key={it.id} className="flex items-center justify-between gap-2">
                            <span className={it.status && it.status !== 'ACTIVE' ? 'line-through text-[var(--vm-text-muted)]' : ''}>
                              {it.quantity}× {it.itemName}
                              {it.status && it.status !== 'ACTIVE' && (
                                <span className="ml-1.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                  {it.status}
                                </span>
                              )}
                            </span>
                            {(!it.status || it.status === 'ACTIVE') && hasPerm('kds:write') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUnavailModal({ orderId: ticket.order.id, item: it });
                                  setUnavailReason('Ingredient out of stock');
                                  setUnavailMsg('');
                                  setUnavailSuggestedIds([]);
                                }}
                                className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                              >
                                Mark Unavailable
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {ticket.order.status === 'PENDING' && (
                      <button type="button" onClick={() => advanceOrderStatus(ticket.order.id, 'ACCEPTED')} className="rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white">Accept</button>
                    )}
                    {ticket.order.status === 'ACCEPTED' && (
                      <button type="button" onClick={() => advanceOrderStatus(ticket.order.id, 'PREPARING')} className="rounded-xl bg-amber-600 py-3 text-sm font-bold text-white">Start Preparing</button>
                    )}
                    {ticket.order.status === 'PREPARING' && (
                      <button type="button" onClick={() => advanceOrderStatus(ticket.order.id, 'READY')} className="rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white">Mark Ready</button>
                    )}
                    {ticket.order.status === 'READY' && (
                      <button type="button" onClick={() => advanceOrderStatus(ticket.order.id, 'COMPLETED')} className="rounded-xl bg-slate-900 py-3 text-sm font-bold text-white">Complete</button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              {selectedOrderDetail && (
                <div className="rounded-2xl border border-[var(--vm-accent)] bg-[var(--vm-surface)] p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono-num text-base font-extrabold">{selectedOrderDetail.orderNumber}</p>
                      <p className="text-xs text-[var(--vm-text-muted)]">
                        {selectedOrderDetail.table?.label ?? 'Counter'} • {selectedOrderDetail.source} • {selectedOrderDetail.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderDetail(null)}
                      className="rounded-lg border border-[var(--vm-border)] px-3 py-1 text-xs font-semibold"
                    >
                      Close Detail
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--vm-border)] text-xs">
                    {selectedOrderDetail.items?.map((it: any) => (
                      <div key={it.id} className="flex justify-between py-1.5">
                        <span>{it.quantity}× {it.itemName}</span>
                        <span className="font-mono-num font-bold">₹{Number(it.lineTotal).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between border-t border-[var(--vm-border)] pt-2 text-sm font-bold">
                    <span>Total (incl. tax)</span>
                    <span className="font-mono-num">₹{Number(selectedOrderDetail.totalAmount).toFixed(2)}</span>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--vm-border)] bg-[var(--vm-surface-elevated)] text-[var(--vm-text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3">Table / Source</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Total (₹)</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vm-border)]">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} onClick={() => setSelectedOrderDetail(o)} className="cursor-pointer hover:bg-[var(--vm-bg)]/60">
                      <td className="px-4 py-3 font-mono-num font-bold">{o.orderNumber}</td>
                      <td className="px-4 py-3">{o.table?.label ?? 'Counter'} • {o.source}</td>
                      <td className="px-4 py-3">{o.items.map((it: any) => `${it.quantity}× ${it.itemName}`).join(', ')}</td>
                      <td className="px-4 py-3">{o.status}</td>
                      <td className="px-4 py-3 font-mono-num font-bold">₹{Number(o.totalAmount).toFixed(2)}</td>
                      <td className="px-4 py-3">{o.paymentStatus}</td>
                      <td className="px-4 py-3 space-x-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {hasPerm('pos:write') && o.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/billing/orders/${o.id}/bill`, { method: 'POST', body: JSON.stringify({}) });
                              const bill = await apiFetch<any>(`/billing/orders/${o.id}/bill`);
                              setInvoiceBill(bill);
                            }}
                            className="rounded-lg border border-[var(--vm-border)] px-2.5 py-1 font-semibold hover:bg-[var(--vm-bg)]"
                          >
                            Invoice
                          </button>
                        )}
                        {o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED' && hasPerm('payments:write') && (
                          <>
                            <button type="button" onClick={() => recordOrderPayment(o.id, Number(o.totalAmount), 'CASH')} className="rounded-lg bg-[var(--vm-accent)] px-2.5 py-1 font-semibold text-white">Cash</button>
                            <button type="button" onClick={() => recordOrderPayment(o.id, Number(o.totalAmount), 'UPI_SIMULATED')} className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-semibold">UPI (Sim)</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {/* TABLES & QR */}
          {activeTab === 'tables' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold">Table &amp; QR Management</h2>
                  <p className="text-xs text-[var(--vm-text-muted)]">Create tables, bulk-generate QRs, design printable tent cards, or create outlet-general / menu-only QRs.</p>
                </div>
                {tables.some((t) => t.qrUrl) && (
                  <button
                    type="button"
                    onClick={() =>
                      setQrDesignerItems(
                        tables
                          .filter((t) => t.qrUrl)
                          .map((t) => ({ id: t.id, label: t.label, code: t.code, qrUrl: t.qrUrl, floorSection: t.floorSection })),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-bold text-white"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print All Table QRs ({tables.filter((t) => t.qrUrl).length})
                  </button>
                )}
              </div>

              {hasPerm('settings:write') && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!selectedOutletId || !newTableForm.code || !newTableForm.label) return;
                      await apiFetch(`/outlets/${selectedOutletId}/tables`, {
                        method: 'POST',
                        body: JSON.stringify({
                          code: newTableForm.code,
                          label: newTableForm.label,
                          capacity: Number(newTableForm.capacity),
                          tableType: newTableForm.tableType,
                          floorSection: newTableForm.floorSection || undefined,
                          notes: newTableForm.notes || undefined,
                        }),
                      });
                      setNewTableForm({ code: '', label: '', capacity: '4', tableType: 'DINE_IN', floorSection: '', notes: '' });
                      showToast('Table & QR created.');
                      if (me) await refreshData(me, selectedOutletId, dateDays);
                    }}
                    className="grid gap-2.5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 sm:grid-cols-3"
                  >
                    <p className="sm:col-span-3 text-xs font-bold">Create Single Table &amp; QR</p>
                    <input required placeholder="Code (e.g. T11)" value={newTableForm.code} onChange={(e) => setNewTableForm((p) => ({ ...p, code: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input required placeholder="Label (e.g. Table 11)" value={newTableForm.label} onChange={(e) => setNewTableForm((p) => ({ ...p, label: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <input type="number" placeholder="Seats" value={newTableForm.capacity} onChange={(e) => setNewTableForm((p) => ({ ...p, capacity: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <select value={newTableForm.tableType} onChange={(e) => setNewTableForm((p) => ({ ...p, tableType: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs">
                      <option value="DINE_IN">Dine-In</option>
                      <option value="OUTDOOR">Outdoor</option>
                      <option value="VIP">VIP</option>
                      <option value="COUNTER">Counter</option>
                    </select>
                    <input placeholder="Floor / Section" value={newTableForm.floorSection} onChange={(e) => setNewTableForm((p) => ({ ...p, floorSection: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                    <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">+ Save &amp; Generate QR</button>
                  </form>

                  <div className="space-y-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!selectedOutletId) return;
                        await apiFetch(`/outlets/${selectedOutletId}/tables/bulk`, {
                          method: 'POST',
                          body: JSON.stringify({
                            prefix: bulkTableForm.prefix,
                            startNumber: Number(bulkTableForm.startNumber),
                            count: Number(bulkTableForm.count),
                            capacity: Number(bulkTableForm.capacity),
                            floorSection: bulkTableForm.floorSection || undefined,
                          }),
                        });
                        showToast('Bulk tables & QRs generated!');
                        if (me) await refreshData(me, selectedOutletId, dateDays);
                      }}
                      className="grid gap-2 sm:grid-cols-4"
                    >
                      <p className="sm:col-span-4 text-xs font-bold">Bulk Generate Tables</p>
                      <input placeholder="Prefix (T)" value={bulkTableForm.prefix} onChange={(e) => setBulkTableForm((p) => ({ ...p, prefix: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs" />
                      <input type="number" placeholder="Start #" value={bulkTableForm.startNumber} onChange={(e) => setBulkTableForm((p) => ({ ...p, startNumber: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs" />
                      <input type="number" placeholder="Count" value={bulkTableForm.count} onChange={(e) => setBulkTableForm((p) => ({ ...p, count: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs" />
                      <button type="submit" className="rounded-xl border border-[var(--vm-accent)] px-3 py-1.5 text-xs font-bold text-[var(--vm-accent-text)]">Bulk Create</button>
                    </form>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!selectedOutletId || !customQrForm.label.trim()) return;
                        await apiFetch(`/outlets/${selectedOutletId}/qrs`, {
                          method: 'POST',
                          body: JSON.stringify(customQrForm),
                        });
                        setCustomQrForm((p) => ({ ...p, label: '' }));
                        showToast('Outlet / Menu QR created!');
                        if (me) await refreshData(me, selectedOutletId, dateDays);
                      }}
                      className="grid gap-2 border-t border-[var(--vm-border)] pt-3 sm:grid-cols-3"
                    >
                      <select value={customQrForm.qrType} onChange={(e) => setCustomQrForm((p) => ({ ...p, qrType: e.target.value as any }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs">
                        <option value="OUTLET_GENERAL">Outlet General QR</option>
                        <option value="MENU_ONLY">Menu-Only QR</option>
                      </select>
                      <input required placeholder="QR Label (e.g. Entrance Standee)" value={customQrForm.label} onChange={(e) => setCustomQrForm((p) => ({ ...p, label: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2.5 py-1.5 text-xs" />
                      <button type="submit" className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white dark:bg-slate-700">+ Create Custom QR</button>
                    </form>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tables.map((t) => (
                  <div key={t.id} className={`rounded-2xl border bg-[var(--vm-surface)] p-5 space-y-3 ${t.isActive ? 'border-[var(--vm-border)]' : 'border-rose-500/40 opacity-75'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-bold">{t.label}</h3>
                        <p className="text-[11px] text-[var(--vm-text-muted)]">{t.tableType || 'DINE_IN'} • {t.capacity} seats {t.floorSection ? `• ${t.floorSection}` : ''}</p>
                      </div>
                      <span className="rounded bg-[var(--vm-surface-elevated)] px-2 py-0.5 font-mono-num text-xs">{t.code}</span>
                    </div>
                    <p className="truncate font-mono-num text-[11px] text-[var(--vm-text-muted)]">{t.qrUrl || 'No active QR'}</p>
                    <div className="flex flex-wrap gap-2">
                      {t.qrUrl && (
                        <>
                          <a href={t.qrUrl} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--vm-accent)] py-2 text-xs font-semibold text-white">
                            <ExternalLink className="h-3.5 w-3.5" /> Open QR
                          </a>
                          <button
                            type="button"
                            onClick={() => setQrDesignerItems([{ id: t.id, label: t.label, code: t.code, qrUrl: t.qrUrl, floorSection: t.floorSection }])}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--vm-border)] px-3 py-2 text-xs font-semibold"
                          >
                            <Printer className="h-3.5 w-3.5" /> Print / Download
                          </button>
                        </>
                      )}
                      {hasPerm('settings:write') && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/tables/${t.id}/qr/rotate`, { method: 'POST' });
                              showToast('QR rotated.');
                              if (me) await refreshData(me, selectedOutletId, dateDays);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--vm-border)] px-3 py-2 text-xs font-semibold"
                          >
                            <RotateCw className="h-3.5 w-3.5" /> Rotate
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/tables/${t.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ isActive: !t.isActive }),
                              });
                              showToast(t.isActive ? 'Table deactivated.' : 'Table activated.');
                              if (me) await refreshData(me, selectedOutletId, dateDays);
                            }}
                            className="rounded-xl border border-rose-500/30 px-2.5 py-2 text-[11px] font-semibold text-rose-600"
                          >
                            {t.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {outletQrs.filter((q) => !q.tableId && q.isActive).length > 0 && (
                <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 space-y-3">
                  <h3 className="text-xs font-bold">Outlet &amp; Menu-Only QR Codes</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {outletQrs
                      .filter((q) => !q.tableId && q.isActive)
                      .map((q) => (
                        <div key={q.id} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-3 space-y-2 text-xs">
                          <div className="flex justify-between font-bold">
                            <span>{q.label}</span>
                            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px]">{q.qrType}</span>
                          </div>
                          <div className="flex gap-2">
                            <a href={q.qrUrl} target="_blank" rel="noreferrer" className="flex-1 rounded-lg bg-[var(--vm-accent)] py-1.5 text-center font-semibold text-white">Open</a>
                            <button
                              type="button"
                              onClick={() => setQrDesignerItems([{ id: q.id, label: q.label || q.qrType, code: q.qrType, qrUrl: q.qrUrl }])}
                              className="rounded-lg border border-[var(--vm-border)] px-2.5 py-1.5 font-semibold"
                            >
                              Print
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/qrs/${q.id}/revoke`, { method: 'POST' });
                                showToast('QR revoked.');
                                if (me) await refreshData(me, selectedOutletId, dateDays);
                              }}
                              className="rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-rose-600"
                            >
                              Revoke
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MENU */}
          {activeTab === 'menu' && (
            <div className="space-y-4">
              {hasPerm('menu:write') && (
                <div className="flex justify-end">
                  <button type="button" onClick={() => setShowAddMenu((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">
                    <Plus className="h-4 w-4" /> Add Menu Item
                  </button>
                </div>
              )}
              {showAddMenu && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch('/menu/items', {
                      method: 'POST',
                      body: JSON.stringify({
                        categoryId: newItemForm.categoryId || menuCategories[0]?.id,
                        name: newItemForm.name,
                        price: Number(newItemForm.price),
                        isVeg: newItemForm.isVeg,
                        spiceLevel: newItemForm.spiceLevel,
                      }),
                    });
                    setShowAddMenu(false);
                    setNewItemForm({ name: '', price: '', categoryId: '', isVeg: true, spiceLevel: 'MEDIUM' });
                    if (me) await refreshData(me, selectedOutletId, dateDays);
                  }}
                  className="grid gap-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 sm:grid-cols-5"
                >
                  <input required placeholder="Dish name" value={newItemForm.name} onChange={(e) => setNewItemForm((p) => ({ ...p, name: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <input required type="number" placeholder="Price ₹" value={newItemForm.price} onChange={(e) => setNewItemForm((p) => ({ ...p, price: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <select value={newItemForm.categoryId || menuCategories[0]?.id || ''} onChange={(e) => setNewItemForm((p) => ({ ...p, categoryId: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs">
                    {menuCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <select value={newItemForm.spiceLevel} onChange={(e) => setNewItemForm((p) => ({ ...p, spiceLevel: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs">
                    <option value="MILD">Mild</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="SPICY">Spicy</option>
                  </select>
                  <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">Save</button>
                </form>
              )}
              <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--vm-border)] bg-[var(--vm-surface-elevated)] text-[var(--vm-text-muted)]">
                    <tr><th className="px-4 py-3">Dish</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--vm-border)]">
                    {filteredMenu.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-semibold">{item.name}</td>
                        <td className="px-4 py-3">{item.category?.name}</td>
                        <td className="px-4 py-3 font-mono-num font-bold">₹{Number(item.price).toFixed(2)}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={!hasPerm('menu:write')}
                            onClick={async () => {
                              await apiFetch(`/menu/items/${item.id}/availability`, { method: 'PATCH', body: JSON.stringify({ isAvailable: !item.isAvailable }) });
                              if (me) await refreshData(me, selectedOutletId, dateDays);
                            }}
                            className={`rounded-full px-3 py-1 font-semibold ${item.isAvailable ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-600'}`}
                          >
                            {item.isAvailable ? 'Available' : 'Sold Out'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INVENTORY */}
          {activeTab === 'inventory' && (
            <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--vm-border)] bg-[var(--vm-surface-elevated)] text-[var(--vm-text-muted)]">
                  <tr><th className="px-4 py-3">Ingredient</th><th className="px-4 py-3">On Hand</th><th className="px-4 py-3">Reserved</th><th className="px-4 py-3">Available</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Restock</th></tr>
                </thead>
                <tbody className="divide-y divide-[var(--vm-border)]">
                  {filteredIngredients.map((ing) => (
                    <tr key={ing.id}>
                      <td className="px-4 py-3 font-semibold">{ing.name}</td>
                      <td className="px-4 py-3 font-mono-num">{ing.onHandQty} {ing.unit}</td>
                      <td className="px-4 py-3 font-mono-num text-amber-600">{ing.reservedQty} {ing.unit}</td>
                      <td className="px-4 py-3 font-mono-num font-bold">{ing.availableQty} {ing.unit}</td>
                      <td className="px-4 py-3">{ing.isLowStock ? <span className="text-rose-600 font-bold">Low Stock</span> : 'OK'}</td>
                      <td className="px-4 py-3">
                        {hasPerm('inventory:write') && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/inventory/ingredients/${ing.id}/adjust`, { method: 'POST', body: JSON.stringify({ delta: 1000, movementType: 'PURCHASE', reason: 'Dashboard restock' }) });
                              if (me) await refreshData(me, selectedOutletId, dateDays);
                            }}
                            className="rounded-lg border border-[var(--vm-accent)] bg-[var(--vm-accent-soft)] px-2.5 py-1 font-semibold"
                          >
                            +1000 {ing.unit}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* EXPENSES & REPORTS */}
          {(activeTab === 'expenses' || activeTab === 'reports') && (
            <div className="space-y-6 vm-print-container">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 vm-no-print">
                <div>
                  <h2 className="text-sm font-bold">{activeTab === 'expenses' ? 'Expense Register & Exports' : 'Orders & Sales Reports'}</h2>
                  <p className="text-xs text-[var(--vm-text-secondary)]">Filtered PostgreSQL records • CSV &amp; branded PDF totals match 100%.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeTab === 'expenses' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const params = new URLSearchParams();
                          if (selectedOutletId) params.set('outletId', selectedOutletId);
                          if (expFilters.from) params.set('from', expFilters.from);
                          if (expFilters.to) params.set('to', expFilters.to);
                          if (expFilters.search) params.set('search', expFilters.search);
                          const token = getAccessToken();
                          const res = await fetch(`${API_URL}/expenses/export.csv?${params.toString()}`, {
                            headers: token ? { Authorization: `Bearer ${token}` } : {},
                            credentials: 'include',
                          });
                          if (!res.ok) {
                            showToast('Failed to export expenses CSV.');
                            return;
                          }
                          const blob = await res.blob();
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `VyapaarMitra_Expenses_${new Date().toISOString().slice(0, 10)}.csv`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <Download className="h-4 w-4" /> Export Expenses CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vm-border)] px-4 py-2 text-xs font-semibold"
                      >
                        <Printer className="h-4 w-4" /> Branded PDF
                      </button>
                    </>
                  )}
                  {activeTab === 'reports' && (
                    <a href={`${API_URL}/reports/export.csv`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">
                      <Download className="h-4 w-4" /> Export Sales CSV
                    </a>
                  )}
                </div>
              </div>

              {activeTab === 'expenses' && (
                <div className="grid gap-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-4 sm:grid-cols-3 vm-no-print">
                  <input type="date" value={expFilters.from} onChange={(e) => setExpFilters((p) => ({ ...p, from: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <input type="date" value={expFilters.to} onChange={(e) => setExpFilters((p) => ({ ...p, to: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <input placeholder="Filter description or ref..." value={expFilters.search} onChange={(e) => setExpFilters((p) => ({ ...p, search: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                </div>
              )}

              {activeTab === 'expenses' && hasPerm('expenses:write') && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch('/expenses', {
                      method: 'POST',
                      body: JSON.stringify({ outletId: selectedOutletId, categoryName: expForm.categoryName, amount: Number(expForm.amount), description: expForm.description }),
                    });
                    setExpForm({ categoryName: 'Raw Ingredients', amount: '', description: '' });
                    if (me) await refreshData(me, selectedOutletId, dateDays);
                  }}
                  className="grid gap-3 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 sm:grid-cols-4 vm-no-print"
                >
                  <input value={expForm.categoryName} onChange={(e) => setExpForm((p) => ({ ...p, categoryName: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <input required type="number" placeholder="Amount ₹" value={expForm.amount} onChange={(e) => setExpForm((p) => ({ ...p, amount: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <input required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm((p) => ({ ...p, description: e.target.value }))} className="rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">+ Record Expense</button>
                </form>
              )}

              {(() => {
                const filteredExp = expenses.filter((ex) => {
                  const d = new Date(ex.expenseDate).toISOString().slice(0, 10);
                  if (expFilters.from && d < expFilters.from) return false;
                  if (expFilters.to && d > expFilters.to) return false;
                  if (expFilters.search && !`${ex.description} ${ex.category?.name} ${ex.reference || ''}`.toLowerCase().includes(expFilters.search.toLowerCase())) return false;
                  return true;
                });
                const totalExp = filteredExp.reduce((s, e) => s + Number(e.amount), 0);
                return (
                  <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-3 text-xs">
                    <div className="flex items-center justify-between border-b border-[var(--vm-border)] pb-3">
                      <div>
                        <p className="text-sm font-extrabold">{me.tenant.name} — Expense Report</p>
                        <p className="text-[11px] text-[var(--vm-text-muted)]">Your Business. Your Language. Your AI Partner. • {filteredExp.length} record(s)</p>
                      </div>
                      <p className="font-mono-num text-sm font-extrabold text-rose-600">Total: ₹{totalExp.toFixed(2)}</p>
                    </div>
                    <div className="divide-y divide-[var(--vm-border)]">
                      {filteredExp.map((ex) => (
                        <div key={ex.id} className="flex justify-between py-2.5">
                          <span>{new Date(ex.expenseDate).toLocaleDateString()} • {ex.description} ({ex.category?.name})</span>
                          <span className="font-mono-num font-bold text-rose-600">-₹{Number(ex.amount).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* STAFF */}
          {activeTab === 'staff' && (
            <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 divide-y divide-[var(--vm-border)] text-xs">
              {staff.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-bold">{s.user?.fullName}</p>
                    <p className="text-[var(--vm-text-muted)]">{s.user?.email}</p>
                  </div>
                  <span className="rounded-full bg-[var(--vm-surface-elevated)] px-2.5 py-0.5 font-semibold">{s.role}</span>
                </div>
              ))}
            </div>
          )}

          {/* INTEGRATIONS */}
          {activeTab === 'integrations' && (
            <div className="grid gap-4 md:grid-cols-2">
              {integrations.map((integ) => (
                <div key={integ.id} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-2">
                  <div className="flex justify-between">
                    <h3 className="font-bold">{integ.provider}</h3>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-[10px] font-bold">{integ.status}</span>
                  </div>
                  <p className="text-xs text-[var(--vm-text-secondary)]">{(integ.configJson as any)?.note}</p>
                </div>
              ))}
            </div>
          )}

          {/* SETTINGS & AUDIT (MODULE Q) */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/tenants/settings', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      defaultTaxRatePercent: Number(settingsForm.defaultTaxRatePercent),
                      gstin: settingsForm.gstin || undefined,
                      fssaiLicense: settingsForm.fssaiLicense || undefined,
                    }),
                  });
                  showToast('Business settings saved.');
                }}
                className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-4 max-w-xl"
              >
                <h2 className="text-sm font-bold">Tax, GSTIN &amp; FSSAI Settings</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold">Default Tax %</label>
                    <input value={settingsForm.defaultTaxRatePercent} onChange={(e) => setSettingsForm((p) => ({ ...p, defaultTaxRatePercent: e.target.value }))} className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold">GSTIN</label>
                    <input value={settingsForm.gstin} onChange={(e) => setSettingsForm((p) => ({ ...p, gstin: e.target.value }))} className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold">FSSAI License</label>
                    <input value={settingsForm.fssaiLicense} onChange={(e) => setSettingsForm((p) => ({ ...p, fssaiLicense: e.target.value }))} className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2 text-xs" />
                  </div>
                </div>
                {hasPerm('settings:write') && (
                  <button type="submit" className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-semibold text-white">Save Settings</button>
                )}
              </form>

              <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5">
                <h2 className="text-sm font-bold mb-3">Security &amp; Operational Audit Logs</h2>
                <div className="divide-y divide-[var(--vm-border)] text-xs">
                  {auditLogs.slice(0, 12).map((log) => (
                    <div key={log.id} className="flex justify-between py-2">
                      <span><strong className="font-mono-num">{log.action}</strong> • {log.entityType}</span>
                      <span className="font-mono-num text-[var(--vm-text-muted)]">{new Date(log.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* QR Print Designer Modal */}
      <QrPrintDesignerModal
        open={Boolean(qrDesignerItems)}
        onClose={() => setQrDesignerItems(null)}
        restaurantName={me.tenant.name}
        outletName={me.tenant.restaurants?.[0]?.outlets?.find((o) => o.id === selectedOutletId)?.name || 'Main Outlet'}
        items={qrDesignerItems || []}
      />

      {/* Invoice Preview & Print Modal */}
      <InvoicePreviewModal bill={invoiceBill} onClose={() => setInvoiceBill(null)} />

      {/* Kitchen Item Unavailable Modal */}
      {unavailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-extrabold">Mark Unavailable: {unavailModal.item.itemName}</h3>
            <div className="space-y-2 text-xs">
              <label className="font-semibold">Reason</label>
              <select value={unavailReason} onChange={(e) => setUnavailReason(e.target.value)} className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2">
                <option value="Ingredient out of stock">Ingredient out of stock</option>
                <option value="Item temporarily unavailable">Item temporarily unavailable</option>
                <option value="Equipment issue">Equipment issue</option>
                <option value="Preparation issue">Preparation issue</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="space-y-2 text-xs">
              <label className="font-semibold">Suggest Replacement Dishes (available)</label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {menuItems
                  .filter((m) => m.isAvailable && m.id !== unavailModal.item.menuItemId)
                  .slice(0, 8)
                  .map((m) => {
                    const selected = unavailSuggestedIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setUnavailSuggestedIds((p) => (selected ? p.filter((x) => x !== m.id) : [...p, m.id]))
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                          selected ? 'bg-[var(--vm-accent)] text-white border-[var(--vm-accent)]' : 'border-[var(--vm-border)]'
                        }`}
                      >
                        {m.name} (₹{Number(m.price)})
                      </button>
                    );
                  })}
              </div>
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-semibold">Custom Message to Customer (optional)</label>
              <textarea
                rows={2}
                placeholder={`Sorry! ${unavailModal.item.itemName} is currently unavailable.`}
                value={unavailMsg}
                onChange={(e) => setUnavailMsg(e.target.value)}
                className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setUnavailModal(null)} className="rounded-xl border border-[var(--vm-border)] px-4 py-2 text-xs font-semibold">
                Return to Order
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/orders/${unavailModal.orderId}/items/${unavailModal.item.id}/unavailable`, {
                    method: 'POST',
                    body: JSON.stringify({
                      reason: unavailReason,
                      customMessage: unavailMsg || undefined,
                      suggestedItemIds: unavailSuggestedIds,
                    }),
                  });
                  setUnavailModal(null);
                  showToast('Customer notified of item unavailability.');
                  if (me) await refreshData(me, selectedOutletId, dateDays);
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
              >
                Send to Customer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receive Purchase Order Modal (Supports Partial Deliveries) */}
      {receivePoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 space-y-4 shadow-2xl text-xs">
            <h3 className="text-base font-extrabold">Receive Goods — {receivePoModal.poNumber}</h3>
            <input
              placeholder="Supplier Invoice # (optional)"
              value={receiveInvoiceNo}
              onChange={(e) => setReceiveInvoiceNo(e.target.value)}
              className="w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-2"
            />
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {(receivePoModal.items || []).map((it: any) => (
                <div key={it.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--vm-border)] p-2.5">
                  <div>
                    <p className="font-bold">{it.ingredient?.name}</p>
                    <p className="text-[11px] text-[var(--vm-text-muted)]">
                      Ordered: {it.quantity} {it.ingredient?.unit} • Already received: {Number(it.receivedQty || 0)}
                    </p>
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    value={receiveQtys[it.id] ?? '0'}
                    onChange={(e) => setReceiveQtys((p) => ({ ...p, [it.id]: e.target.value }))}
                    className="w-20 rounded-lg border border-[var(--vm-border)] bg-[var(--vm-bg)] px-2 py-1 text-right font-mono-num"
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setReceivePoModal(null)} className="rounded-xl border border-[var(--vm-border)] px-4 py-2 font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/inventory/purchase-orders/${receivePoModal.id}/receive`, {
                    method: 'POST',
                    body: JSON.stringify({
                      invoiceNumber: receiveInvoiceNo || undefined,
                      items: Object.entries(receiveQtys).map(([itemId, val]) => ({ itemId, receivedQty: Number(val || 0) })),
                    }),
                  });
                  setReceivePoModal(null);
                  showToast('Inventory updated for received quantities.');
                  if (me) await refreshData(me, selectedOutletId, dateDays);
                }}
                className="rounded-xl bg-[var(--vm-accent)] px-4 py-2 font-bold text-white"
              >
                Confirm Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
