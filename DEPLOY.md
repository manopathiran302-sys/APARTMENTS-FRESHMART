# Deploy on Render

1. Unzip and push the folder's contents to a new GitHub repo (`render.yaml` must be at the top level).
2. In Render: New > Blueprint > pick the repo.
3. Enter `ADMIN_EMAILS` (your email) and `ADMIN_PASSWORD`, then Apply.
4. Open the service URL. Sign in with those details to reach the Admin Panel.
5. Add a delivery partner in Admin > Delivery Partners. They sign in at `/delivery/login`.

## Optional features (add in Render > Environment)
- Image uploads: the three `CLOUDINARY_*` values
- AI assistant: `GEMINI_API_KEY`
- Auto-assign rider and low stock email: `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` (sync the app URL `/api/inngest` in Inngest), plus `SMTP_*` and `SENDER_EMAIL`
- Card payments: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CLIENT_URL` (your service URL), and `VITE_ENABLE_CARD=true` (then redeploy).
  Webhook URL `/api/stripe`, events `checkout.session.completed` and `checkout.session.expired`.

## Changing prices
Set `DELIVERY_FEE`, `FREE_DELIVERY_ABOVE`, `TAX_RATE` and the matching `VITE_*` values, then redeploy.
(`VITE_*` values set in Render override `client/.env.production`.)

## Free plan limits
The web service sleeps when idle, and the free database expires after a limited period. Check Render's current terms before real use.

## Run locally
Set `DATABASE_URL` in `server/.env`, then:

    cd server && npm install && npx prisma generate && npx prisma db push && npm run seed && npm run server
    cd client && npm install && npm run dev
