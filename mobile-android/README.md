# TVA Portal — Android App With OS-Level Screenshot & Screen-Recording Blocking (`FLAG_SECURE`)

Because Chrome/Safari cannot block OS screenshots or screen recorders on a normal website, this ready-to-build **Android APK wrapper** loads your live portal (`https://tva-portal.vercel.app`) with Android's official **`FLAG_SECURE`** flag enabled.

On **every Android phone & tablet**, **`FLAG_SECURE`** truly blocks:
- Hardware screenshots (**Power + Volume Down**)
- Built-in Android screen recording & third-party recorders (**turns recording completely BLACK**)
- Recent-apps thumbnail previews
- Covers **ALL videos, PDFs, notes, assignments, and tests** automatically

## Build the APK in 5 Minutes (Free — Android Studio)
1. Install **Android Studio** (free): https://developer.android.com/studio
2. Open a terminal inside `c:\Users\Neha\TVA system\mobile-android` and run:
   ```powershell
   npm install
   npx cap add android
   ```
3. Replace the generated `MainActivity.java` file inside:
   `android\app\src\main\java\com\trishavictoryacademy\portal\MainActivity.java`
   with the included **`MainActivity.java`** (which enables `FLAG_SECURE`).
4. Run `npx cap open android`.
5. In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
6. Share the generated `app-debug.apk` (or signed release APK) with your batch students!

## Notes
- Every time you update `https://tva-portal.vercel.app`, the Android app updates **automatically** — no need to rebuild the APK!
- For **Windows/macOS desktop laptops** wanting black-screen hardware protection too, add a **Widevine/FairPlay DRM** provider (e.g. VdoCipher) or distribute a signed **Electron** wrapper with `setContentProtection(true)`.
