import { appConfigSchema } from './app-config.schema';

const requiredConfig = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5435/teresa',
  BETTER_AUTH_SECRET: 'x'.repeat(64),
  BETTER_AUTH_URL: 'http://localhost:3000',
};

describe('appConfigSchema', () => {
  it('defaults the port when none is given', () => {
    expect(appConfigSchema.parse(requiredConfig).PORT).toBe(3000);
  });

  it('refuses to boot without an auth secret', () => {
    const { BETTER_AUTH_SECRET: _secret, ...config } = requiredConfig;

    expect(() => appConfigSchema.parse(config)).toThrow();
  });

  it('drops variables it does not declare', () => {
    const config = appConfigSchema.parse({
      ...requiredConfig,
      UNDECLARED: 'x',
    });

    expect(config).not.toHaveProperty('UNDECLARED');
  });
});
