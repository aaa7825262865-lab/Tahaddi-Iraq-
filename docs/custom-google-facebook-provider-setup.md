# Custom Google and Facebook providers — setup worksheet

## Goal

Evaluate custom OAuth providers for independent player accounts. This is a setup worksheet, not authorization to change production. Keep built-in Google/Facebook providers and the app's current login calls unchanged until the isolated tests pass.

## Supabase project

Project ref: `xlrqnpsrprgxtgnbpmph`

Dashboard route: Authentication → Sign In / Providers → New Provider.

Supabase's current documentation states that custom provider identifiers must start with `custom:`, and Free projects can add up to three custom providers. It documents `email_optional: true` for both OAuth2 and OIDC. Confirm the current dashboard form exposes the same setting before saving.

## Google custom OIDC candidate

- Identifier: `custom:google-independent`
- Display name: `Google (separate account)`
- Provider type: OIDC / Auto-discovery
- Issuer: `https://accounts.google.com`
- Scopes: `openid profile` only
- Email optional: `true`
- Client ID / Client Secret: obtain from the Google Cloud OAuth client; enter only in the trusted Supabase dashboard.
- User identity claim to verify: `sub`

Google's official OIDC documentation says `openid profile` requests profile claims and adding `email` is what requests the email claim. Its UserInfo endpoint is `https://openidconnect.googleapis.com/v1/userinfo`, and `sub` is the stable unique Google account identifier.

Google Cloud Console checklist:
1. Select the correct Google Cloud project and OAuth consent configuration.
2. Create or select a Web application OAuth client.
3. After Supabase creates the custom provider, copy its exact displayed callback URL.
4. Add that exact URL as an authorized redirect URI in Google Cloud Console.
5. Do not add email scope to the Supabase provider configuration.
6. Keep the client secret out of GitHub, frontend code, and chat.

## Facebook custom OAuth2 candidate

- Identifier: `custom:facebook-independent`
- Display name: `Facebook (separate account)`
- Provider type: OAuth2 / Manual configuration
- Authorization URL: `https://www.facebook.com/v27.0/dialog/oauth`
- Token URL: `https://graph.facebook.com/v27.0/oauth/access_token`
- UserInfo URL: `https://graph.facebook.com/v27.0/me?fields=id,name`
- Scopes: `public_profile` only
- Email optional: `true`
- User identity field to verify: `id` (Meta app-scoped user ID)

Meta for Developers checklist:
1. Select the correct Meta app and confirm Facebook Login is configured.
2. In Supabase, create the custom OAuth2 provider with the endpoints/scopes above, subject to confirming the Graph API version supported by the Meta app at setup time.
3. Copy the exact callback URL displayed by Supabase.
4. Add that exact URL to the Facebook Login Valid OAuth Redirect URIs in the Meta app.
5. Do not request the `email` permission.
6. Keep the App Secret out of GitHub, frontend code, and chat.

Meta's official Graph API reference states that `public_profile` supports the User ID and public profile fields. The User ID is app-scoped, so treat it as the stable identity for this Meta app; do not expect it to match IDs from other Meta apps.

## Critical safety checks before app integration

1. Supabase must return a different Auth user ID for custom Google than for the existing email/password account, even when the human tester is the same.
2. Supabase must return a different Auth user ID for custom Facebook than for the other methods.
3. Repeat sign-in with the same Google account and same Facebook account; each must return its own original Auth user ID.
4. Inspect identity records in the isolated environment to ensure no other provider identity was attached.
5. Verify one profile and one wallet per distinct Auth user ID.
6. Verify RLS prevents cross-account reads and writes.
7. Verify the app can start and restore sessions for each separate account.
8. If any email claim unexpectedly appears or any identity is linked, stop. Do not integrate the custom provider into the app.

## Client integration — only after the tests pass

Use the custom provider identifiers, not the built-in names:

```js
await supabase.auth.signInWithOAuth({
  provider: 'custom:google-independent',
  options: { redirectTo: window.location.origin }
})

await supabase.auth.signInWithOAuth({
  provider: 'custom:facebook-independent',
  options: { redirectTo: window.location.origin }
})
```

Do not make this code change until both custom providers exist and the identity-separation tests have passed. Confirm the Supabase JS version accepts custom provider identifiers in the installed client; the official custom-provider guide documents this sign-in pattern.

## Administrative credential boundary

Creating providers through the Supabase Auth admin API requires privileged credentials. Never use a service-role/secret key in `app.js`, browser code, GitHub, or this chat. Use the Supabase dashboard or a trusted server-side administrative environment. No provider has been created by this worksheet.

## Current status

- [ ] Google Cloud OAuth client confirmed
- [ ] Meta app / Facebook Login configuration confirmed
- [ ] Custom Google provider created in isolated setup
- [ ] Custom Facebook provider created in isolated setup
- [ ] Exact callback URLs registered
- [ ] Email-optional behavior verified for both
- [ ] Stable subject / ID verified for both
- [ ] Separate Auth user IDs verified
- [ ] Profile, wallet, and RLS isolation verified
- [ ] App integration approved
- [ ] Production changes approved
