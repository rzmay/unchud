# Google integrations

Connect Gmail and Calendar separately from **Integrations**. Each connection has its own permission and encrypted local refresh token. Google hosts sign-in and consent in the system browser. Unchud uses PKCE and a temporary loopback callback. Disconnect locally to remove the saved credentials. Use your Google Account's third-party access settings to revoke access on Google's side.

## Set up a desktop OAuth client

1. Create or select a project in Google Cloud Console.
2. Enable the Gmail API and Google Calendar API for the connections you need.
3. Configure the OAuth consent screen and add your Google account as a test user if required by the project.
4. Create an OAuth client of type **Desktop app**.
5. Enter the desktop client ID and client secret in the relevant Unchud connection panel. Approve the read-only scope in the browser. Verify that the desktop panel reports the connection as saved.

Production deployment may require Google verification, especially for Gmail access. [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)

## Review Gmail application messages

Choose a date range and optionally enter an employer. Unchud fetches up to 30 matches and requests only the sender and subject headers. It suggests a status for each message. Choose a message, confirm employer, role, and requisition ID if available, then save the event. Unchud uses the Gmail message ID to deduplicate imports. Ambiguous matches remain uncommitted. [Gmail message list API](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)

## Find an interview time

Enter the IDs of the calendars to consider, such as `primary`, select a working window in your configured system timezone, and provide interview duration and a buffer. The app returns candidate time slots outside existing events. Availability is a point-in-time view. Event creation, rescheduling, and cancellations require a future write integration. [Google Calendar free/busy API](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query)

Use **Use OAuth client file** to select the downloaded Desktop credentials JSON instead of typing its fields. For this development checkout, the supplied file lives in the ignored `.local` directory. The app reads it through the system file picker and grants access only after browser consent.
