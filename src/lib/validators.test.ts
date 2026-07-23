import { describe, expect, it } from "vitest";
import {
  desanitizeText,
  sanitizeText,
  todayIsoDate,
  validateDate,
  validateEmail,
  validateNumber,
  validatePasswordPolicy,
  validateText,
} from "./validators";

describe("validateText", () => {
  it("valida testo entro i limiti", () => {
    expect(validateText("ciao").valid).toBe(true);
  });

  it("rifiuta testo vuoto quando minLength > 0", () => {
    const r = validateText("", 1);
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Minimo 1");
  });

  it("accetta testo vuoto quando minLength = 0", () => {
    expect(validateText("").valid).toBe(true);
  });

  it("rifiuta testo oltre maxLength", () => {
    const r = validateText("abcdefgh", 0, 5);
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Massimo 5");
  });

  it("accetta testo esattamente a maxLength", () => {
    expect(validateText("abcde", 0, 5).valid).toBe(true);
  });

  it("usa valori predefiniti sensati", () => {
    expect(validateText("testo normale").valid).toBe(true);
  });
});

describe("validateNumber", () => {
  it("rifiuta stringa vuota", () => {
    expect(validateNumber("").valid).toBe(false);
  });

  it("rifiuta testo non numerico", () => {
    expect(validateNumber("abc").valid).toBe(false);
  });

  it("accetta intero", () => {
    expect(validateNumber("42").valid).toBe(true);
  });

  it("accetta decimale", () => {
    expect(validateNumber("3.14").valid).toBe(true);
  });

  it("accetta negativo", () => {
    expect(validateNumber("-7").valid).toBe(true);
  });
});

describe("validateDate", () => {
  it("rifiuta stringa vuota", () => {
    expect(validateDate("").valid).toBe(false);
  });

  it("rifiuta formato errato", () => {
    expect(validateDate("2024/01/01").valid).toBe(false);
    expect(validateDate("01-01-2024").valid).toBe(false);
    expect(validateDate("24-12-2024").valid).toBe(false);
  });

  it("accetta formato AAAA-MM-GG valido", () => {
    expect(validateDate("2024-12-25").valid).toBe(true);
  });

  it("rifiuta data non valida ma formalmente corretta", () => {
    expect(validateDate("2024-13-01").valid).toBe(false);
    expect(validateDate("2024-02-31").valid).toBe(false);
  });
});

describe("validateEmail", () => {
  it("accetta email vuota (opzionale)", () => {
    expect(validateEmail("").valid).toBe(true);
  });

  it("accetta email ben formata", () => {
    expect(validateEmail("user@example.com").valid).toBe(true);
    expect(validateEmail("a.b+c@sub.example.org").valid).toBe(true);
  });

  it("rifiuta email malformata", () => {
    expect(validateEmail("nonemail").valid).toBe(false);
    expect(validateEmail("a@b").valid).toBe(false);
    expect(validateEmail("a@b.c").valid).toBe(false);
  });
});

describe("sanitizeText / desanitizeText", () => {
  it("sanitizza e ripristina i caratteri speciali", () => {
    const original = `<a href="x">ciao & baci</a>`;
    const s = sanitizeText(original);
    expect(s).not.toContain("<");
    expect(s).not.toContain(">");
    expect(s).not.toContain('"');
    expect(desanitizeText(s)).toBe(original);
  });

  it("sanitizza apostrofi", () => {
    const s = sanitizeText("l'apostrofo");
    expect(s).not.toContain("'");
    expect(desanitizeText(s)).toBe("l'apostrofo");
  });

  it("gestisce stringa vuota senza errori", () => {
    expect(sanitizeText("")).toBe("");
    expect(desanitizeText("")).toBe("");
  });

  it("non altera testo semplice", () => {
    expect(sanitizeText("testo normale 123")).toBe("testo normale 123");
  });

  it("desanitize ripristina & per ultimo evitando doppi decode", () => {
    const original = "&lt;";
    const s = sanitizeText(original);
    expect(desanitizeText(s)).toBe(original);
  });
});

describe("todayIsoDate", () => {
  it("restituisce una data nel formato AAAA-MM-GG", () => {
    const iso = todayIsoDate();
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("la data odierna è valida come oggetto Date", () => {
    const iso = todayIsoDate();
    const d = new Date(iso + "T00:00:00");
    expect(Number.isNaN(d.getTime())).toBe(false);
  });
});

describe("validatePasswordPolicy", () => {
  it("rifiuta password troppo corta", () => {
    expect(validatePasswordPolicy("ab1").valid).toBe(false);
  });

  it("rifiuta password senza cifra", () => {
    expect(validatePasswordPolicy("abcdefgh").valid).toBe(false);
  });

  it("rifiuta password senza lettera", () => {
    expect(validatePasswordPolicy("12345678").valid).toBe(false);
  });

  it("rifiuta caratteri non alfanumerici", () => {
    expect(validatePasswordPolicy("ab12!!").valid).toBe(false);
  });

  it("accetta password conforme alla policy", () => {
    expect(validatePasswordPolicy("Admin1").valid).toBe(true);
  });
});
