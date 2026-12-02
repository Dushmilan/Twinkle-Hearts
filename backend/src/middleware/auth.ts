import type { Context, Next } from 'hono';
import { verifyToken } from '../lib/jwt.js';
import { getCacheRepository } from '../lib/cache/index.js';
import { UnauthorizedError, ForbiddenError } from './errorHandler.js';
import { getPrismaRepository } from '../lib/prisma.js';
import type { Env, Variables, UserInfo } from '../types.js';

type AuthContext = { Bindings: Env; Variables: Variables };

export async function authenticate(c: Context<AuthContext>, next: Next) {
  try {
    const authHeader = c.req.header('authorization');
    if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedError('No token provided');
    }

    const token = authHeader.substring(7);
    const payload = await verifyToken<any>(
      token,
      c.env.JWT_PRIVATE_KEY,
      c.env.JWT_PUBLIC_KEY
    );

    if (!payload) {
      throw new UnauthorizedError('Invalid token');
    }

    const cache = getCacheRepository(c.env.KV);
    const session = await cache.getSession(payload.sessionId);
    let role = session?.role;

    if (!session || !role) {
      const prisma = getPrismaRepository(c.env.DB);
      const dbSession = await prisma.session.findUnique({
        where: { id: payload.sessionId },
        select: {
          userId: true,
          expiresAt: true,
          user: { select: { role: true, isActive: true } },
        },
      });

      if (!dbSession || new Date(dbSession.expiresAt) < new Date()) {
        throw new UnauthorizedError('Session expired');
      }

      if (!dbSession.user.isActive) {
        throw new UnauthorizedError('Account is deactivated');
      }

      role = dbSession.user.role;
      await cache.setSession(payload.sessionId, { userId: dbSession.userId, role });
    }

    c.set('user', {
      userId: payload.sub || payload.userId,
      email: payload.email,
      // Authorization uses the session role, never the JWT claim, so a role
      // change or deactivation takes effect without waiting for token expiry.
      role,
      sessionId: payload.sessionId,
    });

    await next();
  } catch (error) {
    if (error instanceof UnauthorizedError) throw error;
    throw new UnauthorizedError('Authentication failed');
  }
}

export function requireRole(...roles: string[]) {
  return async (c: Context<AuthContext>, next: Next) => {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError('Authentication required');
    if (!roles.includes(user.role)) {
      throw new ForbiddenError(`Access denied. Required roles: ${roles.join(', ')}`);
    }
    await next();
  };
}

export const requireAdmin = requireRole('ADMIN');
