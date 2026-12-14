import { useCallback, useEffect, useState } from 'react';
import { getLatestReading } from './api';
import { useAuth } from './AuthContext';
import { useSocket } from './useSocket';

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

function newest(current: SensorReading | null, next: SensorReading | null | undefined) {
  const currentTime = current?.created_at ? Date.parse(current.created_at) : 0;
  const nextTime = next?.created_at ? Date.parse(next.created_at) : 0;
  return next && nextTime >= currentTime ? next : current;
}

export function useSensors() {
  const { token } = useAuth();
  const [reading, setReading] = useState<SensorReading | null>(null);
  const [restLive, setRestLive] = useState(false);
  const push = useCallback((next: SensorReading) => {
    setReading((current) => newest(current, next));
  }, []);

  useEffect(() => {
    if (token) getLatestReading(token).then(push).catch(() => {});
  }, [token, push]);

  const socketLive = useSocket(useCallback((message: { type?: string; reading?: SensorReading }) => {
    if (message.type === 'reading' && message.reading) push(message.reading);
  }, [push]));

  useEffect(() => {
    if (!token || socketLive) return undefined;

    let active = true;
    let requestInFlight = false;
    const interval = setInterval(() => {
      if (requestInFlight) return;
      requestInFlight = true;
      getLatestReading(token)
        .then((latest: SensorReading | null) => {
          if (!active) return;
          setRestLive(true);
          if (latest) push(latest);
        })
        .catch(() => {
          if (active) setRestLive(false);
        })
        .finally(() => {
          requestInFlight = false;
        });
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token, push, socketLive]);

  return { reading, live: socketLive || (Boolean(token) && restLive) };
}
