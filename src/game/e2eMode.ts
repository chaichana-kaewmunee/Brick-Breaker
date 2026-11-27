export const isE2ETestMode =
  import.meta.env.MODE === 'e2e' && import.meta.env.VITE_E2E_TESTS === 'true';
