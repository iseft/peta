import { appConfigSchema, LOCAL_AUTH_SECRET } from './app-config.schema';

const requiredConfig = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5435/peta',
  BETTER_AUTH_SECRET: LOCAL_AUTH_SECRET,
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

  it('refuses the local auth secret on Railway', () => {
    expect(() =>
      appConfigSchema.parse({
        ...requiredConfig,
        RAILWAY_ENVIRONMENT_NAME: 'production',
      }),
    ).toThrow();
  });

  it('drops variables it does not declare', () => {
    const config = appConfigSchema.parse({
      ...requiredConfig,
      UNDECLARED: 'x',
    });

    expect(config).not.toHaveProperty('UNDECLARED');
  });
});
