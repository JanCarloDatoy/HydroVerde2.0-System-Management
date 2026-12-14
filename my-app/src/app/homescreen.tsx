import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useEffect, useRef, useState } from 'react';
import SensorDashboard from '../components/SensorDashboard';
import { useAuth } from '../lib/AuthContext';
import {
  createTelegramLink,
  disconnectTelegram,
  getRelayStates,
  getTelegramStatus,
  setRelayStates,
} from '../lib/api';
import { colors } from '../lib/theme';
import { useSensors } from '../lib/useSensors';
 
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
  const [relayBusy, setRelayBusy] = useState<1 | 2 | 4 | null>(null);
  const [relayError, setRelayError] = useState('');
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [telegramPending, setTelegramPending] = useState(false);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [telegramError, setTelegramError] = useState('');
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const { reading: latestReading } = useSensors();
  const lastWebAlertRef = useRef('');

  useEffect(() => {
    if (Platform.OS !== 'web' || !latestReading) return;
    const alerts: string[] = [];
    if (latestReading.water_level != null && latestReading.water_level < 30) {
      alerts.push(`Water level is low: ${latestReading.water_level}%`);
    }
    if (latestReading.ph != null && (latestReading.ph < 5.5 || latestReading.ph > 7.5)) {
      alerts.push(`pH is outside the safe range: ${latestReading.ph}`);
    }
    if (latestReading.temperature != null && (latestReading.temperature < 18 || latestReading.temperature > 28)) {
      alerts.push(`Temperature is outside the safe range: ${latestReading.temperature} C`);
    }
    const alertKey = `${latestReading.created_at}|${alerts.join('|')}`;
    if (alerts.length && alertKey !== lastWebAlertRef.current) {
      lastWebAlertRef.current = alertKey;
      window.alert(`HydroVerde alert\n\n${alerts.join('\n')}`);
    }
  }, [latestReading]);

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  const refreshTelegramStatus = useCallback(async () => {
    if (!token) return;
    try {
      const status = await getTelegramStatus(token);
      setTelegramConnected(Boolean(status.connected));
      if (status.connected) setTelegramPending(false);
    } catch (error: unknown) {
      setTelegramError(error instanceof Error ? error.message : 'Unable to load Telegram status.');
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;

    let active = true;
    const refreshRelayState = () => {
      getRelayStates(token)
        .then((states) => {
          if (!active) return;
          setWaterPumpOn(Boolean(states.relay_1));
          setReservoirFanOn(Boolean(states.relay_2));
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

  useEffect(() => {
    refreshTelegramStatus();
  }, [refreshTelegramStatus]);

  useEffect(() => {
    if (!token || !telegramPending || telegramConnected) return undefined;

    let active = true;
    const checkStatus = () => {
      getTelegramStatus(token)
        .then((status) => {
          if (!active) return;
          setTelegramConnected(Boolean(status.connected));
          if (status.connected) setTelegramPending(false);
        })
        .catch((error: unknown) => {
          if (active) {
            setTelegramError(error instanceof Error ? error.message : 'Unable to load Telegram status.');
          }
        });
    };
    const interval = setInterval(checkStatus, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token, telegramPending, telegramConnected]);
 
  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;
 
  const firstName = user?.name?.trim()?.split(' ')[0] ?? 'There';
 
  const handleLogout = async () => {
    await signOut();
    router.replace('/auth/login');
  };

  const handleTelegramConnect = async () => {
    if (!token) return;
    setTelegramBusy(true);
    setTelegramError('');
    try {
      const link = await createTelegramLink(token);
      setTelegramPending(true);
      await Linking.openURL(link.url);
    } catch (error: unknown) {
      setTelegramPending(false);
      setTelegramError(error instanceof Error ? error.message : 'Unable to open Telegram.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleTelegramDisconnect = async () => {
    if (!token) return;
    setTelegramBusy(true);
    setTelegramError('');
    try {
      await disconnectTelegram(token);
      setTelegramConnected(false);
      setTelegramPending(false);
    } catch (error: unknown) {
      setTelegramError(error instanceof Error ? error.message : 'Unable to disconnect Telegram.');
    } finally {
      setTelegramBusy(false);
    }
  };
 
  const toggleRelay = async (channel: 1 | 2 | 4, currentState: boolean, setState: (value: boolean) => void) => {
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
 
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.push('/account-settings')}
              hitSlop={10}
              accessibilityLabel="Account settings"
              style={({ pressed }) => [styles.headerButton, pressed && styles.logoutPressed]}
            >
              <Ionicons name="person-circle-outline" size={22} color={colors.ink} />
            </Pressable>
            <Pressable
              onPress={handleLogout}
              hitSlop={10}
              accessibilityLabel="Log out"
              style={({ pressed }) => [styles.headerButton, pressed && styles.logoutPressed]}
            >
              <Ionicons name="log-out-outline" size={22} color={colors.ink} />
            </Pressable>
          </View>
        </View>
 
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.greeting}>{getGreeting()},</Text>
          <Text style={styles.name}>{firstName}</Text>
          <View style={styles.clockCard} accessibilityLabel="Current local time">
            <Ionicons name="time-outline" size={22} color={colors.leaf} />
            <View>
              <Text style={styles.clockTime}>
                {currentTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
              </Text>
              <Text style={styles.clockDate}>
                {currentTime.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
              </Text>
            </View>
          </View>
 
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

          <Pressable
            onPress={() => router.push('/contact-support')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.reportsButton, pressed && styles.reportsButtonPressed]}
          >
            <View style={styles.reportsIcon}>
              <Ionicons name="chatbubble-ellipses-outline" size={22} color={colors.leaf} />
            </View>
            <View style={styles.reportsCopy}>
              <Text style={styles.reportsTitle}>Contact support</Text>
              <Text style={styles.reportsSubtitle}>Get help with accounts or system issues</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>

          <View style={styles.telegramCard}>
            <View style={styles.telegramHeader}>
              <View style={styles.telegramIcon}>
                <Ionicons name="paper-plane-outline" size={22} color={colors.leaf} />
              </View>
              <View style={styles.telegramCopy}>
                <Text style={styles.telegramTitle}>Telegram alerts</Text>
                <Text style={styles.telegramStatus}>
                  {telegramConnected ? 'Connected' : telegramPending ? 'Waiting for you to press Start…' : 'Not connected'}
                </Text>
              </View>
            </View>
            <Text style={styles.telegramDescription}>
              Connect your Telegram account to receive sensor alerts. Start the bot in Telegram to finish linking.
            </Text>
            {!!telegramError && <Text style={styles.telegramError}>{telegramError}</Text>}
            <Pressable
              onPress={telegramConnected ? handleTelegramDisconnect : handleTelegramConnect}
              disabled={telegramBusy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.telegramButton,
                pressed && styles.reportsButtonPressed,
                telegramBusy && styles.controlButtonDisabled,
              ]}
            >
              {telegramBusy
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text style={styles.telegramButtonText}>
                    {telegramConnected ? 'Disconnect Telegram' : telegramPending ? 'Open Telegram' : 'Connect Telegram'}
                  </Text>}
            </Pressable>
          </View>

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
              onPress={() => toggleRelay(2, reservoirFanOn, setReservoirFanOn)}
              disabled={relayBusy !== null && relayBusy !== 2}
              accessibilityRole="button"
              accessibilityLabel={reservoirFanOn ? 'Turn reservoir fan off' : 'Turn reservoir fan on'}
              style={({ pressed }) => [
                styles.controlButton,
                reservoirFanOn && styles.controlButtonActive,
                pressed && styles.controlButtonPressed,
                relayBusy === 2 && styles.controlButtonDisabled,
              ]}
            >
              {relayBusy === 2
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
  headerActions: { flexDirection: 'row', gap: 8 },
  headerButton: {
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
  telegramCard: {
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.mist,
    borderWidth: 1,
    borderColor: colors.line,
  },
  telegramHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  telegramIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  telegramCopy: { flex: 1 },
  telegramTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  telegramStatus: { fontSize: 12, color: colors.muted, marginTop: 3 },
  telegramDescription: { fontSize: 13, lineHeight: 19, color: colors.muted, marginBottom: 12 },
  telegramError: { color: colors.error, marginBottom: 10, fontSize: 13 },
  telegramButton: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.leaf,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  telegramButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  greeting: { fontSize: 22, color: colors.muted, fontWeight: '500' },
  name: {
    fontSize: 44,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -1,
    marginTop: 2,
  },
  clockCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.mist,
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.line,
  },
  clockTime: { fontSize: 20, fontWeight: '700', color: colors.ink },
  clockDate: { fontSize: 12, color: colors.muted, marginTop: 2 },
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

