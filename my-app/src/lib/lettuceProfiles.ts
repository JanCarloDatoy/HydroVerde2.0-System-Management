export type LettuceProfileId =
  | 'romaine'
  | 'batavia'
  | 'butterhead'
  | 'crisphead'
  | 'looseleaf'
  | 'oakleaf'
  | 'lollo'
  | 'other';

export type SensorTarget = {
  min: number;
  max: number;
  unit: string;
};

export type LettuceProfile = {
  id: LettuceProfileId;
  name: string;
  description: string;
  ph: SensorTarget;
  temperature: SensorTarget;
  water_temperature: SensorTarget;
  humidity: SensorTarget;
  water_level: SensorTarget;
  ecRange: string;
};

const commonLettuceTargets = {
  ph: { min: 5.5, max: 6.5, unit: '' },
  temperature: { min: 18, max: 28, unit: '°C' },
  water_temperature: { min: 18, max: 22, unit: '°C' },
  humidity: { min: 40, max: 80, unit: '%' },
  water_level: { min: 30, max: 90, unit: '%' },
  ecRange: '1.4 - 1.8 mS/cm',
};

export const lettuceProfiles: LettuceProfile[] = [
  {
    id: 'romaine',
    name: 'Romaine / Cos',
    description: 'Examples: Parris Island, Little Gem',
    ...commonLettuceTargets,
  },
  {
    id: 'batavia',
    name: 'Batavia / Summercrisp',
    description: 'Examples: Olmetie, Nevada',
    ...commonLettuceTargets,
  },
  {
    id: 'butterhead',
    name: 'Butterhead / Bibb',
    description: 'Examples: Buttercrunch, Bibb, Boston',
    ...commonLettuceTargets,
  },
  {
    id: 'crisphead',
    name: 'Crisphead / Iceberg',
    description: 'Examples: Great Lakes, Ithaca',
    ...commonLettuceTargets,
  },
  {
    id: 'looseleaf',
    name: 'Looseleaf (green or red)',
    description: 'Examples: Black Seeded Simpson, Red Sails',
    ...commonLettuceTargets,
  },
  {
    id: 'oakleaf',
    name: 'Oakleaf (green or red)',
    description: 'Green Oakleaf and Red Oakleaf types',
    ...commonLettuceTargets,
  },
  {
    id: 'lollo',
    name: 'Lollo (green or red)',
    description: 'Examples: Lollo Bionda, Lollo Rossa',
    ...commonLettuceTargets,
  },
  {
    id: 'other',
    name: 'Other lettuce cultivar',
    description: 'Use this general profile if your cultivar is not listed',
    ...commonLettuceTargets,
  },
];

export function isLettuceProfileId(value: string): value is LettuceProfileId {
  return lettuceProfiles.some((profile) => profile.id === value);
}

export function getLettuceProfile(id: LettuceProfileId) {
  return lettuceProfiles.find((profile) => profile.id === id) ?? lettuceProfiles[0];
}

export function formatSensorTarget(target: SensorTarget, digits = 0) {
  return `${target.min.toFixed(digits)} - ${target.max.toFixed(digits)}${target.unit ? ` ${target.unit}` : ''}`;
}

export function isOutsideTarget(value: number | null, target: SensorTarget) {
  return value != null && (value < target.min || value > target.max);
}
