import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function MobileRootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerTintColor: '#047857', contentStyle: { backgroundColor: '#F8F6F1' } }}>
        <Stack.Screen name="index" options={{ title: 'Mitra AI — Scan Table QR' }} />
        <Stack.Screen name="t/[token]" options={{ title: 'Table Ordering' }} />
      </Stack>
    </>
  );
}
