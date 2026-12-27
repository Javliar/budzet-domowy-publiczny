// Klucze localStorage aplikacji. Wartości nie mogą się zmieniać — inaczej użytkownik straci zapisane ustawienia.

export const THEME_STORAGE_KEY = 'budzet-domowy:theme';
export const ONBOARDING_DISMISSED_KEY = 'budzet-domowy:onboarding-dismissed';
export const ONBOARDING_STEP_KEY = 'budzet-domowy:onboarding-step';
export const LAST_APP_CHECK_KEY = 'budzet-domowy:last-attention-check';
export const LAST_STARTUP_REFRESH_KEY = 'budzet-domowy:last-startup-refresh';
export const profileOnboardingKey = (base: string, profileId?: string | null): string => `${base}:${profileId || 'setup'}`;

