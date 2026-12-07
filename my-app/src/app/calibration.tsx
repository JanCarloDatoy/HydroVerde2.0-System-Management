import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../lib/AuthContext';
import { colors } from '../lib/theme';

type LettuceProfile =
  | 'romaine'
  | 'batavia'
  | 'butterhead'
  | 'crisphead'
  | 'looseleaf'
  | 'oakleaf'
  | 'lollo'
  | 'other';

const profiles: {
  id: LettuceProfile;
  name: string;
  description: string;
  phRange: string;
  waterTemperatureRange: string;
}[] = [
  {
    id: 'romaine',
    name: 'Romaine / Cos',
    description: 'Examples: Parris Island, Little Gem',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'batavia',
    name: 'Batavia / Summercrisp',
    description: 'Examples: Olmetie, Nevada',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'butterhead',
    name: 'Butterhead / Bibb',
    description: 'Examples: Buttercrunch, Bibb, Boston',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'crisphead',
    name: 'Crisphead / Iceberg',
    description: 'Examples: Great Lakes, Ithaca',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'looseleaf',
    name: 'Looseleaf (green or red)',
    description: 'Examples: Black Seeded Simpson, Red Sails',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'oakleaf',
    name: 'Oakleaf (green or red)',
    description: 'Green Oakleaf and Red Oakleaf types',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'lollo',
    name: 'Lollo (green or red)',
    description: 'Examples: Lollo Bionda, Lollo Rossa',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
  {
    id: 'other',
    name: 'Other lettuce cultivar',
    description: 'Use this general profile if your cultivar is not listed',
    phRange: '5.5 - 6.5',
    waterTemperatureRange: '18 - 22 °C',
  },
];

export default function CalibrationScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [selectedProfile, setSelectedProfile] = useState<LettuceProfile>('romaine');
  const selected = profiles.find((profile) => profile.id === selectedProfile) ?? profiles[0];

  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={22} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>Crop calibration</Text>
          <View style={styles.headerSpacer} />
        </View>

        <Text style={styles.intro}>
          Choose a common lettuce type to see general hydroponic nutrient-solution targets.
        </Text>

        <View style={styles.profileList}>
          {profiles.map((profile) => {
            const isSelected = selectedProfile === profile.id;
            return (
              <Pressable
                key={profile.id}
                onPress={() => setSelectedProfile(profile.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                style={({ pressed }) => [
                  styles.profileOption,
                  isSelected && styles.profileOptionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.profileCopy}>
                  <Text style={styles.profileName}>{profile.name}</Text>
                  <Text style={styles.profileDescription}>{profile.description}</Text>
                </View>
                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={isSelected ? colors.leaf : colors.muted}
                />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.targetCard}>
          <View style={styles.targetHeading}>
            <View style={styles.targetIcon}>
              <Ionicons name="flask-outline" size={20} color={colors.leaf} />
            </View>
            <View>
              <Text style={styles.targetTitle}>{selected.name} targets</Text>
              <Text style={styles.targetSubtitle}>General hydroponic lettuce starting range</Text>
            </View>
          </View>

          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Solution pH</Text>
              <Text style={styles.targetHint}>Acidity / alkalinity</Text>
            </View>
            <Text style={styles.targetValue}>{selected.phRange}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Water temperature</Text>
              <Text style={styles.targetHint}>Nutrient-solution reservoir</Text>
            </View>
            <Text style={styles.targetValue}>{selected.waterTemperatureRange}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>EC</Text>
              <Text style={styles.targetHint}>Electrical conductivity (mS/cm)</Text>
            </View>
            <Text style={styles.targetValue}>1.4 - 1.8</Text>
          </View>
        </View>

        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={20} color={colors.leafDark} />
          <Text style={styles.noteText}>
            These are general starting ranges, not sensor calibration offsets or cultivar-specific
            guarantees. Common lettuce types share similar hydroponic pH and reservoir-temperature
            targets; adjust for your nutrient supplier's instructions, growing stage, and plant
            response.
          </Text>
        </View>

        <Text style={styles.source}>
          References: University of Florida IFAS Extension, Growing Lettuce in Small Hydroponic
          Systems; Rijk Zwaan, Olmetie RZ variety information. Other named cultivars are examples
          within their common lettuce types.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: { width: 40 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  intro: { fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 24 },
  profileList: { gap: 10, marginTop: 20 },
  profileOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  profileOptionSelected: { borderColor: colors.leaf, backgroundColor: colors.mist },
  profileCopy: { flex: 1, marginRight: 12 },
  profileName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  profileDescription: { fontSize: 13, color: colors.muted, marginTop: 4 },
  targetCard: {
    backgroundColor: colors.mist,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginTop: 22,
  },
  targetHeading: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  targetIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  targetTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  targetSubtitle: { fontSize: 12, color: colors.muted, marginTop: 3 },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  targetLabel: { fontSize: 15, fontWeight: '700', color: colors.ink },
  targetHint: { fontSize: 12, color: colors.muted, marginTop: 3 },
  targetValue: { fontSize: 17, fontWeight: '800', color: colors.leafDark },
  divider: { height: 1, backgroundColor: colors.line },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.ink, marginLeft: 8 },
  source: { fontSize: 11, lineHeight: 16, color: colors.muted, marginTop: 16 },
  pressed: { opacity: 0.75 },
});
