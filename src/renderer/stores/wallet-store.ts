import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface WalletStore {
  publicKey: string | null;
  secretKey: string | null;
  setWallet: (publicKey: string, secretKey: string) => void;
  clearWallet: () => void;
}

const WALLET_KEY = 'kairobrowser-wallet-v1';
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem(WALLET_KEY) === null) {
    const previous = localStorage.getItem('kairoos-wallet-v1');
    if (previous !== null) localStorage.setItem(WALLET_KEY, previous);
  }
} catch {
  // A missing wallet just starts locked.
}

/** Secret stays in this browser profile. It is not part of the chrome snapshot. */
export const useWalletStore = create<WalletStore>()(
  persist(
    (set) => ({
      publicKey: null,
      secretKey: null,
      setWallet: (publicKey, secretKey) => set({ publicKey, secretKey }),
      clearWallet: () => set({ publicKey: null, secretKey: null }),
    }),
    {
      name: WALLET_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ publicKey: state.publicKey, secretKey: state.secretKey }),
    },
  ),
);
