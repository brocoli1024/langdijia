import { createHash, timingSafeEqual } from "node:crypto";
import { operation } from "@/server/log";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { z } from "zod";
import { db } from "@/server/db";
import { secret } from "@/server/secrets";
import { allow } from "@/server/rate";
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: secret("AUTH_SECRET"),
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/auth/login" },
  callbacks: {
    async jwt({ token, user }) {
      if (!token.sub) return null;
      const row = await db.user.findUnique({
        where: { id: token.sub },
        select: { passwordHash: true, suspendedAt: true, tokenVersion: true },
      });
      if (!row || row.suspendedAt) return null;
      const stamp = createHash("sha256").update(row.passwordHash).digest("hex");
      if (user) {
        const authUser = user as typeof user & {
          passwordStamp?: string;
          tokenVersion?: number;
        };
        token.passwordStamp = authUser.passwordStamp;
        token.tokenVersion = authUser.tokenVersion ?? 0;
      }
      const tokenVersion =
        typeof token.tokenVersion === "number" ? token.tokenVersion : 0;
      return token.passwordStamp === stamp && tokenVersion === row.tokenVersion
        ? token
        : null;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
  events: {
    signIn() {
      operation("sign_in", "ok");
    },
    signOut() {
      operation("sign_out", "ok");
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(input, request) {
        const parsed = z
          .object({
            email: z.email().toLowerCase(),
            password: z.string().min(1).max(128),
          })
          .safeParse(input);
        if (
          !parsed.success ||
          !allow("login:" + parsed.data.email, 12, 300000) ||
          !allow(
            "ip:" + (request.headers.get("x-real-ip") || "local"),
            120,
            60000,
          )
        )
          return null;
        const u = await db.user.findUnique({
          where: { email: parsed.data.email },
        });
        if (!u || u.suspendedAt) return null;
        const hostedDemo = process.env.RENDER === "true" && u.isDemo;
        const hostedAdmin =
          hostedDemo && u.id === "demo-admin" && u.role === "ADMIN";
        if (
          hostedAdmin ||
          (hostedDemo && u.id === "demo-staff" && u.role === "SHELTER_STAFF")
        ) {
          const password = hostedAdmin
            ? process.env.DEMO_ADMIN_PASSWORD
            : process.env.DEMO_STAFF_PASSWORD;
          if (
            hostedAdmin &&
            (!password ||
              password.length < 24 ||
              password === process.env.DEMO_STAFF_PASSWORD)
          )
            return null;
          const digest = (value: string) =>
            createHash("sha256").update(value).digest();
          if (
            !password ||
            !timingSafeEqual(digest(password), digest(parsed.data.password))
          )
            return null;
        } else {
          if (hostedDemo && (u.id !== "demo-adopter" || u.role !== "ADOPTER"))
            return null;
          if (!(await compare(parsed.data.password, u.passwordHash)))
            return null;
        }
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          tokenVersion: u.tokenVersion,
          passwordStamp: createHash("sha256")
            .update(u.passwordHash)
            .digest("hex"),
        };
      },
    }),
  ],
});
