import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';

function buildContext(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let getSession: jest.Mock;
  let guard: AuthGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    getSession = jest.fn();
    guard = new AuthGuard(
      reflector as unknown as Reflector,
      {
        api: { getSession },
      } as never,
    );
  });

  it('lets a public route through without a session', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    await expect(
      guard.canActivate(buildContext({ headers: {} })),
    ).resolves.toBe(true);
    expect(getSession).not.toHaveBeenCalled();
  });

  it('refuses an undecorated route without a session', async () => {
    getSession.mockResolvedValue(null);

    await expect(
      guard.canActivate(buildContext({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('puts the user id on the request for a valid session', async () => {
    getSession.mockResolvedValue({ user: { id: 'user-1' } });
    const request = { headers: { cookie: 'teresa.session_token=abc' } };

    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(request).toHaveProperty('userId', 'user-1');
    const headers = getSession.mock.calls[0][0].headers as Headers;
    expect(headers.get('cookie')).toBe('teresa.session_token=abc');
  });
});
