import { renderDeleteAccount, renderPrivacyPolicy } from './legal-pages';

describe('legal pages', () => {
  it('names the support email when set', () => {
    expect(renderPrivacyPolicy('help@example.com')).toContain(
      'mailto:help@example.com',
    );
    expect(renderDeleteAccount('help@example.com')).toContain(
      'mailto:help@example.com',
    );
  });

  it('falls back to the Play listing without one', () => {
    expect(renderPrivacyPolicy(undefined)).not.toContain('mailto:');
    expect(renderPrivacyPolicy(undefined)).toContain('Google Play page');
  });
});
