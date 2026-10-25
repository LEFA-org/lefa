import { z } from 'zod';

export const SignupBody = z.object({
  email: z.email().max(254),
  password: z.string().min(10, '비밀번호는 10자 이상이어야 합니다.').max(200),
  displayName: z.string().trim().min(1).max(60),
  handle: z.string().regex(/^[a-z0-9_]{3,30}$/, '영문 소문자/숫자/밑줄 3~30자'),
});
export const LoginBody = z.object({ email: z.email(), password: z.string().min(1).max(200) });
export const ProfileBody = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  bio: z.string().max(500).optional(),
  avatarAssetId: z.uuid().nullable().optional(),
});

export type SignupInput = z.infer<typeof SignupBody>;
export type LoginInput = z.infer<typeof LoginBody>;
export type ProfileInput = z.infer<typeof ProfileBody>;
