import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/AuthContext';
import { CropProfileProvider } from '../lib/CropProfileContext';

export default function RootLayout() {
  return (
    <CropProfileProvider>
      <AuthProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </AuthProvider>
    </CropProfileProvider>
  );
}