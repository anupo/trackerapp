import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { parseTracking } from '../src/parseTracking';
import { colors } from '../src/theme';

export default function Scan() {
  const router = useRouter();
  const [perm, requestPerm] = useCameraPermissions();
  const [hint, setHint] = useState('Point at the barcode on the shipping label');
  const done = useRef(false);

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: colors.bg }}>
        <Text style={{ textAlign: 'center', color: colors.text, marginBottom: 16 }}>Camera access is needed to scan labels.</Text>
        <Pressable onPress={requestPerm} style={{ backgroundColor: colors.primary, padding: 14, borderRadius: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={{ flex: 1 }}
        barcodeScannerSettings={{ barcodeTypes: ['code128', 'code39', 'qr', 'pdf417', 'datamatrix', 'interleaved2of5'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return;
          const n = parseTracking(data);
          if (!n) return setHint('Barcode found, but it is not a tracking number. Try another one.');
          done.current = true;
          router.replace({ pathname: '/', params: { number: n } });
        }}
      />
      <View style={{ position: 'absolute', top: 70, left: 0, right: 0, alignItems: 'center' }}>
        <Text style={{ color: '#fff', backgroundColor: 'rgba(0,0,0,0.6)', padding: 10, borderRadius: 10, overflow: 'hidden' }}>{hint}</Text>
      </View>
    </View>
  );
}
