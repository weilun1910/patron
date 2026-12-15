# Yale pilot sign-in

The homepage opens the Students, Startups and OCS sign-in pages. The separate `/demo` page keeps the original homepage walkthrough and shows read-only sample dashboard screens. Live dashboard workflows require sign-in.

## Try the samples

Use `jane.doe@yale.edu` for Students, `john.doe@patron.com` for Startups, or `jack.doe@yale.edu` for OCS. Each opens its own fictional sample without sending email. Changes stay in the current browser and can be reset from any sample dashboard. The sample uses the public walkthrough's example work and shortlist. It never grants access to real dashboard routes or data.

For live sign-in, Students and OCS need an exact `@yale.edu` address. OCS also requires approval in the configured list. Startups use a company email. Patron rejects common personal mailbox domains and sends a single-use link to verify inbox control. Domain filtering cannot establish whether a domain belongs to a company. Links expire after 15 minutes and create seven-day sessions.

A verified company email opens the non-sample workspace with the same domain or can create one. Everyone with a verified address at that domain shares access. Duplicate workspaces for a domain need administrator cleanup. Existing sample profiles and matching logic are unchanged.

## Vercel setup

1. Connect a Postgres database, such as Neon, and set `DATABASE_URL` in the Vercel project. Apply the schema from a trusted terminal using the direct, unpooled connection.

   ```bash
   DATABASE_URL="<unpooled connection URL>" npm run db:push
   ```

2. Set `PATRON_APP_URL` to the exact HTTPS origin users will visit, such as `https://your-project.vercel.app`. Use a separate value for each deployment environment.
3. Create a Resend API key and verify a sending domain in Resend. Set `RESEND_API_KEY` and `PATRON_AUTH_FROM` to an address on that domain, such as `Patron <signin@your-verified-domain.com>`. Keep the API key sensitive. Verify that the provider can deliver to Yale and company inboxes.
4. Set `PATRON_OCS_EMAILS` to a comma-separated list of officially approved Yale addresses, such as `office@yale.edu,staff@yale.edu`. An empty list denies all live OCS sign-ins. Remove an address and redeploy to revoke access.
5. Redeploy after changing environment variables. Test each role with an inbox you control. Students with an existing non-sample profile must have the same email on that profile. Duplicate profiles for one email need administrator cleanup before sign-in.

For local testing, set the same variables in `.env.local` with `PATRON_APP_URL=http://localhost:3000`, start Postgres, and run `npm run db:push` and `npm run dev`. Real email delivery still requires a configured provider. Existing Gemini and storage settings remain necessary for their respective dashboard workflows.

The old browser edit links, passcode entry and admin routes cannot grant access in the pilot. The public demo does not expose real profile data or run live dashboard workflows.
