# SOKHI — Worldwide Video Chat

A GitHub Pages-ready starter for a dark, mobile-friendly video chat website with phone OTP login, private rooms, random matching, and WebRTC calls.

## Important
GitHub Pages only hosts the static website. Firebase is required for phone authentication, matchmaking and WebRTC signaling. Camera/microphone access works on HTTPS (GitHub Pages provides HTTPS).

This is a starter project, not a production-ready Chamet replacement. Before a public launch, add robust matchmaking transactions, room membership validation, moderation/report/block tools, rate limits, abuse prevention, privacy policy, terms, age controls and TURN relay service. STUN-only connections may fail on some networks; production calls need a TURN provider. Firebase Phone Auth SMS and TURN may incur charges depending on usage and provider.

## 1. Create Firebase project
1. Go to https://console.firebase.google.com/ and create a project.
2. Add a Web App and copy its Firebase config into `firebase-config.js`.
3. Authentication → Sign-in method → enable **Phone**.
4. Authentication → Settings → Authorized domains → add your GitHub Pages domain (for example `YOURNAME.github.io`).
5. Realtime Database → Create database. Choose a region.
6. Paste the contents of `database.rules.json` into Realtime Database → Rules and publish.
7. For testing, add your own test phone number in Authentication → Phone numbers for testing. Real SMS delivery may require billing/verification and is subject to Firebase limits.

## 2. Publish with GitHub Pages
1. Create a GitHub repository named `sokhi-video-chat`.
2. Upload all files and folders from this project to the repository root.
3. Open repository Settings → Pages.
4. Under Build and deployment, select **Deploy from a branch**.
5. Select `main` and `/ (root)`, then Save.
6. Wait for deployment. Your website will be at `https://YOURNAME.github.io/sokhi-video-chat/`.

## 3. Test
- Open the HTTPS website on a phone.
- Sign in using a test phone number or OTP.
- Allow camera and microphone permissions.
- Open the site in a second browser/device to test a private room or random matching.

## Files
- `index.html` — app screens
- `style.css` — responsive dark design
- `app.js` — Firebase auth, queue, WebRTC signaling
- `firebase-config.js` — your Firebase web configuration
- `database.rules.json` — starter Realtime Database rules

## Security warning
The included database rules are deliberately simple starter rules so you can test the flow. They are **not safe for a public production service**: authenticated users can read room/call data and write call records. Do not launch publicly with these rules. Tighten rules using validated room membership and move matchmaking to trusted server-side code (for example Cloud Functions). Do not put service-account keys or private secrets in GitHub.
