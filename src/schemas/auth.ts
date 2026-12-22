import { z } from "zod";

const email = z.email().max(320).transform((v) => v.toLowerCase());

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export const signupSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email,
  password: z.string().min(8).max(128),
});
export const emailSchema = z.object({ email });
export const passwordSchema = z.object({ password: z.string().min(8).max(128) });
export const ownPasswordSchema = passwordSchema.extend({ repeatPassword: z.string().max(200) });
export const currentPasswordSchema = z.object({ password: z.string().min(1).max(200) });
export const codeSchema = z.object({
  // "123 456" from the phone, or a spare code such as "aBcDe-12345"
  code: z.string().transform((v) => v.replace(/\s/g, "")).pipe(z.string().min(6).max(40)),
  trustDevice: z.string().optional().transform((v) => v === "on"),
});
