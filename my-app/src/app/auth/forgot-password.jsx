import { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AuthField from '../../components/AuthField';
import { confirmPasswordReset, requestPasswordReset } from '../../lib/api';
import { colors } from '../../lib/theme';

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState('email');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await requestPasswordReset(email.trim());
      setMessage(result.detail);
      setStep('code');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    const nextError = {};
    if (!/^\d{6}$/.test(code.trim())) nextError.code = 'Enter the 6-digit code from your email.';
    if (password.length < 8) nextError.password = 'Use at least 8 characters.';
    if (confirmPassword !== password) nextError.confirmPassword = 'Passwords do not match.';
    if (Object.keys(nextError).length) {
      setError(Object.values(nextError)[0]);
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await confirmPasswordReset({
        email: email.trim(),
        code: code.trim(),
        new_password: password,
      });
      setMessage(result.detail);
      setStep('complete');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.mark}>
          <Ionicons name="water" size={34} color="#fff" />
        </View>
        <Text style={styles.title}>
          {step === 'complete' ? 'Password updated' : 'Forgot password?'}
        </Text>
        <Text style={styles.subtitle}>
          {step === 'email'
            ? 'Enter the email address you used to register.'
            : step === 'code'
              ? `Enter the code sent to ${email.trim()}. It expires in 10 minutes.`
              : 'You can now sign in with your new password.'}
        </Text>

        {!!message && <Text style={styles.message}>{message}</Text>}
        {!!error && <Text style={styles.formError}>{error}</Text>}

        {step === 'email' && (
          <>
            <AuthField
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoComplete="email"
              error={error && !/^\S+@\S+\.\S+$/.test(email.trim()) ? error : ''}
            />
            <Pressable
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
              onPress={sendCode}
              disabled={busy}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send reset code</Text>}
            </Pressable>
          </>
        )}

        {step === 'code' && (
          <>
            <Text style={styles.hint}>
              Check your inbox and spam folder. You can request another code after one minute.
            </Text>
            <AuthField
              label="6-digit code"
              value={code}
              onChangeText={setCode}
              placeholder="123456"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
            />
            <AuthField
              label="New password"
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              secure
            />
            <AuthField
              label="Confirm new password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter your new password"
              secure
            />
            <Pressable
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
              onPress={resetPassword}
              disabled={busy}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Reset password</Text>}
            </Pressable>
            <Pressable
              onPress={() => {
                setStep('email');
                setCode('');
                setError('');
                setMessage('');
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.link}>Change email or request another code</Text>
            </Pressable>
          </>
        )}

        {step === 'complete' && (
          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            onPress={() => router.replace('/auth/login')}
          >
            <Text style={styles.buttonText}>Back to log in</Text>
          </Pressable>
        )}

        {step !== 'complete' && (
          <View style={styles.footer}>
            <Text style={styles.muted}>Remembered your password? </Text>
            <Link href="/auth/login" style={styles.link}>Log in</Link>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, justifyContent: 'center', padding: 28, paddingVertical: 48 },
  mark: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: colors.leaf,
    alignItems: 'center', justifyContent: 'center', marginBottom: 28,
  },
  title: { fontSize: 30, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 16, lineHeight: 23, color: colors.muted, marginTop: 6, marginBottom: 28 },
  message: {
    backgroundColor: '#E8F5E9', color: colors.ink, padding: 12,
    borderRadius: 12, marginBottom: 16, fontSize: 14,
  },
  formError: {
    backgroundColor: '#FBEAE8', color: colors.error, padding: 12,
    borderRadius: 12, marginBottom: 16, fontSize: 14,
  },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: 16 },
  button: {
    height: 54, borderRadius: 14, backgroundColor: colors.leaf,
    alignItems: 'center', justifyContent: 'center', marginTop: 8,
  },
  pressed: { backgroundColor: colors.leafDark },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondaryButton: { alignItems: 'center', marginTop: 18 },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 24 },
  muted: { color: colors.muted, fontSize: 15 },
  link: { color: colors.leaf, fontSize: 15, fontWeight: '700' },
});
