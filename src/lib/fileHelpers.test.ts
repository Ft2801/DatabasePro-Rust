import { describe, expect, it } from "vitest";
import {
  displayFileNames,
  formatFileSize,
  formatMultiFileValue,
  parseMultiFileValue,
  triggerBrowserDownload,
} from "./fileHelpers";
import { firstOf } from "../test/setup";

describe("parseMultiFileValue", () => {
  it("restituisce array vuoto per stringa nulla o vuota", () => {
    expect(parseMultiFileValue(null)).toEqual([]);
    expect(parseMultiFileValue("")).toEqual([]);
    expect(parseMultiFileValue("   ")).toEqual([]);
  });

  it("parsa un singolo file nel formato orig|stored", () => {
    const r = parseMultiFileValue("report.pdf|abc.enc");
    expect(r).toHaveLength(1);
    expect(firstOf(r).original_name).toBe("report.pdf");
    expect(firstOf(r).stored_name).toBe("abc.enc");
  });

  it("parsa più file separati da ;;", () => {
    const r = parseMultiFileValue("a.txt|x.enc;;b.txt|y.enc");
    expect(r).toHaveLength(2);
    const [first, second] = r;
    if (first === undefined || second === undefined) {
      throw new Error("Attesi due file parsati");
    }
    expect(first.original_name).toBe("a.txt");
    expect(second.stored_name).toBe("y.enc");
  });

  it("supporta il formato legacy senza separatore", () => {
    const r = parseMultiFileValue("legacy.enc");
    expect(r).toHaveLength(1);
    expect(firstOf(r).original_name).toBe("legacy.enc");
    expect(firstOf(r).stored_name).toBe("legacy.enc");
  });

  it("ignora segmenti vuoti", () => {
    const r = parseMultiFileValue("a|x;;  ;;b|y");
    expect(r).toHaveLength(2);
  });
});

describe("formatMultiFileValue", () => {
  it("serializza una lista vuota come stringa vuota", () => {
    expect(formatMultiFileValue([])).toBe("");
  });

  it("serializza un singolo file", () => {
    const r = formatMultiFileValue([{ original_name: "a.txt", stored_name: "x.enc" }]);
    expect(r).toBe("a.txt|x.enc");
  });

  it("serializza più file separati da ;;", () => {
    const r = formatMultiFileValue([
      { original_name: "a.txt", stored_name: "x.enc" },
      { original_name: "b.txt", stored_name: "y.enc" },
    ]);
    expect(r).toBe("a.txt|x.enc;;b.txt|y.enc");
  });
});

describe("displayFileNames", () => {
  it("restituisce stringa vuota per input vuoto", () => {
    expect(displayFileNames(null)).toBe("");
    expect(displayFileNames("")).toBe("");
  });

  it("restituisce un nome singolo", () => {
    expect(displayFileNames("a.txt|x.enc")).toBe("a.txt");
  });

  it("restituisce più nomi separati da virgola", () => {
    expect(displayFileNames("a.txt|x.enc;;b.txt|y.enc")).toBe("a.txt, b.txt");
  });
});

describe("formatFileSize", () => {
  it("formatta byte inferiori a 1 KB", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(512)).toBe("512 B");
  });

  it("formatta byte tra 1 KB e 1 MB", () => {
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(1024 * 1024 - 1)).toMatch(/KB$/);
  });

  it("formatta byte a partire da 1 MB", () => {
    expect(formatFileSize(1024 * 1024)).toBe("1.0 MB");
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

describe("triggerBrowserDownload", () => {
  it("crea un anchor con il nome file e lo clicca", () => {
    const data = new Uint8Array([1, 2, 3]);
    const created: string[] = [];
    const originalCreate = document.createElement.bind(document);

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = originalCreate(tag);
      if (tag === "a") {
        Object.defineProperty(el, "click", { value: () => created.push("clicked") });
        Object.defineProperty(el, "href", { value: "", writable: true });
        Object.defineProperty(el, "download", { value: "", writable: true });
      }
      return el;
    });

    vi.spyOn(document.body, "appendChild").mockImplementation((node: Node) => node);
    vi.spyOn(document.body, "removeChild").mockImplementation((node: Node) => node);
    const revokeSpy = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: () => "blob:fake", revokeObjectURL: revokeSpy });

    triggerBrowserDownload(data, "file.bin");
    expect(created).toEqual(["clicked"]);
    expect(revokeSpy).toHaveBeenCalledWith("blob:fake");

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});
