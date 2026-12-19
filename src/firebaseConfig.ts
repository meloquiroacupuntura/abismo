/**
 * ============================================================================
 * CONFIGURAÇÃO DO FIREBASE REALTIME DATABASE (SDK v10 via CDN)
 * ============================================================================
 * Insira abaixo as credenciais do seu projeto Firebase para ativar salas
 * multiplayer online em tempo real (ou preencha `window.FIREBASE_CONFIG`
 * diretamente no arquivo `index.html`).
 *
 * Passos rápidos no Firebase Console:
 * 1. Crie um projeto em https://console.firebase.google.com/
 * 2. Ative o "Realtime Database" (em modo de teste ou com regras para /rooms)
 * 3. Registre um app Web e copie o objeto `firebaseConfig` abaixo.
 *
 * IMPORTANTE: Enquanto este objeto não estiver preenchido, o jogo funcionará
 * automaticamente em Modo Solo Local sem travamentos para testes imediatos.
 */
export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const firebaseConfig: FirebaseClientConfig = {
  apiKey: "",            // ex: "AIzaSy..."
  authDomain: "",        // ex: "meu-jogo.firebaseapp.com"
  databaseURL: "",       // ex: "https://meu-jogo-default-rtdb.firebaseio.com"
  projectId: "",         // ex: "meu-jogo"
  storageBucket: "",     // ex: "meu-jogo.appspot.com"
  messagingSenderId: "", // ex: "1234567890"
  appId: "",             // ex: "1:1234567890:web:abcdef"
};

declare global {
  interface Window {
    FIREBASE_CONFIG?: Partial<FirebaseClientConfig>;
  }
}

export function getActiveFirebaseConfig(): FirebaseClientConfig | null {
  const winCfg = typeof window !== 'undefined' ? window.FIREBASE_CONFIG : undefined;
  const merged: FirebaseClientConfig = {
    apiKey: (firebaseConfig.apiKey || winCfg?.apiKey || '').trim(),
    authDomain: (firebaseConfig.authDomain || winCfg?.authDomain || '').trim(),
    databaseURL: (firebaseConfig.databaseURL || winCfg?.databaseURL || '').trim(),
    projectId: (firebaseConfig.projectId || winCfg?.projectId || '').trim(),
    storageBucket: (firebaseConfig.storageBucket || winCfg?.storageBucket || '').trim(),
    messagingSenderId: (firebaseConfig.messagingSenderId || winCfg?.messagingSenderId || '').trim(),
    appId: (firebaseConfig.appId || winCfg?.appId || '').trim(),
  };

  const hasValidApiKey = merged.apiKey.length > 10 && !merged.apiKey.includes('SUA_');
  const hasValidDbUrl =
    merged.databaseURL.startsWith('https://') && !merged.databaseURL.includes('SEU_');
  const hasProjectId = merged.projectId.length > 2;

  if (hasValidApiKey && hasValidDbUrl && hasProjectId) {
    return merged;
  }
  return null;
}

export function isFirebaseConfigured(): boolean {
  return getActiveFirebaseConfig() !== null;
}
