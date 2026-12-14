import { describe, expect, it } from "vitest";
import { splitSql } from "../../src/server/devMigrate";

describe("splitSql", () => {
  it("splits statements and drops comments", () => {
    const sql = `-- header\nCREATE TABLE a (x TEXT); -- trailing\n\nINSERT INTO a VALUES ('x');\n`;
    expect(splitSql(sql)).toEqual(["CREATE TABLE a (x TEXT);", "INSERT INTO a VALUES ('x');"]);
  });
  it("keeps semicolons and -- inside quotes", () => {
    expect(splitSql(`INSERT INTO a VALUES ('a;b -- c');`)).toEqual([`INSERT INTO a VALUES ('a;b -- c');`]);
  });
  it("keeps CREATE TRIGGER ... BEGIN ... END together", () => {
    const sql = `CREATE TRIGGER t AFTER INSERT ON a BEGIN UPDATE b SET n = n + 1; DELETE FROM c; END;\nSELECT 1;`;
    const out = splitSql(sql);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(/^CREATE TRIGGER[\s\S]*END;$/);
    expect(out[1]).toBe("SELECT 1;");
  });
  it("ignores empty statements and keeps a final statement without semicolon", () => {
    expect(splitSql(";;\nSELECT 2")).toEqual(["SELECT 2"]);
  });
});
