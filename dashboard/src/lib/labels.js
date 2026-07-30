// Single source of truth for all user-facing display names.
// API/DB values stay as-is; only the UI layer uses these maps.

export const ANOMALY_LABELS = {
  ghost_rental:   'Unassigned Equipment',
  stranded_asset: 'Unlocated Equipment',
  zombie_machine: 'Inactive Equipment',
  overworked:     'Overuse Warning',
  site_mismatch:  'Off-Site Alert',
  ml_flagged:     'Unusual Pattern Detected',
};

export const ANOMALY_SUBTEXT = {
  ghost_rental:   'No operator recorded for active rental',
  stranded_asset: 'Active rental with no site assignment',
  zombie_machine: 'Zero engine hours for 3+ consecutive days',
  overworked:     'Operating beyond manufacturer threshold',
  site_mismatch:  'Equipment detected outside assigned site boundary',
  ml_flagged:     'Unusual pattern detected by automated analysis',
};

export const STATUS_LABEL = {
  available:   'Available',
  rented:      'Deployed',
  maintenance: 'In Service',
  active:      'Active',
  returned:    'Returned',
  overdue:     'Overdue',
};

// DB severity value → { label, dotClass, cssColor }
export const SEVERITY_MAP = {
  high:   { label: 'Critical',  dotClass: 'dot--critical', color: 'var(--status-critical)' },
  medium: { label: 'Attention', dotClass: 'dot--warning',  color: 'var(--status-warning)' },
  low:    { label: 'Monitor',   dotClass: 'dot--idle',     color: 'var(--cat-steel)' },
};

// DB equipment status → dot class
export const STATUS_DOT = {
  available:   'dot--good',
  rented:      'dot--warning',
  maintenance: 'dot--critical',
};

export const HEALTH_COLORS = {
  OK:         'var(--status-good)',
  Overworked: 'var(--status-critical)',
  Inactive:   'var(--status-warning)',
  Alert:      'var(--status-warning)',
};
