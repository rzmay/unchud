# Google integrations

Connect Gmail and Calendar separately from **Integrations**. Each connection requests its own read-only scope and saves its refresh token on the Mac using Keychain-backed encryption. Google hosts sign-in and consent in the system browser. Unchud uses PKCE and a temporary loopback callback. **Disconnect locally** removes the saved grant. To revoke the grant at Google, use your Google Account's third-party connections page. [Desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) · [Google Account connections](https://myaccount.google.com/connections)

## Set up Google for your own build

1. Create a project in Google Cloud and enable the Gmail and Google Calendar APIs for the features you want.
2. In **Google Auth Platform**, configure **Branding**, select **External** under **Audience** for users outside your Workspace organization, and add designated test users while the app is in **Testing**. Refresh tokens for these scopes in External Testing expire after seven days.
3. Under **Data Access**, declare the scopes the app uses. Gmail uses `https://www.googleapis.com/auth/gmail.readonly`. Calendar uses `https://www.googleapis.com/auth/calendar.freebusy`.
4. Under **Clients**, create a **Desktop app** client and download its JSON. Store it in the ignored `.local/` directory or outside the checkout.
5. Open **Integrations**, select **Choose OAuth client file** in the relevant panel, and sign in through the browser.

[Google Auth Platform setup](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Google authorization and token expiration](https://developers.google.com/identity/protocols/oauth2)

## Distribute Unchud to other people

Use a dedicated production project and a Desktop app client owned by the publisher. The installer can carry this client. Each person clicks **Connect Google** and consents with their own account. For development and self-hosted builds, `npm run package` omits the publisher client unless a file is passed explicitly.

```sh
UNCHUD_GOOGLE_DESKTOP_CLIENT_FILE="$PWD/.local/production-desktop-client.json" npm run package
```

The packager validates the Desktop client file and includes only its client ID and paired desktop client secret. Google treats installed apps as public clients, so anyone with the installer can extract these values. The publisher client identifies the app. Every user still grants account access individually. [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)

| Can be public                                                                                                             | Keep out of Git                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source code, the logo, OAuth scope names, public release client ID, setup instructions, and the production privacy policy | Downloaded OAuth JSON, local environment files, web application client secrets, service account keys, access and refresh tokens, private signing assets, and user data |

The repo ignores `.local/`, downloaded `client_secret*.json` files in the root, and local root `.env` files. Use `.local/` even if Google or a credential manager gives the file a different name. Release automation can materialize the production Desktop client file from its protected configuration at build time. Supply signing credentials through the release environment according to the signing provider’s instructions.

Before distributing Gmail access, complete Google’s production verification for the restricted `gmail.readonly` scope. Publish the app homepage and a privacy policy that covers Google data use and Limited Use. Google requires a security assessment when restricted data is accessed from or through a third-party server. The app currently processes optional writing samples on the user’s Mac. Include that use in the verification submission. For releases using AI tools to obtain Workspace data, review the Workspace AI Tools Addendum, which takes effect February 1, 2027. Google specifies MCP or its Workspace CLI for covered access. [Restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) · [Google Workspace user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) · [Workspace access requirements](https://developers.google.com/workspace/guides/quota-usage-tiers)

### Publish the verification pages

The repository contains the [homepage](index.md), [privacy policy](privacy.md), and [terms of use](terms.md). After pushing to `rzmay/unchud`, open **Settings → Pages** and set **Deploy from a branch** to **main** and **/docs**. GitHub Pages normally serves the project at `https://rzmay.github.io/unchud/`, with the policy at `privacy.html` and terms at `terms.html`.

Before submitting in Google Auth Platform, verify ownership of the domain used for all three URLs in Search Console. A custom domain that you control can point to the same GitHub Pages site and gives you control of DNS verification. Use the resulting public homepage, policy, and terms URLs in **Branding**, and add your support email. [GitHub Pages publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [GitHub Pages custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [Google brand verification](https://developers.google.com/identity/verification/authentication-verification)

## Review Gmail application messages

Choose a date range and optionally enter an employer. Unchud fetches up to 30 matches and requests sender and subject headers. Select a message, confirm employer, role, and requisition ID if available, then save the event. Unchud uses the Gmail message ID to deduplicate imports. The separate writing-style workflow in **Applicant profile** can read up to eight work-related sent messages after the user selects that option. A local model extracts editable writing traits. [Gmail message list API](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)

## Find an interview time

Enter calendar IDs such as `primary`, select a working window in your configured system timezone, and provide interview duration and a buffer. Unchud returns candidate time slots outside existing events. Availability is a point-in-time view. [Google Calendar free/busy API](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query)
