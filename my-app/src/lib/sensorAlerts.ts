type SensorAlertReading = {
  temperature?: number | null;
  water_temperature?: number | null;
  water_level?: number | null;
};

export function getSensorAlerts(reading: SensorAlertReading) {
  const alerts: string[] = [];

  if (reading.temperature != null && reading.temperature >= 35) {
    alerts.push(`Air temperature is high: ${reading.temperature}°C (alert at 35°C).`);
  }
  if (reading.water_temperature != null && reading.water_temperature >= 29) {
    alerts.push(`Water temperature is high: ${reading.water_temperature}°C (alert at 29°C).`);
  }
  if (reading.water_level != null && reading.water_level <= 30) {
    alerts.push(`Water level is low: ${reading.water_level}% (alert at or below 30%).`);
  }

  return alerts;
}
