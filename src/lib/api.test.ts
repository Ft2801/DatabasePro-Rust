import { beforeEach, describe, expect, it } from "vitest";
import { __resetInvokeHandler, __setInvokeHandler, firstOf } from "../test/setup";
import {
  addColumn,
  appDataDir,
  appVersion,
  authChangePassword,
  authLogin,
  canRedo,
  canUndo,
  configGet,
  configSet,
  createTable,
  dbBackup,
  dbOpen,
  dbSync,
  deleteAttachment,
  deleteRecord,
  dropTable,
  exportCsv,
  getColumns,
  getRecords,
  getTables,
  importCsv,
  insertRecord,
  openAttachment,
  performRedo,
  performUndo,
  readAttachment,
  readLocalFile,
  renameColumn,
  storeAttachment,
  updateRecord,
} from "./api";

beforeEach(() => {
  __resetInvokeHandler();
});

describe("auth API", () => {
  it("authLogin chiama auth_login con la password", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("auth_login");
      expect(args).toEqual({ password: "Admin1" });
      return true;
    });
    expect(await authLogin("Admin1")).toBe(true);
  });

  it("authChangePassword chiama auth_change_password con entrambe le password", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("auth_change_password");
      expect(args).toEqual({ currentPassword: "a", newPassword: "b" });
    });
    await authChangePassword("a", "b");
  });
});

describe("database lifecycle API", () => {
  it("dbOpen chiama db_open", async () => {
    __setInvokeHandler((cmd) => expect(cmd).toBe("db_open"));
    await dbOpen();
  });

  it("dbSync chiama db_sync", async () => {
    __setInvokeHandler((cmd) => expect(cmd).toBe("db_sync"));
    await dbSync();
  });

  it("dbBackup restituisce il nome file del backup", async () => {
    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("db_backup");
      return "backup_20240101_120000.db";
    });
    expect(await dbBackup()).toBe("backup_20240101_120000.db");
  });
});

describe("tables API", () => {
  it("getTables restituisce una lista di nomi", async () => {
    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("get_tables");
      return ["clienti", "fornitori"];
    });
    expect(await getTables()).toEqual(["clienti", "fornitori"]);
  });

  it("createTable passa i parametri corretti", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("create_table");
      expect(args).toEqual({
        tableName: "persone",
        columns: [{ name: "nome", col_type: "TESTO" }],
      });
    });
    await createTable("persone", [{ name: "nome", col_type: "TESTO" }]);
  });

  it("dropTable passa il nome tabella", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("drop_table");
      expect(args).toEqual({ tableName: "vecchia" });
    });
    await dropTable("vecchia");
  });
});

describe("columns API", () => {
  it("getColumns restituisce le colonne", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("get_columns");
      expect(args).toEqual({ tableName: "clienti" });
      return [{ cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null }];
    });
    const cols = await getColumns("clienti");
    expect(cols).toHaveLength(1);
    expect(firstOf(cols).name).toBe("id");
  });

  it("addColumn passa i parametri attesi", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("add_column");
      expect(args).toEqual({ tableName: "t", colName: "col", colType: "DATA" });
    });
    await addColumn("t", "col", "DATA");
  });

  it("renameColumn passa old e new name", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("rename_column");
      expect(args).toEqual({ tableName: "t", oldName: "a", newName: "b" });
    });
    await renameColumn("t", "a", "b");
  });
});

describe("records API", () => {
  it("getRecords passa la search come null quando omessa", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("get_records");
      expect(args).toEqual({ tableName: "t", search: null });
      return { columns: [], records: [] };
    });
    expect(await getRecords("t")).toEqual({ columns: [], records: [] });
  });

  it("getRecords passa la search quando fornita", async () => {
    __setInvokeHandler((_cmd, args) => {
      expect(args).toEqual({ tableName: "t", search: "abc" });
      return { columns: [], records: [] };
    });
    await getRecords("t", "abc");
  });

  it("insertRecord restituisce il nuovo id", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("insert_record");
      expect(args).toEqual({ tableName: "t", data: { nome: "Mario" } });
      return 7;
    });
    expect(await insertRecord("t", { nome: "Mario" })).toBe(7);
  });

  it("updateRecord passa id e dati", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("update_record");
      expect(args).toEqual({ tableName: "t", recordId: 3, data: { nome: "x" } });
    });
    await updateRecord("t", 3, { nome: "x" });
  });

  it("deleteRecord passa id", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("delete_record");
      expect(args).toEqual({ tableName: "t", recordId: 5 });
    });
    await deleteRecord("t", 5);
  });
});

describe("undo/redo API", () => {
  it("canUndo / canRedo restituiscono booleani", async () => {
    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("can_undo");
      return true;
    });
    expect(await canUndo()).toBe(true);

    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("can_redo");
      return false;
    });
    expect(await canRedo()).toBe(false);
  });

  it("performUndo / performRedo restituiscono il messaggio", async () => {
    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("perform_undo");
      return "Operazione annullata: insert";
    });
    expect(await performUndo()).toContain("annullata");

    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("perform_redo");
      return "Operazione ripristinata: insert";
    });
    expect(await performRedo()).toContain("ripristinata");
  });
});

describe("CSV API", () => {
  it("exportCsv passa il percorso", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("export_csv");
      expect(args).toEqual({ tableName: "t", filePath: "/tmp/x.csv" });
    });
    await exportCsv("t", "/tmp/x.csv");
  });

  it("importCsv restituisce il numero di record importati", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("import_csv");
      expect(args).toEqual({ tableName: "t", filePath: "/tmp/y.csv" });
      return 12;
    });
    expect(await importCsv("t", "/tmp/y.csv")).toBe(12);
  });
});

describe("attachments API", () => {
  it("storeAttachment converte Uint8Array in array di numeri", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("store_attachment");
      expect(args).toEqual({ fileName: "x.bin", data: [1, 2, 3] });
      return { original_name: "x.bin", stored_name: "uuid.enc" };
    });
    const r = await storeAttachment("x.bin", new Uint8Array([1, 2, 3]));
    expect(r.stored_name).toBe("uuid.enc");
  });

  it("readAttachment converte larray di numeri in Uint8Array", async () => {
    __setInvokeHandler(() => [10, 20, 30]);
    const r = await readAttachment("uuid.enc");
    expect(r).toBeInstanceOf(Uint8Array);
    expect(Array.from(r)).toEqual([10, 20, 30]);
  });

  it("openAttachment passa entrambi i nomi", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("open_attachment");
      expect(args).toEqual({ storedName: "s.enc", originalName: "o.pdf" });
    });
    await openAttachment("s.enc", "o.pdf");
  });

  it("deleteAttachment restituisce booleano", async () => {
    __setInvokeHandler(() => true);
    expect(await deleteAttachment("s.enc")).toBe(true);
  });
});

describe("local file API", () => {
  it("readLocalFile restituisce Uint8Array", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("read_local_file");
      expect(args).toEqual({ path: "/tmp/f.bin" });
      return [1, 2, 3, 4];
    });
    const r = await readLocalFile("/tmp/f.bin");
    expect(r).toBeInstanceOf(Uint8Array);
    expect(r.length).toBe(4);
  });
});

describe("config API", () => {
  it("configGet restituisce il valore o null", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("config_get");
      expect(args).toEqual({ key: "theme" });
      return "Elegant Dark";
    });
    expect(await configGet("theme")).toBe("Elegant Dark");

    __setInvokeHandler(() => null);
    expect(await configGet("absent")).toBeNull();
  });

  it("configSet passa la chiave e il valore", async () => {
    __setInvokeHandler((cmd, args) => {
      expect(cmd).toBe("config_set");
      expect(args).toEqual({ key: "k", value: 42 });
    });
    await configSet("k", 42);
  });
});

describe("metadata API", () => {
  it("appDataDir restituisce il percorso", async () => {
    __setInvokeHandler(() => "/home/u/.databasepro");
    expect(await appDataDir()).toBe("/home/u/.databasepro");
  });

  it("appVersion restituisce la versione", async () => {
    __setInvokeHandler(() => "1.0.0");
    expect(await appVersion()).toBe("1.0.0");
  });
});
