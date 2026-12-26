# Independent authentication accounts — verification matrix

## Non-negotiable product rule

Each sign-in method creates and retains a separate player account, even when the same person controls all methods:

- Email/password
- Google
- Facebook
- Iraqi phone number verified by WhatsApp OTP

Do not link identities, merge accounts, transfer balances, or combine histories.

## Current implementation boundary

This document is a test plan only. It does not change Supabase Auth settings, production data, application login code, or deployed functions. Custom OAuth providers using `email_optional: true` are a candidate approach, not yet proven on this project.

## Preconditions before configuring a provider

1. Create a custom Google OIDC provider and a custom Facebook OAuth2 provider in Supabase Auth using secure administrative access.
2. Configure Google to request only `openid profile`; do not request `email`.
3. Configure Facebook to request only `public_profile`; do not request `email`.
4. Set `email_optional: true` for each custom provider.
5. Confirm each provider's userinfo response supplies a stable, provider-specific subject/user ID.
6. Confirm Supabase does not attach either custom provider identity to an existing account with the same email address.
7. Add the exact callback URLs displayed by Supabase to the respective Google and Meta developer consoles.
8. Keep the existing built-in providers unchanged until the full test matrix passes.

Do not place Supabase secret/service-role keys in browser code, source control, or chat. Do not share provider client secrets in chat.

## Test environment and safety

- Use a dedicated non-production test project or an explicitly isolated test setup.
- Do not create test users or test attempts in production.
- Do not alter existing player balances, referrals, answer events, or withdrawal requests.
- Record test Auth user IDs and provider identity subjects using non-sensitive test accounts.
- Never log OTP values, access tokens, refresh tokens, client secrets, or authorization headers.

## Required test matrix

| ID | Test | Expected result |
|---|---|---|
| AUTH-01 | Register with email/password | A new Auth user ID is created. |
| AUTH-02 | Sign in with Google custom provider | A separate Auth user ID is created, even if Google returns an email already used by AUTH-01. |
| AUTH-03 | Sign in with Facebook custom provider | A separate Auth user ID is created, even if Facebook account belongs to the same tester. |
| AUTH-04 | Verify Iraqi phone using WhatsApp OTP | A separate Auth user ID is created, independent of the email/Google/Facebook users. |
| AUTH-05 | Repeat sign-in with the same method and same provider account | The same Auth user ID is returned; no duplicate account is created. |
| AUTH-06 | Sign in with a different Google account | A different Auth user ID is created. |
| AUTH-07 | Inspect identities | No cross-provider identity linking is present. |
| DATA-01 | Inspect profile rows | Each Auth user ID has its own profile row. |
| DATA-02 | Inspect wallet rows | Each Auth user ID has its own wallet row; no shared wallet. |
| DATA-03 | Inspect answer history | Each account sees only its own answer history. |
| DATA-04 | Inspect referrals | Referral ownership and rewards remain account-specific. |
| DATA-05 | Inspect withdrawal requests | Requests remain attached to the requesting account only. |
| RLS-01 | Attempt to read another test user's profile/wallet/history | Access is denied by RLS. |
| RLS-02 | Attempt to update another test user's records | No rows are changed; access is denied. |
| SESSION-01 | Sign out from one account and sign in with another provider | The active session changes to the selected independent account. |
| REG-01 | Repeat all tests after refresh/reopen | Session persistence works without cross-account switching. |

## Pass/fail criteria

The design passes only if all four methods yield distinct Auth user IDs for the same tester, repeated use of a method returns its original user ID, and each user has isolated profile, wallet, answer history, referrals, and withdrawal records.

Any unexpected identity linking, shared data, or RLS access is an immediate failure. Stop and do not switch the application buttons to custom providers.

## Rollback

If any test fails, leave the current application login buttons and existing provider configuration unchanged. Disable only the newly added test custom provider in the isolated test environment, investigate the identity behavior, and repeat tests before considering any production change.

## Current status

- [ ] Custom Google provider created
- [ ] Custom Facebook provider created
- [ ] Provider callback URLs configured
- [ ] Email-optional behavior verified
- [ ] Independent Auth IDs verified
- [ ] Profile/wallet isolation verified
- [ ] RLS isolation verified
- [ ] Application integration tested
- [ ] Production change approved

No item above is marked complete by this planning document.
