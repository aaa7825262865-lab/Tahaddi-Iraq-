# Independent player accounts per sign-in method

## Product rule

Each sign-in method is a separate player account, even when the same person uses multiple methods:
- Email/password
- Google
- Facebook
- Iraqi phone verified by WhatsApp OTP

Every distinct Auth user must receive its own `profiles` row and `wallets` row through the existing `auth.users` trigger. Do not merge player balances, referrals, attempts, or withdrawal records.

## Important Supabase Auth limitation

The current app uses one Supabase Auth project and calls `signInWithOAuth` for Google and Facebook. Supabase Auth automatically links OAuth identities that return the same email address to an existing user. Therefore, a Google or Facebook login that returns the same verified email as an existing email/password account may be attached to that existing Auth user rather than creating a second user.

This behavior is performed by Supabase Auth; changing the client-side sign-in call or the profile/wallet trigger does not disable it. The trigger only creates one profile and wallet per actual Auth user.

Official documentation:
- https://supabase.com/docs/guides/auth/identities
- https://supabase.com/docs/guides/auth/auth-identity-linking

## Do not claim strict separation yet

The current implementation is NOT verified to satisfy the product rule for same-email OAuth logins. Do not deploy or announce that it does.

## Safe implementation paths to evaluate

1. Prove whether built-in Google and Facebook providers can be configured to omit email and still complete Supabase Auth reliably. This must be tested in an isolated, non-production environment with the exact provider configuration. Do not assume that removing an OAuth scope is supported or sufficient.
2. If the built-in providers cannot omit email, design a separate authentication boundary for each provider and a trusted server-side identity-to-player mapping. This requires an explicit architecture for JWT validation, RLS, account IDs, and wallet ownership; do not implement it by simply adding more Auth projects or by trusting client-supplied IDs.

## Existing database behavior

The current public.handle_new_user() trigger inserts a profile using new.id and a wallet using the same Auth user ID. profiles.phone is nullable and unique; wallets.user_id is the primary key. This is appropriate for separate accounts once Supabase Auth actually creates separate Auth users.

## Release gates

- Confirm distinct Auth user IDs for email, Google, Facebook, and phone signups, including repeated same-person and same-email test cases where applicable.
- Confirm each new Auth user gets exactly one profile and one wallet.
- Confirm one account cannot read or mutate another account's profile, wallet, attempts, referrals, or withdrawals.
- Confirm persistent sessions restore the correct account after app restart.
- Keep all tests isolated from production users and balances.

## Follow-up verification (2026-12-02)

The current Supabase Identity Linking documentation still describes automatic linking by matching email and documents manual linking as a separate beta feature. It does not document a project setting that disables automatic linking for the built-in Google and Facebook providers.

The Supabase Auth changelog through 2.199.0 (2026-11-25) includes improvements to custom OAuth providers, but those release notes do not establish a switch to disable built-in-provider automatic linking. Do not treat custom OIDC provider support as proof that Google/Facebook built-in login can create a separate Auth user with the same email.

The connected Supabase management tools available for this project expose project/database/function operations but no Auth-provider configuration read/write operation. No provider settings were changed during this review.

Official references checked:
- https://supabase.com/docs/guides/auth/auth-identity-linking (updated 2026-11-24)
- https://supabase.com/docs/guides/auth/identities (updated 2026-11-24)
- https://github.com/supabase/auth/blob/master/CHANGELOG.md (latest inspected release 2.199.0, 2026-11-25)

## Decision before implementation

Do not alter the built-in Google/Facebook scopes or deploy a custom auth gateway as an experiment in production. First select and design a supported architecture that can guarantee a distinct trusted Auth subject for each provider, then test it away from production. Until that is completed, strict account separation is supported by the database trigger only when Auth creates distinct users; it is not guaranteed for same-email OAuth sign-ins.
