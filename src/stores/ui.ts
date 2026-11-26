import { create } from 'zustand'

interface UiState {
  baseCurrencyView: 'GBP' | 'USD'
  setBaseCurrencyView: (c: 'GBP' | 'USD') => void
}

export const useUi = create<UiState>((set) => ({
  baseCurrencyView: 'GBP',
  setBaseCurrencyView: (baseCurrencyView) => set({ baseCurrencyView }),
}))
