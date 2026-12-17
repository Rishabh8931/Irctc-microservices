export interface ApiResponseOptions {
  message?: string;
  code?: string | null;
}

export interface PaginationMetadata {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedData<T> {
  items: readonly T[];
  pagination: Readonly<PaginationMetadata>;
}

export class ApiResponse<T = unknown> {
  public readonly success: boolean;
  public readonly message: string;
  public readonly data: T | null;
  public readonly code: string | null;

  private constructor(
    success: boolean,
    message: string,
    data: T | null,
    code: string | null,
  ) {
    this.success = success;
    this.message = message;
    this.data = data;
    this.code = code;
    Object.freeze(this);
  }

  static ok<T>(
    data: T | null,
    options: ApiResponseOptions = {},
  ): ApiResponse<T> {
    return new ApiResponse(
      true,
      options.message ?? 'Request successful',
      data,
      options.code ?? null,
    );
  }

  static created<T>(
    data: T | null,
    options: ApiResponseOptions = {},
  ): ApiResponse<T> {
    return new ApiResponse(
      true,
      options.message ?? 'Resource created successfully',
      data,
      options.code ?? null,
    );
  }

  static accepted<T = null>(
    data: T | null = null,
    options: ApiResponseOptions = {},
  ): ApiResponse<T> {
    return new ApiResponse(
      true,
      options.message ?? 'Request accepted',
      data,
      options.code ?? null,
    );
  }

  static paginated<T>(
    items: readonly T[],
    pagination: PaginationMetadata,
    options: ApiResponseOptions = {},
  ): ApiResponse<PaginatedData<T>> {
    const data: PaginatedData<T> = {
      items,
      pagination: Object.freeze({ ...pagination }),
    };

    return new ApiResponse(
      true,
      options.message ?? 'Request successful',
      data,
      options.code ?? null,
    );
  }

  static fail(
    message: string,
    code: string | null = null,
  ): ApiResponse<null> {
    return new ApiResponse(false, message, null, code);
  }
}

