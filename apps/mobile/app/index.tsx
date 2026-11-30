import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';

export default function MobileHomeScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [manualToken, setManualToken] = useState('sg-mumbai-table-07-demo-qr-token');

  const handleBarcode = ({ data }: { data: string }) => {
    setScanning(false);
    const match = data.match(/\/t\/([^/?#]+)/);
    const token = match ? match[1] : data.trim();
    if (token) {
      router.push(`/t/${encodeURIComponent(token)}`);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.badge}>MITRA AI • NATIVE MOBILE</Text>
      <Text style={styles.title}>Order in your language.</Text>
      <Text style={styles.subtitle}>
        Scan any VyapaarMitra restaurant table QR code to open the live menu, talk to Mitra AI, and track your order in real time.
      </Text>

      {scanning ? (
        <View style={styles.cameraBox}>
          <CameraView
            style={StyleSheet.absoluteFillObject}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcode}
          />
          <TouchableOpacity style={styles.cancelScan} onPress={() => setScanning(false)}>
            <Text style={styles.cancelScanText}>Cancel Scan</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={async () => {
            if (!permission?.granted) {
              const res = await requestPermission();
              if (!res.granted) return;
            }
            setScanning(true);
          }}
        >
          <Text style={styles.primaryBtnText}>Scan Restaurant Table QR</Text>
        </TouchableOpacity>
      )}

      <View style={styles.demoCard}>
        <Text style={styles.demoTitle}>Demo Restaurant — Spice Garden (Table 07)</Text>
        <TextInput
          value={manualToken}
          onChangeText={setManualToken}
          style={styles.input}
          placeholder="QR table token"
        />
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => router.push(`/t/${encodeURIComponent(manualToken.trim())}`)}
        >
          <Text style={styles.secondaryBtnText}>Open Table 07 Demo</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: 'center', gap: 14 },
  badge: { fontSize: 11, fontWeight: '700', color: '#059669', letterSpacing: 1 },
  title: { fontSize: 28, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 14, color: '#475569', lineHeight: 20 },
  cameraBox: { height: 260, borderRadius: 16, overflow: 'hidden', position: 'relative' },
  cancelScan: { position: 'absolute', bottom: 12, alignSelf: 'center', backgroundColor: '#0F172A', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  cancelScanText: { color: '#FFFFFF', fontWeight: '600', fontSize: 12 },
  primaryBtn: { backgroundColor: '#059669', padding: 16, borderRadius: 14, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  demoCard: { backgroundColor: '#FFFFFF', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 10, marginTop: 12 },
  demoTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, fontSize: 13, color: '#0F172A' },
  secondaryBtn: { backgroundColor: '#0F172A', padding: 12, borderRadius: 10, alignItems: 'center' },
  secondaryBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
});
