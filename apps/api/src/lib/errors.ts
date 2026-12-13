export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errors = {
  badRequest: (message = 'Invalid request', details?: unknown) => new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthorized: (message = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'You do not have permission to perform this action', code = 'FORBIDDEN') => new AppError(403, code, message),
  notFound: (message = 'Resource not found') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message = 'Resource already exists', code = 'CONFLICT') => new AppError(409, code, message),
  tooMany: (message = 'Too many requests') => new AppError(429, 'RATE_LIMITED', message),
  unavailable: (message = 'Dependency unavailable') => new AppError(503, 'DEPENDENCY_UNAVAILABLE', message),
  entitlement: (message = 'An active subscription is required to play this title') =>
    new AppError(403, 'ENTITLEMENT_REQUIRED', message),
  deviceLimit: (message = 'Concurrent stream limit reached for your plan') =>
    new AppError(403, 'DEVICE_LIMIT_REACHED', message),
  sessionExpired: (message = 'Playback session expired or revoked') =>
    new AppError(403, 'SESSION_EXPIRED', message)
};
