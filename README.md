# IBADACREAT — Firebase-Connected Portfolio & Admin CMS

Complete migration of the original `IBADACREAT (1).html` website to Google Firebase (Authentication, Cloud Firestore, Firebase Storage, Cloud Functions) and Netlify static hosting, preserving the original black-and-red design, typography (`Alfa Slab One` & `Space Grotesk`), glassmorphism, three-dot menu, animations, and five-tap footer admin entry.

## Project Structure

- `index.html` — Main entry point preserving original layout containers
- `css/styles.css` — Preserved original CSS + minimal scoped styles for video player, Adsterra slots, HTML games, and custom content
- `js/firebase-config.js` — Firebase modular SDK v10.14.1 initialization (`newibadedi` project)
- `js/firebase-config.example.js` — Template configuration file
- `js/state.js` — Default schema, section definitions, and `localStorage` offline public cache
- `js/auth-service.js` — Firebase Email/Password Auth, server-side PIN verification, session expiration, and lockout
- `js/db-service.js` — Real-time Firestore `onSnapshot` listeners, CRUD, batch ordering, backup/restore, and activity logs
- `js/storage-service.js` — Firebase Storage uploads with progress, cancellation, compression, validation, and cleanup
- `js/media-player.js` — YouTube / Shorts / Vimeo / HTML5 video detection and responsive modal player
- `js/ads-manager.js` — Adsterra placement, scheduling, device filtering, validation, and deduplicated hydration
- `js/games-manager.js` — Isolated sandboxed HTML game viewer (`allow-scripts`, no `allow-same-origin`)
- `js/sanitizer.js` — HTML sanitizer for Custom Content and Adsterra script validator
- `js/app.js` — Main UI renderer, 3-dot menu, 5-tap secret entry, 3-step login, and full Admin dashboard
- `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase.json` — Security rules & indexes
- `functions/` — Cloud Functions (`verifyAdminPin`, `initAdminPin`, `updateAdminPin`) & `scripts/set-admin-claim.js`
- `netlify.toml` — Netlify build, security headers, and SPA redirect configuration

## Required Firebase Console & CLI Setup Steps

1. **Enable Firebase Authentication (Email/Password)**:
   - Open Firebase Console -> **Authentication** -> **Sign-in method** -> Enable **Email/Password**.
   - Go to **Users** -> **Add user** -> Create your owner account (`ibadullahsultan11@gmail.com`) with your chosen production password.
   - Mark the email as verified (or send/confirm verification) because `firestore.rules` and `storage.rules` require `email_verified == true`.
2. **Enable Cloud Firestore & Deploy Rules/Indexes**:
   - Open Firebase Console -> **Firestore Database** -> **Create database** (Production mode).
   - Deploy rules and indexes using Firebase CLI:
     ```bash
     npm install -g firebase-tools
     firebase login
     firebase use newibadedi
     firebase deploy --only firestore:rules,firestore:indexes
     ```
3. **Enable Firebase Storage & Deploy Rules**:
   - Open Firebase Console -> **Storage** -> **Get started**.
   - Deploy Storage rules:
     ```bash
     firebase deploy --only storage
     ```
4. **Deploy Cloud Functions & Set Admin Claim + Server-Side PIN** *(requires Blaze plan for Cloud Functions v2; if on Spark plan, `auth-service.js` falls back to admin-only `adminConfig/security` after Firebase Auth succeeds)*:
   ```bash
   cd functions
   npm install
   cd ..
   firebase deploy --only functions
   ```
   To set the `admin: true` custom claim and initialize your PIN hash from CLI:
   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node functions/scripts/set-admin-claim.js YOUR_PIN
   ```
5. **Authorize Netlify Domain in Firebase**:
   - After deploying to Netlify, go to Firebase Console -> **Authentication** -> **Settings** -> **Authorized domains** -> Add your `your-site.netlify.app` (and custom domain).

## Netlify Deployment

1. Drag-and-drop the extracted project folder (containing `index.html`, `css/`, `js/`, `assets/`, `netlify.toml`) to **Netlify Drop** (`https://app.netlify.com/drop`), OR connect your Git repository with publish directory `.`.
2. Open your Netlify HTTPS URL.
3. Tap the footer `&copy;` symbol **5 times quickly** to open the 3-step admin login (PIN -> Gmail -> Password).
4. On first login, the admin panel automatically seeds default content into Firestore if `settings/main` does not exist yet.
