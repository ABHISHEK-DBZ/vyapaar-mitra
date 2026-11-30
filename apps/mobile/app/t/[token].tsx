import { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

interface MenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
}

export default function MobileTableOrderScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState('');
  const [outletName, setOutletName] = useState('');
  const [tableLabel, setTableLabel] = useState('');
  const [items, setItems] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<Record<string, { item: MenuItem; qty: number }>>({});
  const [mitraInput, setMitraInput] = useState('');
  const [mitraReply, setMitraReply] = useState<string | null>(null);
  const [detectedLang, setDetectedLang] = useState<string>('Auto-Detect');
  const [orderConfirmation, setOrderConfirmation] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/qr/resolve/${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'en-IN' }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Invalid QR');
        setSessionToken(json.data.sessionToken);
        setRestaurantName(json.data.restaurant.name);
        setOutletName(json.data.outlet.name);
        setTableLabel(json.data.table.label);

        const menuRes = await fetch(`${API_URL}/guest/menu`, {
          headers: { 'X-Guest-Session': json.data.sessionToken },
        });
        const menuJson = await menuRes.json();
        if (menuJson.success) {
          const flat = menuJson.data.categories.flatMap((c: { items: MenuItem[] }) => c.items);
          setItems(flat);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unable to load table');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const addItem = (item: MenuItem, qty = 1) => {
    if (!item.isAvailable) return;
    setCart((prev) => ({
      ...prev,
      [item.id]: { item, qty: (prev[item.id]?.qty ?? 0) + qty },
    }));
  };

  const askMitra = async () => {
    if (!sessionToken || !mitraInput.trim()) return;
    const res = await fetch(`${API_URL}/guest/mitra/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Session': sessionToken },
      body: JSON.stringify({ message: mitraInput.trim(), language: 'en-IN', autoDetectLanguage: true, cart: [] }),
    });
    const json = await res.json();
    if (json.success) {
      const lang = json.data.detectedLanguage || 'en-IN';
      setDetectedLang(`${lang} (${json.data.languageConfidence || 'HIGH'})`);
      setMitraReply(json.data.reply);
      Speech.speak(json.data.reply, { language: lang });
      for (const u of json.data.cartUpdates ?? []) {
        const found = items.find((i) => i.id === u.menuItemId);
        if (found) addItem(found, u.quantity);
      }
      setMitraInput('');
    }
  };

  const placeOrder = async () => {
    if (!sessionToken) return;
    const cartEntries = Object.values(cart);
    if (cartEntries.length === 0) return;
    const res = await fetch(`${API_URL}/guest/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Session': sessionToken,
        'Idempotency-Key': `mobile-${Date.now()}`,
      },
      body: JSON.stringify({
        items: cartEntries.map((c) => ({ menuItemId: c.item.id, quantity: c.qty })),
        source: 'MITRA_APP',
        language: 'en-IN',
      }),
    });
    const json = await res.json();
    if (json.success) {
      setOrderConfirmation(`Order ${json.data.orderNumber} sent to kitchen (₹${Number(json.data.totalAmount).toFixed(2)})`);
      setCart({});
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#059669" />
      </View>
    );
  }
  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  const cartTotal = Object.values(cart).reduce((s, c) => s + c.item.price * c.qty, 0);

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.greeting}>Hey there! 👋 Welcome to</Text>
      <Text style={styles.heading}>{restaurantName}</Text>
      <Text style={styles.subheading}>
        {outletName} • {tableLabel} • {detectedLang}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Talk / Type to Mitra AI</Text>
        <TextInput
          value={mitraInput}
          onChangeText={setMitraInput}
          placeholder='e.g. "Mujhe kuch spicy vegetarian khana hai"'
          style={styles.input}
        />
        <TouchableOpacity style={styles.primaryBtn} onPress={askMitra}>
          <Text style={styles.btnText}>Send to Mitra AI</Text>
        </TouchableOpacity>
        {mitraReply && <Text style={styles.reply}>{mitraReply}</Text>}
      </View>

      {orderConfirmation && (
        <View style={styles.successBox}>
          <Text style={styles.successText}>{orderConfirmation}</Text>
        </View>
      )}

      <Text style={styles.sectionTitle}>Live Menu</Text>
      {items.slice(0, 12).map((item) => (
        <View key={item.id} style={styles.menuRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.itemName}>{item.name}</Text>
            <Text style={styles.itemPrice}>₹{item.price}</Text>
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={() => addItem(item, 1)}>
            <Text style={styles.addBtnText}>+ Add ({cart[item.id]?.qty ?? 0})</Text>
          </TouchableOpacity>
        </View>
      ))}

      {cartTotal > 0 && (
        <TouchableOpacity style={styles.confirmBtn} onPress={placeOrder}>
          <Text style={styles.btnText}>Confirm &amp; Place Order • ₹{cartTotal}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#F1F8F4' },
  errorText: { color: '#DC2626', fontSize: 15, fontWeight: '600' },
  scroll: { padding: 18, gap: 12, backgroundColor: '#F1F8F4' },
  greeting: { fontSize: 13, fontWeight: '700', color: '#059669' },
  heading: { fontSize: 24, fontWeight: '800', color: '#111827' },
  subheading: { fontSize: 12, color: '#065F46', fontWeight: '600' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#D7E8DE', gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#111827' },
  input: { borderWidth: 1, borderColor: '#D7E8DE', borderRadius: 12, padding: 12, fontSize: 14, backgroundColor: '#F1F8F4' },
  primaryBtn: { backgroundColor: '#059669', padding: 14, borderRadius: 14, alignItems: 'center' },
  confirmBtn: { backgroundColor: '#111827', padding: 16, borderRadius: 16, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  reply: { fontSize: 13, color: '#374151', lineHeight: 20 },
  successBox: { backgroundColor: '#DCFCE7', borderColor: '#059669', borderWidth: 1, padding: 12, borderRadius: 14 },
  successText: { color: '#065F46', fontWeight: '700', fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginTop: 6 },
  menuRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FFFFFF', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#D7E8DE' },
  itemName: { fontSize: 14, fontWeight: '700', color: '#111827' },
  itemPrice: { fontSize: 13, color: '#4B5563', marginTop: 2 },
  addBtn: { backgroundColor: '#DCFCE7', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  addBtnText: { color: '#065F46', fontWeight: '700', fontSize: 12 },
});
