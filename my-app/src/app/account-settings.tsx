import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { updateAccount } from '../lib/api';
import { colors } from '../lib/theme';

export default function AccountSettings() {
  const router = useRouter();
  const { user, loading, token, signOut, refreshUser } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setName(user?.name ?? '');
    setEmail(user?.email ?? '');
  }, [user]);

  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;

  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await updateAccount(token, { name: name.trim(), email: email.trim() });
      await refreshUser();
      setMessage('Account details updated.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Unable to update account.');
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    await signOut();
    router.replace('/auth/login');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>Account settings</Text>
          <View style={styles.placeholder} />
        </View>

        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={28} color="#fff" />
          </View>
          <View>
            <Text style={styles.profileName}>{user.name}</Text>
            <Text style={styles.profileEmail}>{user.email}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Profile</Text>
        <View style={styles.formCard}>
          <Text style={styles.label}>Full name</Text>
          <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="Full name" />
          <Text style={styles.label}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            style={styles.input}
            placeholder="Email address"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {!!message && <Text style={styles.success}>{message}</Text>}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable onPress={save} disabled={saving} style={styles.saveButton}>
            {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </View>

        <Pressable onPress={() => router.push('/auth/forgot-password')} style={styles.rowButton}>
          <Ionicons name="key-outline" size={20} color={colors.leaf} />
          <Text style={styles.rowText}>Change password</Text>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Pressable>
        <Pressable onPress={logout} style={styles.logoutButton}>
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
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
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.mist, borderRadius: 16, padding: 16, marginBottom: 24 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center' },
  profileName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  profileEmail: { fontSize: 13, color: colors.muted, marginTop: 3 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  formCard: { backgroundColor: colors.mist, borderRadius: 16, padding: 16, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 7 },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', paddingHorizontal: 12, color: colors.ink, marginBottom: 14 },
  success: { color: colors.leaf, fontSize: 13, marginBottom: 10 },
  error: { color: colors.error, fontSize: 13, marginBottom: 10 },
  saveButton: { height: 46, borderRadius: 12, backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  rowButton: { height: 58, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.mist, borderRadius: 14, paddingHorizontal: 16, marginBottom: 10 },
  rowText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  logoutButton: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, borderWidth: 1, borderColor: '#F3C7C7' },
  logoutText: { color: colors.error, fontSize: 15, fontWeight: '700' },
});
