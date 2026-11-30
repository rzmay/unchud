---
title: Unchud Privacy Policy
---

# Unchud Privacy Policy

Last updated November 30, 2026.

This policy explains how the Unchud desktop app and this project site handle your data. Unchud runs on your computer and stores your workspace there. The desktop app has no Unchud-hosted account, workspace sync, or analytics service.

## Your workspace

Unchud stores the information you enter, import, or generate in the app. This includes resumes and attachments, applicant facts and answers, profile links and snapshots, portfolio records, notes, campaigns, run results, and application history. Imported files are copied into the local library. Files you export are saved to locations you choose.

Features that use AI send relevant information to the selected Ollama model on your computer. Unchud uses inference to generate drafts and extract reusable writing traits and does not train models on your data. Reviewed writing traits stay in your workspace until you clear them.

## Google accounts

Google connections are optional. Google handles sign-in and consent in your browser. Unchud saves the granted refresh token locally using the operating system's secure storage where available. It sends the token to Google to obtain access for the connection you authorized.

- **Gmail.** Unchud searches the mailbox when you ask it to review application email. It reads message identifiers, dates, and sender and subject headers for your review. If you save an application event, the confirmed details and the Gmail message identifier are retained in your local history. If you separately opt in to writing-style analysis, Unchud reads a small set of recent work-related sent messages, cleans the samples, and analyzes them with the local model. The app uses message bodies for the current analysis and saves reusable writing traits only if you confirm them.
- **Google Calendar.** Unchud sends the calendar identifiers and time window you select to Google and reads free/busy intervals to suggest interview times. It uses the returned intervals for the current availability check.

Unchud sends Google credentials and API requests directly between your computer and Google. Unchud does not upload your Google user data to its own servers, provide it to advertisers or data brokers, or send it to a hosted AI provider. Unchud's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including its Limited Use requirements. [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) · [Google Workspace developer policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)

## Other services and the project website

When you ask Unchud to search a public Greenhouse board, it sends Greenhouse the board identifier. When you search public careers pages or refresh a supported public profile, the app retrieves public pages from their hosts. Research briefs and applicant criteria are processed locally and are not sent to job sites. Skill lookups and runtime downloads contact the relevant repository, registry, or software publisher. Those services receive ordinary request information, such as your IP address. Profile signup and publication take place on the platform's website in your browser.

Vercel hosts this project site and handles the requests needed to serve it. The site asks GitHub for public release information and links to installers hosted by GitHub. GitHub hosts the project repository, where issues can be public. Each provider handles requests under its privacy policy. [Vercel Privacy Policy](https://vercel.com/legal/privacy-policy) · [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)

## Retention and deletion

Your computer retains workspace records until you delete them in the app or remove its local data. For Google, use **Settings → Permissions and accounts → Disconnect locally** to remove the saved connection and use your Google Account's third-party connections settings to revoke its access at Google. Disconnecting leaves application records and writing traits you previously chose to save. Clear saved traits under **Applicant profile → Writing style**.

Use **Settings → Local data → Open local data folder** to find your career workspace. To remove that workspace, quit Unchud and move its `career` folder to the Trash. This removes locally stored career records, file copies, generated variants, and Google grants from the app. Exports, backups, and data held by third-party services have their own storage and deletion controls. [Google Account connections](https://myaccount.google.com/connections)

## Contact and changes

For questions about this policy, contact the maintainers through the [Unchud project](https://github.com/rzmay/unchud). Leave sensitive account or workspace details out of public posts. When this policy changes, the revised version and its update date will appear on this page.
