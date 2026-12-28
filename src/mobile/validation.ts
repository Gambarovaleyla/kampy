export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Same minimum as the API (AuthService::newPassword). */
export const MIN_PASSWORD = 6;
export const passwordHint = `En az ${MIN_PASSWORD} karakter. Harf, rakam ve noktalama işareti karışımı önerilir.`;
