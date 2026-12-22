# Phone OTP authentication

## Implemented on the development branch

- Phone sign-in and account creation use Supabase Auth `signInWithOtp({ phone, options: { shouldCreateUser: true } })`.
- The user enters the six-digit code and the app calls `verifyOtp({ phone, token, type: "sms" })`.
- Iraqi numbers are normalized to E.164 (`+9647XXXXXXXXX`).
- An existing device-bound anonymous session can be upgraded in place with `updateUser({ phone })`, then verified with OTP type `phone_change`. This keeps the same Auth user ID, wallet, referrals, and history.
- The previous custom WhatsApp OTP for withdrawal verification remains separate. Completing phone sign-in does not bypass the additional WhatsApp verification required before withdrawal.
- No account merging between email, Google, Facebook, and phone providers is implemented or implied.

## Required Supabase dashboard setup before live testing

1. Open Authentication → Sign In / Providers → Phone and enable phone sign-ups.
2. Configure an SMS provider supported by Supabase Auth (for example Twilio, MessageBird, or Vonage) and store credentials only in Supabase's protected provider settings/secrets.
3. Set OTP expiry and rate limits appropriate for production; retain the six-digit OTP requirement.
4. If using WhatsApp as the phone-auth delivery channel, Supabase's current native phone-login documentation supports WhatsApp only with Twilio or Twilio Verify. The existing custom Dwilio WhatsApp endpoint used for withdrawal verification is a separate integration and is not automatically a Supabase Auth SMS provider.
5. Test using a dedicated test phone number and isolated test account. Never use a player's real wallet or attempt for testing.
6. Remove temporary test OTP numbers before production launch.

## Important existing-account behavior

- A signed-in anonymous account can be upgraded from inside the app. Its user ID and associated data remain the same after successful phone verification.
- An anonymous account that has already lost its session cannot be recovered by phone number alone. The app must not guess, merge, or transfer its wallet to a new account.
- Email, Google, Facebook, and phone sign-ins remain separate Auth identities unless a separately reviewed and explicitly approved account-linking feature is implemented.

## Current release status

- Code and UI changes are on `codex/integration-and-safety-fixes` only.
- Supabase production Auth settings have not been changed; the Phone provider remains to be enabled and configured by an authorized project owner.
- Live OTP delivery and verification have not yet been tested.
- The GitHub Actions checks are the required next gate. A successful static check is not a live SMS delivery test.
- Do not merge the Draft PR or deploy to production until provider setup, isolated OTP tests, account-upgrade tests, and the remaining release checks are complete.

## Google and Facebook OAuth setup

- The app's Google and Facebook buttons call Supabase Auth `signInWithOAuth` and return to the app origin.
- In Supabase Authentication → Sign In / Providers, enable Google and Facebook only after the provider apps are created.
- Create a Google OAuth web client and a Meta/Facebook Login app. Add the Supabase project's Auth callback URL to each provider's allowed redirect/callback URLs, and configure the app origin in Supabase's URL Configuration allow-list.
- Store provider client IDs and secrets in Supabase Auth provider settings only; never put client secrets in `app.js` or the browser.
- The exact redirect/callback URL must be copied from the Supabase provider settings for this project. Do not guess or hardcode a callback URL.
- Email/password, phone OTP, Google and Facebook sign-ins create/use separate Auth identities. There is no automatic wallet or account linking.
- Test each provider with an isolated account and verify the resulting profile and wallet are newly provisioned. Do not test with a production player's account.
