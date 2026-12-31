/// <reference types="vite/client" />

declare module 'virtual:firebase-applet-config' {
  const config: {
    projectId?: string;
    appId?: string;
    apiKey?: string;
    authDomain?: string;
    firestoreDatabaseId?: string;
    storageBucket?: string;
    messagingSenderId?: string;
    measurementId?: string;
    oAuthClientId?: string;
    recaptchaSiteKey?: string;
  } | null;
  export default config;
}
