export class AppErrors extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(
    message: string,
    statusCode: number,
    code: string,
  ) {
    super(message);
    this.name = 'AppErrors';
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

class BadRequestError extends AppErrors {
  constructor(message: string, code = 'BAD_REQUEST') {
    super(message, 400, code);
  }
}

class UnauthorizedError extends AppErrors {
  constructor(message: string, code = 'UNAUTHORIZED') {
    super(message, 401, code);
  }
}

class ForbiddenError extends AppErrors {
  constructor(message: string, code = 'FORBIDDEN') {
    super(message, 403, code);
  }
}

class NotFoundError extends AppErrors {
  constructor(message: string, code = 'NOT_FOUND') {
    super(message, 404, code);
  }
}