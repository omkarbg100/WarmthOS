export function createLogger(service) {
  const levels = { debug: 10, info: 20, warn: 30, error: 40 };
  const min = levels[process.env.LOG_LEVEL || 'info'] ?? 20;
  const emit = (level, message, meta = {}) => {
    if (levels[level] < min || process.env.NODE_ENV === 'test') return;
    console.log(
      JSON.stringify({ timestamp: new Date().toISOString(), service, level, message, ...meta }),
    );
  };
  return {
    debug: (m, meta) => emit('debug', m, meta),
    info: (m, meta) => emit('info', m, meta),
    warn: (m, meta) => emit('warn', m, meta),
    error: (m, meta) => emit('error', m, meta),
  };
}
