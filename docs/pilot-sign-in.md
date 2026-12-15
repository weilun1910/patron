# Yale pilot sign-in

The homepage opens the Students, Startups and OCS sign-in pages. The separate `/demo` page keeps the original homepage walkthrough and shows read-only sample dashboard screens. Live dashboard workflows require sign-in.

## Try Jane's sample

Enter `jane.doe@yale.edu` on any role sign-in page, or follow the sample link there. Jane opens a fictional dashboard for the selected role without an email provider or database. The sample includes editable role details, profile visibility, introduction responses and OCS activity. Changes stay in the current browser and can be reset from any sample dashboard. The sample never grants access to real dashboard routes or data.

Each sign-in link goes to an exact `@yale.edu` address, expires after 15 minutes and can be used once. Confirming the link creates a seven-day session. The server checks role invitations and workspace ownership on each request. Students can create a profile or open an existing non-sample profile with the same email. Startups and OCS require invitations.

## Vercel setup

1. Connect a Postgres database, such as Neon, and set `DATABASE_URL` in the Vercel project. Apply the schema from a trusted terminal using the direct, unpooled connection.

   ```bash
   DATABASE_URL="<unpooled connection URL>" npm run db:push
   ```

2. Set `PATRON_APP_URL` to the exact HTTPS origin users will visit, such as `https://your-project.vercel.app`. Use a separate value for each deployment environment.
3. Create a Resend API key and verify a sending domain in Resend. Set `RESEND_API_KEY` and `PATRON_AUTH_FROM` to an address on that domain, such as `Patron <signin@your-verified-domain.com>`. Keep the API key sensitive. Verify that the provider can deliver to Yale inboxes.
4. Set `PATRON_STARTUP_INVITES` to a JSON object with lowercase Yale emails as keys. Map each email to an existing non-sample startup ID or `"new"` to allow creation of one startup workspace.

   ```json
   {"founder@yale.edu":"su_existingid","newfounder@yale.edu":"new"}
   ```

5. Set `PATRON_OCS_EMAILS` to a comma-separated list of invited Yale addresses, for example `office@yale.edu,staff@yale.edu`. Remove an address from the relevant setting and redeploy to revoke its role access.
6. Redeploy after changing environment variables. Test each role with an inbox you control. Students with an existing non-sample profile must have the same email on that profile. Duplicate profiles for one email need administrator cleanup before sign-in.

For local testing, set the same variables in `.env.local` with `PATRON_APP_URL=http://localhost:3000`, start Postgres, and run `npm run db:push` and `npm run dev`. Real email delivery still requires a configured provider. Existing Gemini and storage settings remain necessary for their respective dashboard workflows.

The old browser edit links, passcode entry and admin routes cannot grant access in the pilot. The public demo does not expose real profile data or run live dashboard workflows.
