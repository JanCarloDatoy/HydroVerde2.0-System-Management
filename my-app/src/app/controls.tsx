import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { colors } from '../lib/theme';
import AnimatedButton from '../components/AnimatedButton';
import { getActuatorStates, controlActuator } from '../lib/iotService';
import { getControlConfig, getRelayStates, setControlConfig, setRelayStates } from '../lib/api';

type ControlMode = 'Automatic' | 'Schedule' | 'Manual';
type ScheduleItem = { onTime: string; offTime: string };
type DeviceSchedules = {
  light: ScheduleItem;
  waterPump: ScheduleItem;
  reservoirPump: ScheduleItem;
};

const DEFAULT_SCHEDULES: DeviceSchedules = {
  light: { onTime: '18:00', offTime: '05:00' },
  waterPump: { onTime: '06:30', offTime: '07:00' },
  reservoirPump: { onTime: '08:00', offTime: '08:15' },
};

export default function Controls() {
  const router = useRouter();
  const { user, loading, token } = useAuth();
  const [actuatorStates, setActuatorStates] = useState({
    ...getActuatorStates(),
    light: false,
    exhaust_fan: false,
  });
  const [controlMode, setControlMode] = useState<ControlMode>('Manual');
  const [schedules, setSchedules] = useState<DeviceSchedules>(DEFAULT_SCHEDULES);
  const [configLoaded, setConfigLoaded] = useState(false);

  useEffect(() => {
    if (!token) return;
    getControlConfig(token)
      .then((saved) => {
        setControlMode(saved.mode === 'Automatic' || saved.mode === 'Schedule' ? saved.mode : 'Manual');
        setSchedules({
          light: { ...DEFAULT_SCHEDULES.light, ...(saved.schedules?.light ?? {}) },
          waterPump: { ...DEFAULT_SCHEDULES.waterPump, ...(saved.schedules?.waterPump ?? {}) },
          reservoirPump: { ...DEFAULT_SCHEDULES.reservoirPump, ...(saved.schedules?.reservoirPump ?? {}) },
        });
        setConfigLoaded(true);
      })
      .catch(() => setConfigLoaded(true));
  }, [token]);

  useEffect(() => {
    if (!token || !configLoaded) return;
    setControlConfig(token, { mode: controlMode, schedules }).catch(() => {});
  }, [token, controlMode, schedules, configLoaded]);

  useEffect(() => {
    if (!token) return;

    const refresh = () => {
      getRelayStates(token)
        .then((states) => setActuatorStates((previous) => ({
          ...previous,
          water_pump: Boolean(states.relay_1),
          fan: Boolean(states.relay_2),
          light: Boolean(states.relay_3),
          exhaust_fan: Boolean(states.relay_4),
        })))
        .catch(() => {});
    };

    refresh();
    const interval = setInterval(refresh, 1000);
    return () => clearInterval(interval);
  }, [token]);

  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;

  const toggleActuator = async (actuator: 'water_pump' | 'fan' | 'light' | 'exhaust_fan') => {
    if (controlMode !== 'Manual') return;
    if (!token) return;
    const newState = !actuatorStates[actuator];
    setActuatorStates((previous) => ({ ...previous, [actuator]: newState }));

    try {
      if (actuator === 'water_pump') await setRelayStates(token, { relay_1: newState });
      if (actuator === 'fan') await setRelayStates(token, { relay_2: newState });
      if (actuator === 'light') await setRelayStates(token, { relay_3: newState });
      if (actuator === 'exhaust_fan') await setRelayStates(token, { relay_4: newState });
      controlActuator(actuator, newState);
    } catch {
      setActuatorStates((previous) => ({ ...previous, [actuator]: !newState }));
    }
  };

  const ActuatorCard = ({ 
    name, 
    icon, 
    state, 
    color, 
    onToggle 
  }: { 
    name: string; 
    icon: any; 
    state: boolean; 
    color: string; 
    onToggle: () => void;
  }) => (
    <View style={styles.actuatorCard}>
      <View style={styles.actuatorHeader}>
        <View style={[styles.actuatorIcon, { backgroundColor: color + '20' }]}>
          <Ionicons name={icon} size={28} color={color} />
        </View>
        <Switch
          value={state}
          onValueChange={onToggle}
          disabled={controlMode !== 'Manual'}
          trackColor={{ false: colors.line, true: color }}
          thumbColor={state ? '#fff' : colors.muted}
        />
      </View>
      <Text style={styles.actuatorName}>{name}</Text>
      <Text style={[styles.actuatorStatus, { color: state ? color : colors.muted }]}>
        {state ? 'ON' : 'OFF'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.scrollView}>
        <View style={styles.container}>
          <View style={styles.header}>
            <AnimatedButton
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={24} color={colors.ink} />
            </AnimatedButton>
            <Text style={styles.title}>Controls</Text>
            <View style={styles.placeholder} />
          </View>

          <Text style={styles.sectionTitle}>Control mode</Text>
          <View style={styles.modeGrid}>
            {(['Automatic', 'Schedule', 'Manual'] as ControlMode[]).map((mode) => (
              <Pressable
                key={mode}
                onPress={() => setControlMode(mode)}
                style={[styles.modeButton, controlMode === mode && styles.modeButtonSelected]}
              >
                <Ionicons
                  name={mode === 'Automatic' ? 'sparkles-outline' : mode === 'Schedule' ? 'calendar-outline' : 'hand-left-outline'}
                  size={18}
                  color={controlMode === mode ? '#fff' : colors.leaf}
                />
                <Text style={[styles.modeText, controlMode === mode && styles.modeTextSelected]}>{mode}</Text>
              </Pressable>
            ))}
          </View>

          {controlMode === 'Schedule' && (
            <View style={styles.scheduleCard}>
              <Text style={styles.scheduleTitle}>Device schedules</Text>
              {([
                ['light', 'Light'],
                ['waterPump', 'Water Pump'],
                ['reservoirPump', 'Reservoir Pump'],
              ] as [keyof DeviceSchedules, string][]).map(([key, label]) => (
                <View key={key} style={styles.scheduleRow}>
                  <Text style={styles.scheduleLabel}>{label}</Text>
                  <View style={styles.timeFields}>
                    <TextInput
                      value={schedules[key].onTime}
                      onChangeText={(onTime) => setSchedules((previous) => ({
                        ...previous,
                        [key]: { ...previous[key], onTime },
                      }))}
                      placeholder={DEFAULT_SCHEDULES[key].onTime}
                      style={styles.timeInput}
                      maxLength={5}
                    />
                    <Text style={styles.timeSeparator}>to</Text>
                    <TextInput
                      value={schedules[key].offTime}
                      onChangeText={(offTime) => setSchedules((previous) => ({
                        ...previous,
                        [key]: { ...previous[key], offTime },
                      }))}
                      placeholder={DEFAULT_SCHEDULES[key].offTime}
                      style={styles.timeInput}
                      maxLength={5}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.sectionTitle}>Water Management</Text>
          <View style={styles.actuatorGrid}>
            <ActuatorCard
              name="Light"
              icon="sunny"
              state={actuatorStates.light}
              color="#F9A825"
              onToggle={() => toggleActuator('light')}
            />
            <ActuatorCard
              name="Water Pump"
              icon="water"
              state={actuatorStates.water_pump}
              color="#2196F3"
              onToggle={() => toggleActuator('water_pump')}
            />
          </View>

          <Text style={styles.sectionTitle}>Environment Control</Text>
          <View style={styles.actuatorGrid}>
            <ActuatorCard
              name="Reservoir Fan"
              icon="fan"
              state={actuatorStates.fan}
              color="#607D8B"
              onToggle={() => toggleActuator('fan')}
            />
            <ActuatorCard
              name="Exhaust Fan"
              icon="fan"
              state={actuatorStates.exhaust_fan}
              color="#607D8B"
              onToggle={() => toggleActuator('exhaust_fan')}
            />
          </View>

          <Text style={styles.infoText}>
            Toggle switches to control actuators. Changes are applied immediately.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  scrollView: { flex: 1 },
  container: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  placeholder: { width: 40 },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 16,
    letterSpacing: -0.3,
  },
  modeGrid: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  modeButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  modeButtonSelected: { backgroundColor: colors.leaf, borderColor: colors.leaf },
  modeText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  modeTextSelected: { color: '#fff' },
  scheduleCard: {
    backgroundColor: colors.mist,
    borderRadius: 16,
    padding: 14,
    marginBottom: 24,
  },
  scheduleTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginBottom: 10 },
  scheduleRow: {
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  scheduleLabel: { fontSize: 13, fontWeight: '600', color: colors.ink, marginBottom: 7 },
  timeFields: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeInput: {
    width: 82,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    textAlign: 'center',
    color: colors.ink,
  },
  timeSeparator: { fontSize: 12, color: colors.muted },
  actuatorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 32,
  },
  actuatorCard: {
    width: '48%',
    backgroundColor: colors.mist,
    borderRadius: 16,
    padding: 16,
  },
  actuatorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  actuatorIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actuatorName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: 4,
  },
  actuatorStatus: {
    fontSize: 12,
    fontWeight: '700',
  },
  infoText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
  },
});
