# My Money — setup guide

## Part 1: Update the app on GitHub
Upload ALL files in this folder to your `my-money` repository (Add file → Upload files),
replacing the old ones. Then open https://mohammadrashedulhasan87-hub.github.io/my-money
It works right away in "offline profile" mode.

## Part 2: Turn on login & sign up (Firebase, free)
1. Go to https://console.firebase.google.com → Create a project → name it "my-money" (Google Analytics: off).
2. Build → Authentication → Get started → Sign-in method:
   - Enable **Email/Password**
   - Enable **Google** (pick your support email) 
3. Authentication → Settings → Authorized domains → Add domain:
   `mohammadrashedulhasan87-hub.github.io`
4. Build → Firestore Database → Create database → choose location **asia-northeast3 (Seoul)** → Start in **production mode**.
5. Firestore → **Rules** tab → paste the contents of `firestore.rules` → Publish.
6. Project settings (⚙️) → Your apps → **Web (</>)** → nickname "my-money" → Register.
   Copy the `firebaseConfig` values.
7. On GitHub, open `config.js` → ✏️ edit → replace `null` with your config:
   window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "..." };
   Commit changes. Wait 1–2 minutes, reload the app → you'll see Sign in / Sign up.

The apiKey in config.js is safe to be public — your data is protected by the Firestore rules.
