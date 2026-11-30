import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function AddFoodMenu({ visible, onClose, onSearch, onBarcode, onPhoto }: {
  visible: boolean; onClose: () => void; onSearch: () => void; onBarcode: () => void; onPhoto: () => void;
}) {
  const { palette } = useAppTheme();
  const options: { icon: IconName; title: string; subtitle: string; action: () => void; forthcoming?: boolean }[] = [
    { icon: 'search-outline', title: 'Suchen & manuell eingeben', subtitle: 'Bereits gespeicherte Lebensmittel oder eigene Angaben', action: onSearch },
    { icon: 'barcode-outline', title: 'Barcode scannen', subtitle: 'Kamera · EAN & UPC · Open Food Facts', action: onBarcode },
    { icon: 'camera-outline', title: 'Foto aufnehmen', subtitle: 'KI-gestützte Nährwertschätzung · Claude Vision', action: onPhoto },
  ];
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityLabel="Menü schließen" onPress={onClose}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#000000A8' }} />
      <View style={{ backgroundColor: palette.surface, paddingTop: 15, paddingHorizontal: 22, paddingBottom: 38,
        borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, borderColor: palette.border }}>
        <View style={{ width: 42, height: 5, borderRadius: 4, backgroundColor: palette.border, alignSelf: 'center', marginBottom: 22 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
          <View>
            <Text style={{ color: palette.text, fontSize: 23, fontWeight: '800', letterSpacing: -0.7 }}>Lebensmittel erfassen</Text>
            <Text style={{ color: palette.muted, marginTop: 5 }}>Wähle deine Erfassungsmethode</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={onClose} hitSlop={12}>
            <Ionicons name="close-circle" color={palette.subtle} size={29} />
          </Pressable>
        </View>
        {options.map(option => <Pressable key={option.title} accessibilityRole="button" onPress={option.action}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: pressed ? palette.surface2 : palette.background,
            borderRadius: 18, borderWidth: 1, borderColor: palette.border, padding: 15, marginBottom: 11 })}>
          <View style={{ width: 48, height: 48, borderRadius: 15, backgroundColor: palette.primarySoft, justifyContent: 'center', alignItems: 'center' }}>
            <Ionicons name={option.icon} size={23} color={palette.primary === '#2563EB' ? '#75A5FF' : palette.primary} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>{option.title}</Text>
            <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 17 }}>{option.subtitle}</Text>
          </View>
          <Ionicons name={option.forthcoming ? 'time-outline' : 'chevron-forward'} size={18} color={palette.subtle} />
        </Pressable>)}
        <Text style={{ color: palette.subtle, fontSize: 12, textAlign: 'center', marginTop: 7 }}>Einträge werden erst nach deiner Bestätigung gespeichert.</Text>
      </View>
    </View>
  </Modal>;
}
