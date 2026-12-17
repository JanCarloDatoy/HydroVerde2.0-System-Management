import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useCropProfile } from '../lib/CropProfileContext';
import { formatSensorTarget, getLettuceProfile, lettuceProfiles } from '../lib/lettuceProfiles';
import { colors } from '../lib/theme';

export default function CalibrationScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { profileId, loading: profileLoading, error: profileError, selectProfile } = useCropProfile();
  const [saveError, setSaveError] = useState('');
  const selected = getLettuceProfile(profileId);

  const handleProfileSelect = async (nextProfileId: typeof profileId) => {
    try {
      await selectProfile(nextProfileId);
      setSaveError('');
    } catch (error: unknown) {
      setSaveError(error instanceof Error ? error.message : 'Could not save crop profile.');
    }
  };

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
          Choose a lettuce type to apply its sensor target profile throughout the app.
        </Text>

        {profileError || saveError ? (
          <Text style={styles.errorText}>{saveError || profileError}</Text>
        ) : null}

        <View style={styles.profileList}>
          {lettuceProfiles.map((profile) => {
            const isSelected = profileId === profile.id;
            return (
              <Pressable
                key={profile.id}
                onPress={() => handleProfileSelect(profile.id)}
                disabled={profileLoading}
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
            <Text style={styles.targetValue}>{formatSensorTarget(selected.ph, 1)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Air temperature</Text>
              <Text style={styles.targetHint}>Growing area</Text>
            </View>
            <Text style={styles.targetValue}>{formatSensorTarget(selected.temperature)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Water temperature</Text>
              <Text style={styles.targetHint}>Nutrient-solution reservoir</Text>
            </View>
            <Text style={styles.targetValue}>{formatSensorTarget(selected.water_temperature)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Humidity</Text>
              <Text style={styles.targetHint}>Growing area</Text>
            </View>
            <Text style={styles.targetValue}>{formatSensorTarget(selected.humidity)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>Water level</Text>
              <Text style={styles.targetHint}>Reservoir</Text>
            </View>
            <Text style={styles.targetValue}>{formatSensorTarget(selected.water_level)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.targetRow}>
            <View>
              <Text style={styles.targetLabel}>EC</Text>
              <Text style={styles.targetHint}>Crop target; no EC sensor connected</Text>
            </View>
            <Text style={styles.targetValue}>{selected.ecRange}</Text>
          </View>
        </View>

        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={20} color={colors.leafDark} />
          <Text style={styles.noteText}>
            Selecting a type saves these target ranges for sensor alerts and reports throughout the
            app. They are general lettuce starting ranges, not hardware calibration offsets or
            cultivar-specific guarantees. Common lettuce types share similar starting ranges; adjust
            for your nutrient supplier&apos;s instructions, growing stage, and plant response.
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
  errorText: { fontSize: 13, lineHeight: 19, color: colors.error, marginTop: 12 },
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
