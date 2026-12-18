# Web Push & Notification Setup

## Generating Free VAPID Keys

Run locally using Node.js:
```bash
npx web-push generate-vapid-keys
```
1. Add the **Public Key** to `VITE_VAPID_PUBLIC_KEY`.
2. Add both keys to Supabase secrets:
   ```bash
   npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:support@nestmategroup.online
   ```

## Privacy & Browser Notes

- **Lock-screen privacy:** `notification_preferences.show_lockscreen_preview` defaults to `false`, sending a generic `"New visitor activity on NestDoor"` push preview instead of visitor names/messages.
- **iOS Safari:** Web Push on iOS 16.4+ requires installing the PWA to the Home Screen first (*Share → Add to Home Screen*).
- **Fallback:** When push permissions are denied or unsupported, NestDoor delivers real-time in-app alerts while the dashboard is open.

## Email Sending via Nodemailer (`nestmategroup@gmail.com`)

Instead of Supabase's built-in email service, NestDoor uses the `nodemailer` npm package (`supabase/functions/_shared/mailer.ts`) across:
- **Signup Email Verification & Forgot Password** (`supabase/functions/auth-email`)
- **Public Contact Form** (`supabase/functions/contact-form` → sends to `nestmategroup@gmail.com`)
- **Family Member Invitations** (`supabase/functions/create-member-invitation` when an email is entered)

Configure your free SMTP secrets in Supabase (for example, a Google App Password on `nestmategroup@gmail.com`):
```powershell
npx supabase secrets set SMTP_HOST="smtp.gmail.com" SMTP_PORT="465" SMTP_SECURE="true" SMTP_USER="nestmategroup@gmail.com" SMTP_PASS="YOUR_16_CHAR_GMAIL_APP_PASSWORD" SMTP_FROM="NestDoor <nestmategroup@gmail.com>" CONTACT_RECIPIENT_EMAIL="nestmategroup@gmail.com"
```
Then deploy the Edge Functions:
```powershell
npx supabase functions deploy
```
