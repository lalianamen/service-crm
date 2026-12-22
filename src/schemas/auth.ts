import { z } from "zod";

const email = z.email().max(320).transform((v) => v.toLowerCase());

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export const signupSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email,
  password: z.string().min(8).max(72),
});
export const emailSchema = z.object({ email });
export const passwordSchema = z.object({ password: z.string().min(8).max(72) });
