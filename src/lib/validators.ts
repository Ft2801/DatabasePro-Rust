/**
 * Validazione e sanitizzazione degli input utente, equivalente diretto di
 * validators.py. La sanitizzazione HTML-escape viene applicata prima di
 * salvare il testo su database e rimossa in fase di visualizzazione, così
 * da preservare caratteri speciali senza rischi di injection nella UI.
 */

export interface ValidationResult {
  valid: boolean;
  error: string;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function validateText(
  value: string,
  minLength = 0,
  maxLength = 5000,
): ValidationResult {
  if (!value && minLength > 0) {
    return { valid: false, error: `Minimo ${minLength} caratteri richiesti` };
  }
  if (value.length > maxLength) {
    return { valid: false, error: `Massimo ${maxLength} caratteri consentiti` };
  }
  return { valid: true, error: "" };
}

export function validateNumber(value: string): ValidationResult {
  if (!value) {
    return { valid: false, error: "Numero richiesto" };
  }
  if (Number.isNaN(Number(value))) {
    return { valid: false, error: "Formato numero non valido" };
  }
  return { valid: true, error: "" };
}

export function validateDate(value: string): ValidationResult {
  if (!value) {
    return { valid: false, error: "Data richiesta" };
  }
  if (!DATE_REGEX.test(value)) {
    return { valid: false, error: "Data non valida. Usa il formato AAAA-MM-GG" };
  }
  const [yStr, mStr, dStr] = value.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return { valid: false, error: "Data non valida. Usa il formato AAAA-MM-GG" };
  }
  const date = new Date(y, m - 1, d);
  // Verifica che la data ricostruita coincida con i componenti originali:
  // JavaScript normalizza automaticamente date come il 31 febbraio facendole
  // slittare al 3 marzo, quindi controlliamo la coerenza giorno/mese.
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return { valid: false, error: "Data non valida. Usa il formato AAAA-MM-GG" };
  }
  return { valid: true, error: "" };
}

export function validateEmail(value: string): ValidationResult {
  if (!value) {
    return { valid: true, error: "" };
  }
  if (EMAIL_REGEX.test(value)) {
    return { valid: true, error: "" };
  }
  return { valid: false, error: "Formato email non valido" };
}

/** Sanitizza il testo prima di salvarlo, escapando i caratteri speciali HTML. */
export function sanitizeText(value: string): string {
  if (!value) return value;
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Inverte la sanitizzazione per la visualizzazione. */
export function desanitizeText(value: string): string {
  if (!value) return value;
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Formatta la data odierna nel formato AAAA-MM-GG usato dalle colonne DATA. */
export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Verifica la policy di password: solo alfanumerici, almeno una lettera e una cifra, minimo 4 caratteri. */
export function validatePasswordPolicy(password: string): ValidationResult {
  if (password.length < 4) {
    return { valid: false, error: "La password deve essere lunga almeno 4 caratteri" };
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const onlyAlnum = /^[A-Za-z0-9]+$/.test(password);
  if (!onlyAlnum || !hasLetter || !hasDigit) {
    return {
      valid: false,
      error: "La password deve contenere solo lettere e numeri, almeno una lettera e un numero",
    };
  }
  return { valid: true, error: "" };
}
