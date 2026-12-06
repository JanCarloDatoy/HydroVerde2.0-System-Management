import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import SensorDashboard from '../components/SensorDashboard';
import { useAuth } from '../lib/AuthContext';
import { getRelayStates, setRelayStates } from '../lib/api';
import { colors } from '../lib/theme';
 
function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
 
export default function HomeScreen() {
  const router = useRouter();
  const { user, loading, token, signOut } = useAuth();
  const [waterPumpOn, setWaterPumpOn] = useState(false);
  const [reservoirFanOn, setReservoirFanOn] = useState(false);
  const [exhaustFanOn, setExhaustFanOn] = useState(false);
  const [relayBusy, setRelayBusy] = useState<1 | 3 | 4 | null>(null);
  const [relayError, setRelayError] = useState('');

  useEffect(() => {
    if (!token) return;

    let active = true;
    const refreshRelayState = () => {
      getRelayStates(token)
        .then((states) => {
          if (!active) return;
          setWaterPumpOn(Boolean(states.relay_1));
          setReservoirFanOn(Boolean(states.relay_3));
          setExhaustFanOn(Boolean(states.relay_4));
        })
        .catch(() => {});
    };

    refreshRelayState();
    const interval = setInterval(refreshRelayState, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token]);
 
  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;
 
  const firstName = user?.name?.trim()?.split(' ')[0] ?? 'There';
 
  const handleLogout = async () => {
    await signOut();
    router.replace('/auth/login');
  };
 
  const toggleRelay = async (channel: 1 | 3 | 4, currentState: boolean, setState: (value: boolean) => void) => {
    if (!token || relayBusy !== null) return;
    const nextState = !currentState;
    setRelayBusy(channel);
    setRelayError('');
    setState(nextState);
    try {
      await setRelayStates(token, { [`relay_${channel}`]: nextState });
    } catch (error: unknown) {
      setState(currentState);
      setRelayError(error instanceof Error ? error.message : 'Relay update failed.');
    } finally {
      setRelayBusy(null);
    }
  };
 
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <View style={styles.mark}>
              <Ionicons name="water" size={20} color="#fff" />
            </View>
            <Text style={styles.brandName}>HydroVerde</Text>
          </View>
 
          <Pressable
            onPress={handleLogout}
            hitSlop={10}
            accessibilityLabel="Log out"
            style={({ pressed }) => [styles.logout, pressed && styles.logoutPressed]}
          >
            <Ionicons name="log-out-outline" size={22} color={colors.ink} />
          </Pressable>
        </View>
 
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.greeting}>{getGreeting()},</Text>
          <Text style={styles.name}>{firstName}</Text>
 
          <Text style={styles.section}>Greenhouse status</Text>
          <SensorDashboard />

          <Pressable
            onPress={() => router.push('/reports')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.reportsButton, pressed && styles.reportsButtonPressed]}
          >
            <View style={styles.reportsIcon}>
              <Ionicons name="document-text-outline" size={22} color={colors.leaf} />
            </View>
            <View style={styles.reportsCopy}>
              <Text style={styles.reportsTitle}>Generate a report</Text>
              <Text style={styles.reportsSubtitle}>Review sensor trends and export a summary</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/calibration')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.reportsButton, pressed && styles.reportsButtonPressed]}
          >
            <View style={styles.reportsIcon}>
              <Ionicons name="leaf-outline" size={22} color={colors.leaf} />
            </View>
            <View style={styles.reportsCopy}>
              <Text style={styles.reportsTitle}>Crop calibration</Text>
              <Text style={styles.reportsSubtitle}>View Romaine and Olmetie growing targets</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>

          <Text style={styles.section}>Manual controls</Text>
          {!!relayError && <Text style={styles.relayError}>{relayError}</Text>}
          <View style={styles.controls}>
            <View style={styles.control}>
              <Text style={styles.controlLabel}>Water Pump</Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: waterPumpOn ? colors.leaf : colors.muted }]} />
                <Text style={[styles.controlStatus, { color: waterPumpOn ? colors.leaf : colors.muted }]}>
                  {waterPumpOn ? 'TURNED ON' : 'TURNED OFF'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => toggleRelay(1, waterPumpOn, setWaterPumpOn)}
              disabled={relayBusy !== null && relayBusy !== 1}
              accessibilityRole="button"
              accessibilityLabel={waterPumpOn ? 'Turn water pump off' : 'Turn water pump on'}
              style={({ pressed }) => [
                styles.controlButton,
                waterPumpOn && styles.controlButtonActive,
                pressed && styles.controlButtonPressed,
                relayBusy === 1 && styles.controlButtonDisabled,
              ]}
            >
              {relayBusy === 1
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="power" size={24} color="#fff" />}
            </Pressable>
          </View>

          <View style={styles.controls}>
            <View style={styles.control}>
              <Text style={styles.controlLabel}>Reservoir Fan</Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: reservoirFanOn ? colors.leaf : colors.muted }]} />
                <Text style={[styles.controlStatus, { color: reservoirFanOn ? colors.leaf : colors.muted }]}>
                  {reservoirFanOn ? 'TURNED ON' : 'TURNED OFF'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => toggleRelay(3, reservoirFanOn, setReservoirFanOn)}
              disabled={relayBusy !== null && relayBusy !== 3}
              accessibilityRole="button"
              accessibilityLabel={reservoirFanOn ? 'Turn reservoir fan off' : 'Turn reservoir fan on'}
              style={({ pressed }) => [
                styles.controlButton,
                reservoirFanOn && styles.controlButtonActive,
                pressed && styles.controlButtonPressed,
                relayBusy === 3 && styles.controlButtonDisabled,
              ]}
            >
              {relayBusy === 3
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="power" size={24} color="#fff" />}
            </Pressable>
          </View>

          <View style={styles.controls}>
            <View style={styles.control}>
              <Text style={styles.controlLabel}>Exhaust Fan</Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: exhaustFanOn ? colors.leaf : colors.muted }]} />
                <Text style={[styles.controlStatus, { color: exhaustFanOn ? colors.leaf : colors.muted }]}>
                  {exhaustFanOn ? 'TURNED ON' : 'TURNED OFF'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => toggleRelay(4, exhaustFanOn, setExhaustFanOn)}
              disabled={relayBusy !== null && relayBusy !== 4}
              accessibilityRole="button"
              accessibilityLabel={exhaustFanOn ? 'Turn exhaust fan off' : 'Turn exhaust fan on'}
              style={({ pressed }) => [
                styles.controlButton,
                exhaustFanOn && styles.controlButtonActive,
                pressed && styles.controlButtonPressed,
                relayBusy === 4 && styles.controlButtonDisabled,
              ]}
            >
              {relayBusy === 4
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="power" size={24} color="#fff" />}
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
 
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  container: { flex: 1, paddingHorizontal: 24, paddingTop: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.leaf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  logout: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutPressed: { backgroundColor: colors.line },
  body: { paddingTop: 24, paddingBottom: 40 },
  section: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 28,
    marginBottom: 12,
  },
  reportsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mist,
    borderRadius: 16,
    padding: 14,
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  reportsButtonPressed: { opacity: 0.75 },
  reportsIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  reportsCopy: { flex: 1 },
  reportsTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginBottom: 3 },
  reportsSubtitle: { fontSize: 12, color: colors.muted },
  greeting: { fontSize: 22, color: colors.muted, fontWeight: '500' },
  name: {
    fontSize: 44,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -1,
    marginTop: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.mist,
    marginTop: 16,
  },
  control: {
    flex: 1,
  },
  controlLabel: {
    fontSize: 16,
    color: colors.ink,
    fontWeight: '500',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 7,
  },
  controlButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.muted,
  },
  controlButtonActive: {
    backgroundColor: colors.leaf,
  },
  controlButtonPressed: {
    opacity: 0.8,
  },
  controlButtonDisabled: {
    opacity: 0.6,
  },
  controlStatus: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 4,
  },
  relayError: {
    color: colors.error,
    backgroundColor: '#FBEAE8',
    borderRadius: 10,
    padding: 10,
    marginBottom: 4,
  },
});

