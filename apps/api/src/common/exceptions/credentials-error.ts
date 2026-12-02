// A wrong Auth Hash, Recovery Proof or Invite. Deliberately vague, so the
// response never says which part was wrong or whether the email exists.
export class CredentialsError extends Error {
  constructor(message = 'Invalid credentials') {
    super(message);
    this.name = 'CredentialsError';
  }
}
