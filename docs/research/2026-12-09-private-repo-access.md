# Reading private repos: what GitHub and Google allow (9 Dec 2026)

This note backs the build plan in [tmp/plans/private-repos.md](../../tmp/plans/private-repos.md). It covers how a student can let Patron read a private GitHub repo they pick, what the GitHub App needs, how Patron can be sure an install belongs to the student, what GitHub's terms say, and what Google does with text sent to the Gemini API.

Everything here comes from public docs, read through web search and web fetch on 9 Dec 2026. Nobody's GitHub account, private repo or credential was opened, and nothing was created on GitHub. Each point is sorted into documented (a page says so), inferred (follows from what the pages say, but no page says it outright) or still unsure.

## The short version

- A **GitHub App** installed with "Only select repositories" and two read-only permissions (Contents and Metadata) is the narrowest way to read a private repo. Patron gets a token that lasts an hour and can be cut down to one repo. No OAuth `repo` scope and no pasted personal token are needed.
- The `installation_id` GitHub hands back after an install **can be faked**. GitHub's own fix is to get a user access token and check the install appears in `GET /user/installations`.
- **GitHub doesn't protect employer or club code by default.** A repo admin, even an outside collaborator, can install an app on an organization's repo without an owner's approval, unless the owner has turned that off. So Patron has to refuse organization installs itself.
- Turning on "Request user authorization (OAuth) during installation" switches off the Setup URL and always sends people back to the **first** callback URL. One app can't serve both localhost and the hosted site that way, so the plan uses two apps.
- On a **billed** Gemini key, Google doesn't use prompts or responses to improve its products, keeps them for up to **55 days** for abuse checks, and lets authorized staff read anything its systems flag. On the **free tier**, Google uses the text to improve its products, human reviewers may read it, and the terms say not to send confidential information at all. So private repos can only be read on a billed key.
- Google's API terms require a privacy policy for any app using its APIs, so Patron needs a short `/privacy` page before teammates use this.

## Documented

### GitHub App permissions

| What Patron calls today (`src/ingest/github.ts`) | Permission it needs |
| --- | --- |
| `GET /repos/{owner}/{repo}` | Metadata: read |
| `GET /repos/{owner}/{repo}/languages` | Metadata: read |
| `GET /repos/{owner}/{repo}/contributors` | Metadata: read |
| `GET /repos/{owner}/{repo}/contents/{path}` | Contents: read |
| `GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1` | Contents: read |
| `GET /repos/{owner}/{repo}/commits?author=` | Contents: read |
| `GET /user/installations/{installation_id}/repositories` (user token) | Metadata: read |
| `GET /installation/repositories` (installation token) | none beyond the install |

- The permission table per endpoint: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
- Choosing permissions, and that read-only Contents gives no write access: https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app
- The raw media type `application/vnd.github.raw+json` for file contents: https://docs.github.com/en/rest/repos/contents
- Trees: https://docs.github.com/en/rest/git/trees
- Repos, languages, contributors: https://docs.github.com/en/rest/repos/repos

### Tokens

- **Installation access tokens** last one hour. When Patron asks for one it can pass `repository_ids` (or `repositories`) and `permissions`, so a token can be limited to one repo and to `contents: read, metadata: read`. "Up to 500 repositories can be listed in this manner." https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app and https://docs.github.com/en/rest/apps/apps
- The app signs a **JWT** to ask for installation tokens. GitHub recommends the app's client ID as `iss`, `exp` no more than 10 minutes ahead, signed RS256 with the app's private key. https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app
- **User access tokens** from a GitHub App expire after 8 hours (`expires_in` 28800), with a refresh token that lasts about 6 months (15897600 seconds) and works once. https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app and https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
- A user token can be **revoked** with `DELETE /applications/{client_id}/token`, using the client ID and secret. https://docs.github.com/en/rest/apps/oauth-applications
- GitHub's best practices: keep the private key secret, don't store user tokens longer than needed, and ask for the fewest permissions. https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app
- Endpoints a user token can call: https://docs.github.com/en/rest/authentication/endpoints-available-for-github-app-user-access-tokens

### The install flow and the faked install id

- After an install, GitHub can send the person to the app's **Setup URL** with `installation_id` and `setup_action`. A `state` parameter added to the install link is passed through. GitHub warns that the `installation_id` can be spoofed, and says to generate a user access token and check the install with `GET /user/installations`. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url
- If "Request user authorization (OAuth) during installation" is on, the Setup URL can't be set, and GitHub sends the person to the **first** callback URL with a `code` once they've installed. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url and https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app
- An app can have up to **10 callback URLs**, and the `redirect_uri` on an ordinary authorize request picks among them. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-user-authorization-callback-url
- `GET /user/installations` lists the installs the signed-in person has explicit access to, and `GET /user/installations/{installation_id}/repositories` lists the repos in that install that the person can reach. Both need a user token. https://docs.github.com/en/rest/apps/installations
- When an organization member who isn't an owner tries to install, GitHub turns it into a **request** for an owner. Any `state` is lost if the owner approves later. https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party
- A "Sign in with GitHub" button for a GitHub App uses the same web flow: https://docs.github.com/en/apps/creating-github-apps/writing-code-for-a-github-app/building-a-login-with-github-button-with-a-github-app
- From 1 Feb 2027, callback URLs with a `#` fragment are refused. https://blog.github.com/changelog/2026-11-30-deprecating-redirect-uri-fragments-for-oauth-and-github-apps/
- OAuth apps (not GitHub Apps) got several redirect URIs and token refresh in August 2026. https://blog.github.com/changelog/2026-08-14-multiple-redirect-uris-and-token-refresh-for-oauth-apps/

### Who can install on an organization

- Organization owners can install any app. **Repository admins can install** an app on repos they administer if the app asks for no organization permissions and not the "Administration" repo permission. This is allowed by default, and owners can turn it off with a setting that became generally available on 1 Dec 2025. Members without admin rights can only send a request. App managers can't install. https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party and https://blog.github.com/changelog/2025-12-01-block-repository-admins-from-installing-github-apps-now-generally-available/
- Owners can limit which apps members may request: https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/limiting-oauth-app-and-github-app-access-requests
- Under GitHub's Terms of Service, organization owners are responsible for their organization's account. https://docs.github.com/en/site-policy/github-terms/github-terms-of-service
- Patron's app asks for no organization permission, so a repo admin on an employer's or a club's org could install it there without an owner seeing anything. Patron has to check `account.type` and refuse.

### Seeing what the student picked, and noticing when it changes

- `GET /installation/repositories` with an installation token lists the repos the install can reach. https://docs.github.com/en/rest/apps/installations
- `GET /app/installations/{installation_id}` (app JWT) returns the install, including `repository_selection` ("all" or "selected") and `suspended_at` and `suspended_by`, which are set when someone suspends the app. https://docs.github.com/en/rest/apps/apps and https://docs.github.com/en/apps/maintaining-github-apps/suspending-a-github-app-installation
- `DELETE /app/installations/{installation_id}` "Uninstalls a GitHub App on a user, organization, or enterprise account." So Patron's own Disconnect button can remove the install. https://docs.github.com/en/rest/apps/apps
- Webhooks are optional for a GitHub App and can be left off. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/using-webhooks-with-github-apps
- A person changes which repos an app can see, suspends it or uninstalls it under Settings, Applications, Installed GitHub Apps, Configure. There's no documented limit on how many repos can be selected. https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps
- Authorizing an app (the user token side) is separate from installing it: https://docs.github.com/en/apps/using-github-apps/authorizing-github-apps

### Registering the app

- By hand, at github.com/settings/apps/new: https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app
- From a **manifest**: the app POSTs a manifest to `https://github.com/settings/apps/new`, the person confirms, GitHub redirects back with a `code`, and `POST /app-manifests/{code}/conversions` returns the app's id, slug, client ID, client secret, webhook secret and private key. All of it has to happen within one hour. https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest
- A **private** app can only be installed on the account that owns it. Classmates can only install a **public** one. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/making-a-github-app-public-or-private and https://docs.github.com/en/apps/sharing-github-apps/sharing-your-github-app
- An account can own up to 100 apps. https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app
- When to pick a GitHub App over an OAuth app, and why its tokens are narrower: https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/deciding-when-to-build-a-github-app
- OAuth app scopes, where `repo` gives read and write to every private repo: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps
- Fine-grained personal tokens and deploy keys, the two alternatives ruled out: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens and https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys

### GitHub Classroom

- GitHub Classroom stopped taking sign-ups in May 2026 and its docs say it shut down on 28 Aug 2026. Class repos made through it live in a teacher's organization, which Patron won't read. https://docs.github.com/en/education/manage-coursework-with-github-classroom and https://blog.github.com/changelog/2026-05-26-github-classroom-sign-ups-are-no-longer-available/

### GitHub's terms

- **API use** falls under the Terms of Service and the Privacy Statement (Terms of Service, section H). https://docs.github.com/en/site-policy/github-terms/github-terms-of-service
- **Private repos**: GitHub treats their contents as confidential (section E). That's a promise about GitHub's own handling. https://docs.github.com/en/site-policy/github-terms/github-terms-of-service
- **Acceptable Use Policies**: collecting information through the API isn't scraping. Information from the service can't be used for spam or to sell personal information, "such as to recruiters, headhunters, and job boards." Anyone using personal information from GitHub must use it only for the purpose the user authorized, keep it secure, and respond to requests to remove it. https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies
- A privacy policy is required for **Marketplace** listings. Patron won't be listed. https://docs.github.com/en/apps/github-marketplace/creating-apps-for-github-marketplace/requirements-for-listing-an-app and https://docs.github.com/en/site-policy/github-terms/github-marketplace-developer-agreement
- Other pages read: https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement and https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features

### Google's Gemini API terms

All from the Gemini API Additional Terms, effective 23 Mar 2026, at https://aistudio.google.com/docs/terms (also served at https://ai.google.dev/gemini-api/terms), re-read on 9 Dec 2026:

- **Paid** means the API is reached "through a Cloud Project associated with an active billing account."
- **Paid services**: "Google doesn't use your prompts (including associated system instructions, cached content, and files such as images, videos, or documents) or responses to improve our products." Prompts and responses are logged "for a limited period of time, solely for detecting and preventing violations" of the Prohibited Use Policy. Processing falls under Google's data processing terms (https://business.safety.google/processorterms/ and https://business.safety.google/services/).
- **Unpaid services**: Google uses submitted content and responses "to provide, improve, and develop" its products, "human reviewers may read, annotate, and process your API input and output", and the terms say: "Do not submit sensitive, confidential, or personal information to the Unpaid Services."
- Data "may be stored transiently or cached in any country" where Google has facilities.
- Grounding with Google Search keeps data for 30 days. Patron doesn't use it.
- People using the API services must be **18 or older**.
- Users in the EEA and the UK must use paid services.
- **Abuse monitoring** keeps prompts, context and outputs for **55 days**, and authorized Google employees may review content that safety systems flag. https://aistudio.google.com/docs/usage-policies (text at https://aistudio.google.com/docs/usage-policies.md.txt, older copy at https://ai.google.dev/gemini-api/docs/usage-policies)
- **Developer logs**: projects created on or after 26 Oct 2026 have logging on by default, logs are kept up to 55 days, a request-level `store` setting takes precedence over the project setting, and embeddings aren't logged. https://aistudio.google.com/docs/logs-policy.md.txt and https://aistudio.google.com/docs/logs-datasets.md.txt (older copy https://ai.google.dev/gemini-api/docs/logs-policy)
- **Zero retention** isn't self-serve on the Gemini API. Google points to Vertex AI for that. Gemini 4's implicit caching may keep evicted prefixes on SSD for up to 12 hours. https://aistudio.google.com/docs/zdr
- The model pages for `gemini-4-hydrogen`, `gemini-3.8-flash` and `gemini-embedding-2` list "Used to improve our products: No" on the paid tier, and preview models have no separate data terms. https://aistudio.google.com/docs/models.md.txt, https://aistudio.google.com/docs/models/gemini-4-hydrogen.md.txt, https://aistudio.google.com/docs/models/gemini-3.8-flash.md.txt, https://aistudio.google.com/docs/models/gemini-embedding-2.md.txt, https://aistudio.google.com/docs/pricing
- Billing setup: https://aistudio.google.com/docs/billing.md.txt
- **Google APIs Terms of Service**, section 3(d): an app using Google's APIs must have a privacy policy that tells users what it collects and how it's used and shared. https://developers.google.com/terms
- The `@google/genai` SDK's `GenerateContentConfig` has `store?: boolean`, documented in the type as "Configures the logging behavior for a given request. If set, it takes precedence over the project-level logging config. This field is not supported in Gemini platform." (read in `node_modules/@google/genai`).

## Inferred

- `GET /user` and `GET /user/installations` need no app permission, since they work with any user token. That follows from the user-token endpoint list.
- A person who is only a **collaborator** on someone else's personal repo can't install an app on it, because only the account owner installs on a personal account. So "personal account installs only" also means "repos the student owns".
- Opening `https://github.com/apps/<slug>/installations/new` when the app is already installed takes the person to the page where they can change which repos it sees. That's how the page behaves for other apps, but no doc says it.
- Nothing in GitHub's terms bars sending private-repo text that a user chose to share to an AI provider. The Acceptable Use clause about recruiters is about **selling** personal information. Patron reads only the consenting student's own repos, shows a founder nothing identifying until the student says yes, and uses the text only to build the profile the student asked for, which is the use section 8 allows. No page says this outright, so it rests on that reading.
- A course that keeps class repos private usually does it to stop copying. Whether a student may share their own solution with Patron and Google depends on the course. Nothing general settles it.
- An installation token for an install with "All repositories" can read every repo on the account. Cutting each token down to one repo is Patron's own guard, and refusing "All repositories" installs keeps the damage small if the app's private key ever leaked.
- Google's terms say paid logs are kept "for a limited period" and the usage policy page says 55 days. I found nothing that reconciles them and use 55 in the consent text, which is the longer reading.

## Still unsure

- Whether `state` comes back on the redirect when OAuth runs during installation. The Setup URL page says `state` passes through to the Setup URL, but with install-time OAuth the Setup URL is off. The plan works either way: if `state` is missing, Patron sends the student through an ordinary authorize step, which documents `state`.
- Whether sending a student through the authorize URL again shows GitHub's consent screen when they've already authorized the app. For OAuth apps it doesn't. For GitHub Apps I found no clear statement.
- Which status GitHub returns for each way access is lost (repo removed from the install, install suspended, app uninstalled, repo deleted). The plan treats any 403 or 404 on a repo Patron could read before as "can't open it anymore" and then asks `GET /app/installations/{id}` to say why.
- Whether Metadata is still added automatically. Older docs say it's mandatory. Patron should set it explicitly.
- Whether a manifest's `redirect_url` and `setup_url` may point at localhost. Callback URLs on localhost are shown in GitHub's examples. The plan registers both apps by hand, which avoids the question.
- Whether `setup_action` has values beyond `install`, `update` and `request`.
- Whether the Gemini Developer API accepts `store: false`. The SDK says the field "is not supported in Gemini platform", which could mean either API. The plan doesn't send it and relies on Felix turning logging off for the project.
- Whether developer logging is on for the project behind Patron's key. It depends on when the project was made, which only Felix can see.
- Whether the bare `application/vnd.github.raw` media type works for private repos as it does for public ones. Patron's reader uses it today for public repos.

## What wasn't done

- No GitHub App was created and no install was tried, so nothing above was tested against a real private repo.
- No call went to Gemini.
- `.env.local` and `fixtures/students/felix/private` were not opened.
