# Yale Pilot sign-in

The homepage opens the Students, Startups and OCS sign-in pages. The separate `/demo` page keeps the original homepage film and walkthrough. Its role pages are a fictional prototype that opens on Maya, with Omar as a separate profile under "Viewing as". Live dashboard workflows require sign-in.

## Try the samples

Use `jane.doe@yale.edu` for Students, `john.doe@patron.com` for Startups, or `jack.doe@yale.edu` for OCS. The sign-in form also accepts the part before the @. Each opens its own fictional dashboard at `/sample/[role]` without sending email. Jane stands in for the walkthrough's Candidate A and can add a prepared resume that Patron read ahead of time. Matching uses only the choices made with controls and prewritten readings of the sample work. Intros are asked for and answered per role, and the OCS counts follow them. Changes stay in the current browser, apart from `/demo`, and Reset on any sample dashboard puts them back to the start. The sample never grants access to real dashboard routes or data.

For live sign-up, Students use an exact `@yale.edu` address. Startups use a company email. Patron rejects common personal mailbox domains, with one test exception for `opusignotum@gmail.com`. That exception gets its own mailbox-specific workspace. OCS uses the existing approved-email link flow.

Sign up sends a single-use link that expires after 15 minutes. After opening and confirming the link, set a password of 12 to 128 characters. Later sign-ins use the email and password. An email link remains available from the sign-in screen. Sessions last seven days.

A verified company email opens the non-sample workspace for its exact domain or can create one. Everyone with a verified address at that domain shares access. The first person enters the company details. New students enter their own details and link their work before publishing.

## Fictional students for startup testing

The local database can stage the fictional fixtures without model calls.

```bash
npm run stage:fictional
```

Staged profiles remain unpublished until the existing profile pipeline builds them. With `GEMINI_API_KEY` configured, run the following against the same database.

```bash
npm run seed:fictional
```

This uses the model and can incur charges. The script selects only fixtures marked `isSample: true` and skips private identity files. Completed profiles are published for matching. Shortlists label fictional candidates as Sample. A startup can simulate approval for a pending fictional intro. Real students must approve their own intros.

For a local app on port 3100, set `PATRON_APP_URL=http://127.0.0.1:3100` and `DATABASE_URL=postgres://patron:patron@127.0.0.1:5433/patron` in the app environment. Set the email provider variables below before testing real delivery.

A new student or startup lands on a setup page that shows the signed-in email and a way to sign out and use another one. The top bar shows Dashboard once that account has a dashboard. OCS always has one.

## Vercel setup

1. Connect a Postgres database, such as Neon, and set `DATABASE_URL` in the Vercel project. Apply the schema from a trusted terminal using the direct, unpooled connection.

   ```bash
   DATABASE_URL="<unpooled connection URL>" npm run db:push
   ```

2. Set `PATRON_APP_URL` to the exact HTTPS origin users will visit, such as `https://your-project.vercel.app`. Use a separate value for each deployment environment. When this is unset in Vercel production, Patron uses Vercel’s project production domain.
3. Create a Resend API key and verify a sending domain in Resend. Set `RESEND_API_KEY` and `PATRON_AUTH_FROM` to an address on that domain, such as `Patron <signin@your-verified-domain.com>`. Keep the API key sensitive. Verify that the provider can deliver to Yale and company inboxes.
4. Set `PATRON_OCS_EMAILS` to a comma-separated list of officially approved Yale addresses, such as `office@yale.edu,staff@yale.edu`. An empty list denies all live OCS sign-ins. Remove an address and redeploy to revoke access.
5. Redeploy after changing environment variables. Test each role with an inbox you control. Students with an existing non-sample profile must have the same email on that profile. Duplicate profiles for one email need administrator cleanup before sign-in.

For local testing, set the same variables in `.env.local` with `PATRON_APP_URL=http://localhost:3000`, start Postgres, and run `npm run db:push` and `npm run dev`. Real email delivery still requires a configured provider. Existing Gemini and storage settings remain necessary for their respective dashboard workflows.

The old browser edit links, passcode entry and admin routes cannot grant access in the pilot. The public demo does not expose real profile data or run live dashboard workflows.

## Local verification inbox

For local testing without a sending domain, set `PATRON_DEV_INBOX=1` in
`.env.local`. Use a loopback `PATRON_APP_URL` and a loopback Postgres
`DATABASE_URL`. Run the development server bound to loopback, for example

```bash
npx next dev -H 127.0.0.1 -p 3100
```

Request a sign-in link and select **Open local inbox**, or visit
`http://127.0.0.1:3100/dev-inbox`. Links are single-use and expire after
15 minutes. No email is delivered. Anyone who can access this local server
can use the links, so never expose it to a network or use a real shared
database. The inbox is disabled outside development and requires loopback
app and database URLs. Remove the flag and restart to return to Resend.

## Send through a personal Gmail account

Patron supports the Gmail API using a single authorized sender. No Gmail
password is stored. The setup script saves an OAuth refresh token to the
ignored `.env.local` file.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or
   select a project and enable the Gmail API.
2. Configure the Google Auth Platform consent screen for an external app.
   While testing, add `patron.yale@gmail.com` as a test user. Include the
   `https://www.googleapis.com/auth/gmail.send` scope.
3. Create an OAuth client of type Web application. Add this exact authorized
   redirect URI `http://127.0.0.1:4389/oauth2/callback`.
4. Add the client ID and secret to `.env.local`, along with the sender.

```env
GMAIL_CLIENT_ID=your_client_id
GMAIL_CLIENT_SECRET=your_client_secret
PATRON_GMAIL_FROM=patron.yale@gmail.com
```

5. Run `npm run setup:gmail` from the project directory. Open the URL printed
   in the terminal and authorize the sender account. The script verifies
   the account and saves the refresh token and provider setting locally.
6. Restart Patron. Request a verification link to test delivery. Gmail
   provider mode disables the local inbox.

Google may expire refresh tokens after seven days while an external app is
in Testing. Run setup again if that happens. For longer-lived use, review
Google's publishing and verification requirements. Gmail sending has quotas.
For a public launch, use a transactional email provider with a verified domain.

For a hosted deployment, set the same provider, sender, client ID, client
secret and refresh token in the hosting project's secret environment
variables. Never commit these values. Set `PATRON_APP_URL` to the public HTTPS
origin and use a shared production database.
