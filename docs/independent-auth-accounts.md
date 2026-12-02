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