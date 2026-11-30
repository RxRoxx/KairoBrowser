import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface WalletStore {
  publicKey: string | null;
  secretKey: string | null;
  setWallet: (publicKey: string, secretKey: string) => void;
  clearWallet: () => void;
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
      name: 'kairoos-wallet-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ publicKey: state.publicKey, secretKey: state.secretKey }),
    },
  ),
);
