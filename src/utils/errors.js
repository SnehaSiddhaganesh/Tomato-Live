// Errors that are safe to show to clients: `message` and `details` are sent in the response,
// so never put secrets, SQL or internal information in them. Pass the original as `cause`.
class AppError extends Error {
  constructor(status, code, message, { details, cause } = {}) {
    super(message, { cause });
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const define = (name, status, code, defaultMessage) => {
  const ErrorClass = {
    [name]: class extends AppError {
      constructor(message = defaultMessage, options = {}) {
        super(status, code, message, options);
      }
    },
  }[name];
  return ErrorClass;
};

module.exports = {
  AppError,
  ValidationError: define('ValidationError', 400, 'VALIDATION_ERROR', 'Validation failed'),
  AuthenticationError: define(
    'AuthenticationError', 401, 'AUTHENTICATION_ERROR', 'Authentication required'
  ),
  AuthorizationError: define('AuthorizationError', 403, 'AUTHORIZATION_ERROR', 'Access denied'),
  NotFoundError: define('NotFoundError', 404, 'NOT_FOUND', 'Resource not found'),
  DuplicateRequestError: define(
    'DuplicateRequestError', 409, 'DUPLICATE_REQUEST', 'Duplicate request'
  ),
  ConflictError: define('ConflictError', 409, 'CONFLICT', 'The request conflicts with current data'),
  RateLimitError: define('RateLimitError', 429, 'RATE_LIMITED', 'Too many requests'),
  DatabaseError: define('DatabaseError', 500, 'DATABASE_ERROR', 'A database error occurred'),
  ServiceUnavailableError: define(
    'ServiceUnavailableError', 503, 'SERVICE_UNAVAILABLE', 'Service temporarily unavailable'
  ),
};
