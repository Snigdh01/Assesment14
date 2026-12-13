const counters = new Map<string, number>();
const startedAt = Date.now();

export function increment(name: string, labels: Record<string, string> = {}): void {
  const key = labelsToString(name, labels);
  counters.set(key, (counters.get(key) ?? 0) + 1);
}

export function renderMetrics(extra: { dbOk: boolean; activeSessions: number; queueDepth: number }): string {
  const lines: string[] = [
    '# HELP streamsphere_uptime_seconds Process uptime in seconds',
    '# TYPE streamsphere_uptime_seconds gauge',
    `streamsphere_uptime_seconds ${Math.floor((Date.now() - startedAt) / 1000)}`,
    '# HELP streamsphere_db_ready Database readiness (1 = ready)',
    '# TYPE streamsphere_db_ready gauge',
    `streamsphere_db_ready ${extra.dbOk ? 1 : 0}`,
    '# HELP streamsphere_active_playback_sessions Active playback sessions',
    '# TYPE streamsphere_active_playback_sessions gauge',
    `streamsphere_active_playback_sessions ${extra.activeSessions}`,
    '# HELP streamsphere_processing_queue_depth Queued processing jobs',
    '# TYPE streamsphere_processing_queue_depth gauge',
    `streamsphere_processing_queue_depth ${extra.queueDepth}`
  ];
  for (const [key, value] of counters) {
    lines.push(`streamsphere_${key} ${value}`);
  }
  return `${lines.join('\n')}\n`;
}

function labelsToString(name: string, labels: Record<string, string>): string {
  const entries = Object.entries(labels);
  if (!entries.length) return name;
  return `${name}{${entries.map(([k, v]) => `${k}="${v}"`).join(',')}}`;
}
