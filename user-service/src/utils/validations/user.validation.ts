import { z } from "zod";

export const userValidationSchema = z.object({
  firstName: z
    .string()
    .min(1, "First name is required")
    .describe("First name is required"),
  lastName: z
    .string()
    .min(1, "Last name is required")
    .describe("Last name is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long")
    .describe("Password must be at least 8 characters long"),
  email: z
    .email("Invalid email address")
    .describe("Email address must be valid"),
});

export const registrationValidationSchema = userValidationSchema
  .extend({
    confirmPassword: z
      .string()
      .min(8, "Confirm password must be at least 8 characters long"),
  })
  .refine(({ password, confirmPassword }) => password === confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .transform(({ confirmPassword: _confirmPassword, ...userData }) => userData);

export const otpVerificationSchema = z.object({
  otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

export type UserType = z.infer<typeof userValidationSchema>;
