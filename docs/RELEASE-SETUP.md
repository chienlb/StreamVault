# Release and verification setup

## CI and the Windows installer

The CI workflow builds the web and desktop frontends, exercises the License API against PostgreSQL, checks shared TypeScript and extension syntax, and runs the desktop Go tests with FFmpeg. Changes to the Windows build or verification scripts also exercise the packaged installer on a disposable Windows Server runner without WebView2.

The Windows release workflow accepts the version in `apps/desktop/wails.json`. Leave **publish** off to build and test an unsigned installer. This uploads an Actions artifact for the run. Turn **publish** on when dispatching from `main` to require a trusted, timestamped Authenticode signature and publish the exact tested installer.

Create a public GitHub repository dedicated to release assets. Keep the StreamVault source repository private if desired. In the source repository, configure the `windows-release` Actions environment with a deployment branch rule for `main` and required reviewers.

| Type | Name | Value |
| --- | --- | --- |
| Variable | `WINDOWS_DISTRIBUTION_REPO` | Public repository in `owner/name` form |
| Variable | `WINDOWS_SIGNING_TIMESTAMP_URL` | RFC 3161 timestamp service URL |
| Secret | `WINDOWS_DISTRIBUTION_TOKEN` | Fine-grained GitHub token with Contents write access to the public repository |
| Secret | `WINDOWS_SIGNING_PFX_BASE64` | Base64-encoded PFX containing the trusted code-signing certificate and key |
| Secret | `WINDOWS_SIGNING_PFX_PASSWORD` | PFX password |

Use a signing credential that your certificate provider permits storing in a PFX. For a hardware-backed or managed key, adapt the signing step to the provider's SignTool integration and retain the timestamp and Authenticode verification checks. [Microsoft SignTool documentation](https://learn.microsoft.com/windows/win32/seccrypto/using-signtool-to-sign-a-file)

For a production release, the workflow uploads the signed setup, SHA-256 file and `update.json` as a draft in the distribution repository. It publishes only after the separate Windows VM verifies the signature, installs WebView2 through the installer, opens StreamVault, downloads a file through the UI and uninstalls the app. After publication, it anonymously downloads and compares both the manifest and installer. The signed desktop build checks the distribution repository's latest release manifest. Set `NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL` to that repository's latest release URL when building the web app.

## Password recovery email

Set `RESEND_API_KEY`, `PASSWORD_RESET_FROM` and `WEB_APP_ORIGIN` in the License API environment. The sender must belong to a domain verified in Resend. Use the public HTTPS address of the web app for `WEB_APP_ORIGIN` in production, disable link tracking for reset messages and rate-limit the public recovery endpoints at the reverse proxy. [Resend send-email API](https://resend.com/docs/api-reference/emails/send-email)

On the sign-in page, choose **Forgot password?**. Reset links expire after 30 minutes, work once, and invalidate existing sessions after a successful reset. A test in `npm run test:integration` covers expired links, reuse, unknown addresses, and session invalidation with a local email fixture.

## Real Stripe sandbox verification

Use a **separate** local PostgreSQL test database and a Stripe Sandbox. Configure the local License API with `MEMORY_MODE=false`, the test-mode `STRIPE_SECRET_KEY`, the two one-time test Price IDs and `WEB_APP_ORIGIN=http://localhost:3000`. Set `STRIPE_TEST_SECRET_KEY` to the same sandbox key for the smoke command.

1. Start forwarding Stripe events and configure the printed signing secret as `STRIPE_WEBHOOK_SECRET` for the local License API.

   ```sh
   stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,charge.refunded --forward-to http://127.0.0.1:3100/billing/stripe/webhook
   ```

2. With the API running, run `npm run test:stripe` from `apps/license-api`. Choose `STRIPE_SMOKE_PLAN=pro` or `lifetime`. The helper refuses live Stripe keys, checks that the API returned a real sandbox Checkout session, and prints the hosted payment URL.
3. Open the URL and complete the payment with a [Stripe test card](https://docs.stripe.com/testing). The helper waits for the real webhook, verifies the account gets one key, activates and validates a device, issues a full test refund, and verifies the refund webhook revokes the device entitlement. To also check the desktop interface against the sandbox, configure its License API URL to the local API and make a separate sandbox purchase for desktop activation before refunding it.

Run `npm run test:integration` for CI's signed webhook fixture coverage. It needs no Stripe credentials and makes no Stripe requests.
