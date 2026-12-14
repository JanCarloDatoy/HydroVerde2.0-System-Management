import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../lib/theme';

export default function ContactSupport() {
  const router = useRouter();

  const openEmail = () => Linking.openURL('mailto:support@hydroverde.com?subject=HydroVerde%20Support');

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>Contact support</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.hero}>
          <Ionicons name="chatbubble-ellipses" size={34} color="#fff" />
          <Text style={styles.heroTitle}>How can we help?</Text>
          <Text style={styles.heroText}>Send us details about your account, sensor, or device issue.</Text>
        </View>
        <Text style={styles.sectionTitle}>Support options</Text>
        <Pressable onPress={openEmail} style={styles.option}>
          <View style={styles.optionIcon}>
            <Ionicons name="mail-outline" size={22} color={colors.leaf} />
          </View>
          <View style={styles.optionCopy}>
            <Text style={styles.optionTitle}>Email support</Text>
            <Text style={styles.optionDetail}>support@hydroverde.com</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Pressable>
        <View style={styles.tipCard}>
          <Ionicons name="information-circle-outline" size={21} color={colors.leaf} />
          <Text style={styles.tipText}>Include the device ID, time of the issue, and a screenshot when possible.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  iconButton: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.mist, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink },
  placeholder: { width: 40 },
  hero: { backgroundColor: colors.leaf, borderRadius: 18, alignItems: 'center', paddingVertical: 24, paddingHorizontal: 20, marginBottom: 24 },
  heroTitle: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 10 },
  heroText: { color: '#EAF6ED', fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  option: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.mist, borderRadius: 16, padding: 14, marginBottom: 12 },
  optionIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  optionCopy: { flex: 1 },
  optionTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  optionDetail: { fontSize: 13, color: colors.muted, marginTop: 3 },
  tipCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#EEF7F0', borderRadius: 14, padding: 14 },
  tipText: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 18 },
});
