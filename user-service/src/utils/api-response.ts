export class ApiResponse<T = unknown> {
  public readonly success: boolean;
  public readonly message: string;
  public readonly data: T | null;
  public readonly code: string | null;

  constructor(
    success: boolean,
    message: string,
    data: T | null = null,
    code: string | null = null,
  ) {
    this.success = success;
    this.message = message;
    this.data = data;
    this.code = code;
  }

  static ok<T>(data: T, message = 'Request successful', code : string | null): ApiResponse<T> {
    return new ApiResponse(true, message, data, code);
  }

  static fail(message: string, code: string): ApiResponse<null> {
    return new ApiResponse(false, message, null, code);
  }
}
