import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ErrorCode =
  | "INVALID_INPUT"
  | "UNSUPPORTED_FILE"
  | "FILE_TOO_LARGE"
  | "UNREADABLE_DOCUMENT"
  | "UNAUTHORIZED_SESSION"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "SARVAM_CREDITS_EXHAUSTED"
  | "SARVAM_UPSTREAM_ERROR"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly retryable: boolean;

  constructor(code: ErrorCode, message: string, status: number, retryable = false) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export function errorResponse(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, retryable: err.retryable } },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_INPUT" satisfies ErrorCode,
          message: err.issues[0]?.message ?? "Invalid request payload.",
          retryable: false,
        },
      },
      { status: 400 }
    );
  }
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR" satisfies ErrorCode,
        message: "Something went wrong on the server. Please retry.",
        retryable: true,
      },
    },
    { status: 500 }
  );
}
