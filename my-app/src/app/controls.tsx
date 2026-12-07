import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { colors } from '../lib/theme';
import AnimatedButton from '../components/AnimatedButton';
import { getActuatorStates, controlActuator } from '../lib/iotService';
import { getRelayStates, setRelayStates } from '../lib/api';

export default function Controls() {
  const router = useRouter();
  const { user, loading, token } = useAuth();
  const [actuatorStates, setActuatorStates] = useState({
    ...getActuatorStates(),
    exhaust_fan: false,
  });

  useEffect(() => {
    if (!token) return;

    const refresh = () => {
      getRelayStates(token)
        .then((states) => setActuatorStates((previous) => ({
          ...previous,
          water_pump: Boolean(states.relay_1),
          fan: Boolean(states.relay_2),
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

  const toggleActuator = async (actuator: 'water_pump' | 'fan' | 'exhaust_fan') => {
    if (!token) return;
    const newState = !actuatorStates[actuator];
    setActuatorStates((previous) => ({ ...previous, [actuator]: newState }));

    try {
      if (actuator === 'water_pump') await setRelayStates(token, { relay_1: newState });
      if (actuator === 'fan') await setRelayStates(token, { relay_2: newState });
      if (actuator === 'exhaust_fan') await setRelayStates(token, { relay_4: newState });
      else controlActuator(actuator, newState);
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

          <Text style={styles.sectionTitle}>Water Management</Text>
          <View style={styles.actuatorGrid}>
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
