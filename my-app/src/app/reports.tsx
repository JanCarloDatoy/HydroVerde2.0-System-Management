import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  ActivityIndicator,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { colors } from '../lib/theme';
import { getReadingHistory } from '../lib/api';
import { getSupabaseReadingHistory } from '../lib/supabase';
import AnimatedButton from '../components/AnimatedButton';

type ReportType = 'System Summary' | 'Sensor Analysis' | 'Device Activity';
type DateRange = 'Last 24 hours' | 'Last 7 days' | 'Last 30 days';
type ExportFormat = 'PDF' | 'CSV' | 'TXT';
type SensorReading = {
  id: number | string;
  ph: number | null;
  temperature: number | null;
  water_temperature: number | null;
  humidity: number | null;
  water_level: number | null;
  source: string;
  device_id: string;
  created_at: string;
};

function formatReading(value: number | null | undefined, digits = 0, unit = '') {
  return value == null || !Number.isFinite(Number(value))
    ? '--'
    : `${Number(value).toFixed(digits)}${unit}`;
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function ReportPill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && styles.pillPressed,
      ]}
    >
      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ReportToggle({
  label,
  detail,
  value,
  onToggle,
}: {
  label: string;
  detail: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable onPress={onToggle} style={styles.optionRow}>
      <View style={styles.optionText}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionDetail}>{detail}</Text>
      </View>
      <View style={[styles.checkbox, value && styles.checkboxSelected]}>
        {value && <Ionicons name="checkmark" size={16} color="#fff" />}
      </View>
    </Pressable>
  );
}

export default function Reports() {
  const router = useRouter();
  const { user, loading, token } = useAuth();
  const [reportType, setReportType] = useState<ReportType>('System Summary');
  const [dateRange, setDateRange] = useState<DateRange>('Last 7 days');
  const [format, setFormat] = useState<ExportFormat>('PDF');
  const [includeCharts, setIncludeCharts] = useState(true);
  const [includeAlerts, setIncludeAlerts] = useState(true);
  const [includeDevices, setIncludeDevices] = useState(false);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [isLoadingReadings, setIsLoadingReadings] = useState(true);
  const [readingsError, setReadingsError] = useState('');
  const [readingsCapped, setReadingsCapped] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoadingReadings(true);
    setReadingsError('');

    Promise.all([getReadingHistory(token, 1000), getSupabaseReadingHistory(1000)])
      .then(([apiData, supabaseData]: [SensorReading[], SensorReading[]]) => {
        if (!Array.isArray(apiData) || !Array.isArray(supabaseData)) {
          throw new Error('The server returned an invalid readings response.');
        }
        const uniqueReadings = new Map<string, SensorReading>();
        [...apiData, ...supabaseData].forEach((reading) => {
          const key = [
            reading.device_id ?? '',
            reading.created_at,
            reading.ph ?? '',
            reading.temperature ?? '',
            reading.water_temperature ?? '',
            reading.humidity ?? '',
            reading.water_level ?? '',
          ].join('|');
          uniqueReadings.set(key, reading);
        });
        const mergedReadings = [...uniqueReadings.values()].sort(
          (first, second) => Date.parse(second.created_at) - Date.parse(first.created_at)
        );
        if (active) {
          setReadings(mergedReadings);
          setReadingsCapped(apiData.length === 1000 || supabaseData.length === 1000);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setReadingsError(error instanceof Error ? error.message : 'Unable to load device readings.');
        }
      })
      .finally(() => {
        if (active) setIsLoadingReadings(false);
      });

    return () => {
      active = false;
    };
  }, [token, refreshKey]);

  const filteredReadings = useMemo(() => {
    const rangeMs = dateRange === 'Last 24 hours'
      ? 24 * 60 * 60 * 1000
      : dateRange === 'Last 7 days'
        ? 7 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - rangeMs;
    return readings.filter((reading) => {
      const timestamp = Date.parse(reading.created_at);
      return Number.isFinite(timestamp) && timestamp >= cutoff;
    });
  }, [dateRange, readings]);

  const latestReading = filteredReadings[0];
  const reportText = useMemo(() => {
    const generatedAt = new Date().toLocaleString();
    const lines = [
      'HYDROVERDE - ' + reportType.toUpperCase(),
      'Period: ' + dateRange,
      'Generated: ' + generatedAt,
      `Readings included: ${filteredReadings.length}`,
      '',
    ];

    if (latestReading) {
      lines.push(
        'LATEST DEVICE READING',
        `Device: ${latestReading.device_id || 'Unknown device'}`,
        `Time: ${new Date(latestReading.created_at).toLocaleString()}`,
        `pH: ${formatReading(latestReading.ph, 2)}`,
        `Temperature: ${formatReading(latestReading.temperature, 1, ' C')}`,
        `Water temperature: ${formatReading(latestReading.water_temperature, 1, ' C')}`,
        `Humidity: ${formatReading(latestReading.humidity, 0, '%')}`,
        `Water level: ${formatReading(latestReading.water_level, 0, '%')}`,
        ''
      );
    }

    if (includeCharts && filteredReadings.length > 0) {
      lines.push('RECENT DEVICE READINGS');
      lines.push('Timestamp | Device | pH | Temperature (C) | Water temperature (C) | Humidity (%) | Water level (%)');
      filteredReadings.forEach((reading) => {
        lines.push(
          `${new Date(reading.created_at).toLocaleString()} | ${reading.device_id || 'Unknown'} | ${formatReading(reading.ph, 2)} | ${formatReading(reading.temperature, 1)} | ${formatReading(reading.water_temperature, 1)} | ${formatReading(reading.humidity)} | ${formatReading(reading.water_level)}`
        );
      });
      lines.push('');
    }

    if (includeAlerts) {
      const alerts: string[] = [];
      if (latestReading?.water_level != null && latestReading.water_level < 30) alerts.push('Water level is below the recommended range.');
      if (latestReading?.ph != null && (latestReading.ph < 5.5 || latestReading.ph > 7.5)) alerts.push('pH level is outside the recommended range.');
      if (latestReading?.temperature != null && (latestReading.temperature < 18 || latestReading.temperature > 28)) alerts.push('Temperature is outside the recommended range.');
      lines.push('ALERTS');
      lines.push(filteredReadings.length ? alerts.length ? alerts.join('\n') : 'No threshold alerts in the latest reading.' : 'No readings available for this period.');
      lines.push('');
    }

    if (includeDevices && filteredReadings.length > 0) {
      lines.push('DEVICE / SOURCE');
      const devices = new Map<string, string>();
      filteredReadings.forEach((reading) => {
        const name = reading.device_id || 'Unknown device';
        devices.set(name, reading.source || 'Unknown source');
      });
      devices.forEach((source, name) => lines.push(`${name}: ${source}`));
    }

    return lines.join('\n');
  }, [dateRange, filteredReadings, includeAlerts, includeCharts, includeDevices, latestReading, reportType]);

  if (loading) return null;
  if (!user) return <Redirect href="/auth/login" />;

  const csvText = [
    'timestamp,device_id,source,ph,temperature_c,water_temperature_c,humidity_percent,water_level_percent',
    ...filteredReadings.map((reading) => [
      reading.created_at,
      reading.device_id,
      reading.source,
      reading.ph ?? '',
      reading.temperature ?? '',
      reading.water_temperature ?? '',
      reading.humidity ?? '',
      reading.water_level ?? '',
    ].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')),
  ].join('\n');

  const downloadText = (text: string, filename: string, type: string) => {
    if (Platform.OS !== 'web') return false;
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    return true;
  };

  const printPdf = () => {
    if (Platform.OS !== 'web') return false;
    const popup = window.open('', '_blank');
    if (!popup) return false;
    popup.document.write(`
      <html><head><title>HydroVerde Report</title><style>
        body { font-family: Arial, sans-serif; color: #14301F; max-width: 800px; margin: 40px auto; }
        h1 { color: #2E7D4F; } pre { white-space: pre-wrap; font-family: Arial, sans-serif; line-height: 1.7; }
        @media print { body { margin: 0; } }
      </style></head><body><h1>HydroVerde Report</h1><pre>${escapeHtml(reportText)}</pre></body></html>
    `);
    popup.document.close();
    popup.focus();
    popup.print();
    return true;
  };

  const generateReport = async () => {
    if (!filteredReadings.length) {
      Alert.alert('No readings to report', 'There are no device readings in the selected date range.');
      return;
    }
    const safeName = reportType.toLowerCase().replaceAll(' ', '-');
    let handled = false;

    if (format === 'CSV') handled = downloadText(csvText, `hydroverde-${safeName}.csv`, 'text/csv');
    if (format === 'TXT') handled = downloadText(reportText, `hydroverde-${safeName}.txt`, 'text/plain');
    if (format === 'PDF') handled = printPdf();

    if (handled) {
      Alert.alert('Report ready', 'Your report has been opened for download or printing.');
      return;
    }

    try {
      await Share.share({
        title: `HydroVerde ${reportType}`,
        message: format === 'CSV' ? csvText : reportText,
      });
    } catch {
      Alert.alert('Unable to generate report', 'Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.scrollView}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={10}
              style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
            >
              <Ionicons name="arrow-back" size={24} color={colors.ink} />
            </Pressable>
            <Text style={styles.title}>Reports</Text>
            <View style={styles.placeholder} />
          </View>

          <View style={styles.introCard}>
            <View style={styles.introIcon}>
              <Ionicons name="document-text" size={28} color={colors.leaf} />
            </View>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>Generate a new report</Text>
              <Text style={styles.introText}>Choose what to include and export it in a shareable format.</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Report type</Text>
          <View style={styles.pillWrap}>
            {(['System Summary', 'Sensor Analysis', 'Device Activity'] as ReportType[]).map((item) => (
              <ReportPill key={item} label={item} selected={reportType === item} onPress={() => setReportType(item)} />
            ))}
          </View>

          <Text style={styles.sectionTitle}>Date range</Text>
          <View style={styles.pillWrap}>
            {(['Last 24 hours', 'Last 7 days', 'Last 30 days'] as DateRange[]).map((item) => (
              <ReportPill key={item} label={item} selected={dateRange === item} onPress={() => setDateRange(item)} />
            ))}
          </View>

          <Text style={styles.sectionTitle}>Include in report</Text>
          <View style={styles.optionsCard}>
            <ReportToggle
              label="Reading details"
              detail="Include each matching device reading in the export"
              value={includeCharts}
              onToggle={() => setIncludeCharts((value) => !value)}
            />
            <ReportToggle
              label="Alerts"
              detail="Warnings and threshold status"
              value={includeAlerts}
              onToggle={() => setIncludeAlerts((value) => !value)}
            />
            <ReportToggle
              label="Device and source details"
              detail="Include device IDs and reading sources"
              value={includeDevices}
              onToggle={() => setIncludeDevices((value) => !value)}
            />
          </View>

          <Text style={styles.sectionTitle}>Export format</Text>
          <View style={styles.formatGrid}>
            {(['PDF', 'CSV', 'TXT'] as ExportFormat[]).map((item) => (
              <AnimatedButton
                key={item}
                onPress={() => setFormat(item)}
                style={[styles.formatCard, format === item && styles.formatCardSelected]}
              >
                <View style={[styles.formatIcon, format === item && styles.formatIconSelected]}>
                  <Ionicons
                    name={item === 'PDF' ? 'document' : item === 'CSV' ? 'grid' : 'document-text'}
                    size={22}
                    color={format === item ? '#fff' : colors.leaf}
                  />
                </View>
                <Text style={[styles.formatText, format === item && styles.formatTextSelected]}>{item}</Text>
              </AnimatedButton>
            ))}
          </View>

          <Text style={styles.sectionTitle}>Report preview</Text>
          <View style={styles.previewCard}>
            <View style={styles.previewHeader}>
              <View>
                <Text style={styles.previewTitle}>{reportType}</Text>
                <Text style={styles.previewMeta}>{dateRange} · {format} · {filteredReadings.length} readings</Text>
              </View>
              <View style={styles.previewBadge}>
                <View style={[styles.previewBadgeDot, !latestReading && styles.previewBadgeDotEmpty]} />
                <Text style={[styles.previewBadgeText, !latestReading && styles.previewBadgeTextEmpty]}>
                  {latestReading ? 'Device data' : 'No data'}
                </Text>
              </View>
            </View>
            <View style={styles.previewStats}>
              <View style={styles.previewStat}>
                <Text style={styles.previewValue}>{formatReading(latestReading?.water_level, 0, '%')}</Text>
                <Text style={styles.previewLabel}>Water</Text>
              </View>
              <View style={styles.previewDivider} />
              <View style={styles.previewStat}>
                <Text style={styles.previewValue}>{formatReading(latestReading?.ph, 1)}</Text>
                <Text style={styles.previewLabel}>pH</Text>
              </View>
              <View style={styles.previewDivider} />
              <View style={styles.previewStat}>
                <Text style={styles.previewValue}>{formatReading(latestReading?.temperature, 1, '°')}</Text>
                <Text style={styles.previewLabel}>Temperature</Text>
              </View>
            </View>
            {latestReading && (
              <Text style={styles.previewFootnote}>
                Latest from {latestReading.device_id || 'Unknown device'} · {new Date(latestReading.created_at).toLocaleString()}
              </Text>
            )}
          </View>

          <View style={styles.readingsHeader}>
            <View>
              <Text style={styles.sectionTitle}>Recent device readings</Text>
              <Text style={styles.readingsCount}>
                {isLoadingReadings ? 'Loading readings…' : `${filteredReadings.length} in ${dateRange.toLowerCase()}`}
              </Text>
            </View>
            <Pressable
              onPress={() => setRefreshKey((key) => key + 1)}
              disabled={isLoadingReadings}
              accessibilityRole="button"
              accessibilityLabel="Refresh device readings"
              style={({ pressed }) => [styles.refreshButton, pressed && styles.refreshButtonPressed]}
            >
              <Ionicons name="refresh" size={20} color={colors.leaf} />
            </Pressable>
          </View>

          {isLoadingReadings ? (
            <View style={styles.readingsMessage}>
              <ActivityIndicator color={colors.leaf} />
              <Text style={styles.readingsMessageText}>Loading recent readings from your devices…</Text>
            </View>
          ) : readingsError ? (
            <View style={styles.readingsError}>
              <Ionicons name="alert-circle-outline" size={22} color={colors.error} />
              <Text style={styles.readingsErrorText}>{readingsError}</Text>
              <Pressable onPress={() => setRefreshKey((key) => key + 1)} style={styles.retryButton}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : filteredReadings.length === 0 ? (
            <View style={styles.readingsMessage}>
              <Ionicons name="analytics-outline" size={24} color={colors.muted} />
              <Text style={styles.readingsMessageText}>No device readings found for this period.</Text>
            </View>
          ) : (
            <View style={styles.readingList}>
              {filteredReadings.slice(0, 20).map((reading) => (
                <View key={String(reading.id)} style={styles.readingCard}>
                  <View style={styles.readingCardHeader}>
                    <View style={styles.readingDevice}>
                      <Ionicons name="hardware-chip-outline" size={17} color={colors.leaf} />
                      <Text style={styles.readingDeviceName}>{reading.device_id || 'Unknown device'}</Text>
                    </View>
                    <Text style={styles.readingTime}>{new Date(reading.created_at).toLocaleString()}</Text>
                  </View>
                  <View style={styles.readingValues}>
                    <Text style={styles.readingValue}>pH {formatReading(reading.ph, 2)}</Text>
                    <Text style={styles.readingValue}>Temp {formatReading(reading.temperature, 1, '°C')}</Text>
                    <Text style={styles.readingValue}>Humidity {formatReading(reading.humidity, 0, '%')}</Text>
                    <Text style={styles.readingValue}>Water {formatReading(reading.water_level, 0, '%')}</Text>
                  </View>
                </View>
              ))}
              {filteredReadings.length > 20 && (
                <Text style={styles.readingsCount}>
                  Showing the latest 20 of {filteredReadings.length}. The export includes all matching readings.
                </Text>
              )}
              {readingsCapped && (
                <Text style={styles.readingsLimit}>
                  At least one data source reached its 1,000-record fetch limit; older readings may be missing.
                </Text>
              )}
            </View>
          )}

          <AnimatedButton
            onPress={generateReport}
            disabled={isLoadingReadings || !!readingsError || filteredReadings.length === 0}
            style={[styles.generateButton, (isLoadingReadings || !!readingsError || filteredReadings.length === 0) && styles.generateButtonDisabled]}
          >
            <Ionicons name="download-outline" size={22} color="#fff" />
            <Text style={styles.generateText}>Generate report</Text>
          </AnimatedButton>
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
  backButtonPressed: { backgroundColor: colors.line },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
  placeholder: { width: 40 },
  introCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mist,
    borderRadius: 16,
    padding: 16,
    marginBottom: 28,
  },
  introIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  introCopy: { flex: 1 },
  introTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  introText: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 26 },
  pill: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pillSelected: { backgroundColor: colors.leaf, borderColor: colors.leaf },
  pillPressed: { opacity: 0.75 },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  pillTextSelected: { color: '#fff' },
  optionsCard: { backgroundColor: colors.mist, borderRadius: 16, marginBottom: 26, overflow: 'hidden' },
  optionRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  optionText: { flex: 1, paddingRight: 12 },
  optionLabel: { fontSize: 15, fontWeight: '600', color: colors.ink, marginBottom: 3 },
  optionDetail: { fontSize: 12, color: colors.muted },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: { backgroundColor: colors.leaf, borderColor: colors.leaf },
  formatGrid: { flexDirection: 'row', gap: 10, marginBottom: 28 },
  formatCard: {
    flex: 1,
    height: 92,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatCardSelected: { borderColor: colors.leaf, backgroundColor: '#F8FCF9' },
  formatIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  formatIconSelected: { backgroundColor: colors.leaf },
  formatText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  formatTextSelected: { color: colors.leaf },
  previewCard: { backgroundColor: colors.mist, borderRadius: 16, padding: 16, marginBottom: 20 },
  previewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 },
  previewTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 3 },
  previewMeta: { fontSize: 12, color: colors.muted },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  previewBadgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.leaf, marginRight: 5 },
  previewBadgeText: { fontSize: 11, fontWeight: '700', color: colors.leaf },
  previewBadgeDotEmpty: { backgroundColor: colors.muted },
  previewBadgeTextEmpty: { color: colors.muted },
  previewStats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 14,
  },
  previewStat: { flex: 1, alignItems: 'center' },
  previewValue: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: 3 },
  previewLabel: { fontSize: 11, color: colors.muted },
  previewDivider: { width: 1, height: 38, backgroundColor: colors.line },
  previewFootnote: { fontSize: 11, color: colors.muted, marginTop: 12, textAlign: 'center' },
  readingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 12,
  },
  readingsCount: { fontSize: 12, color: colors.muted, marginTop: -7, marginBottom: 12 },
  readingsLimit: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  refreshButtonPressed: { opacity: 0.7 },
  readingsMessage: {
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.mist,
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  readingsMessageText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  readingsError: {
    alignItems: 'center',
    backgroundColor: '#FFF5F4',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    gap: 8,
  },
  readingsErrorText: { fontSize: 13, color: colors.error, textAlign: 'center' },
  retryButton: { paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { fontSize: 14, fontWeight: '700', color: colors.leaf },
  readingList: { gap: 10, marginBottom: 20 },
  readingCard: { backgroundColor: colors.mist, borderRadius: 14, padding: 14 },
  readingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
  },
  readingDevice: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  readingDeviceName: { fontSize: 13, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  readingTime: { fontSize: 10, color: colors.muted, textAlign: 'right', flexShrink: 1 },
  readingValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  readingValue: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink,
    backgroundColor: '#fff',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  generateButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.leaf,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  generateButtonDisabled: { opacity: 0.5 },
  generateText: { fontSize: 16, fontWeight: '700', color: '#fff' },
});
