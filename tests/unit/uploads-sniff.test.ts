import { describe, expect, it } from "vitest";
import { extensionAllowed, extensionOf, indexOfBytes, sniff } from "../../src/server/uploads/sniff";

const bytes = (...parts: (string | number[])[]) => {
  const out: number[] = [];
  for (const p of parts) if (typeof p === "string") out.push(...new TextEncoder().encode(p));
  else out.push(...p);
  return new Uint8Array(out);
};

const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "rest");
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF");
const GIF = bytes("GIF89a", [1, 0, 1, 0]);
const WEBP = bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ");
const PDF = bytes("%PDF-1.7\n%...");
const ZIP = bytes([0x50, 0x4b, 0x03, 0x04], "data");
const docx = (extra = "") => bytes([0x50, 0x4b, 0x03, 0x04], "....[Content_Types].xml....word/document.xml", extra);

describe("sniff allowlist", () => {
  it.each([
    ["photo.png", PNG, "image/png", false],
    ["photo.JPG", JPEG, "image/jpeg", false],
    ["photo.jpeg", JPEG, "image/jpeg", false],
    ["anim.gif", GIF, "image/gif", false],
    ["pic.webp", WEBP, "image/webp", false],
    ["cv.pdf", PDF, "application/pdf", false],
    ["notes.txt", bytes("Hello\r\nWorld\t✓"), "text/plain", false],
    ["data.csv", bytes("a,b\n1,2\n"), "text/csv", false],
    ["cv.docx", docx(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", true],
    ["files.zip", ZIP, "application/zip", true],
  ])("accepts %s", (name, b, mime, unscanned) => {
    const r = sniff(name, b);
    expect(r).toMatchObject({ ok: true, mime, unscanned });
  });

  it("accepts xlsx and pptx packages with their own folders only", () => {
    const xlsx = bytes([0x50, 0x4b, 0x03, 0x04], "[Content_Types].xml xl/workbook.xml");
    expect(sniff("a.xlsx", xlsx).ok).toBe(true);
    expect(sniff("a.pptx", xlsx).ok).toBe(false);
  });
});

describe("sniff blocks", () => {
  it.each([
    ["setup.exe", bytes("MZ", [0x90, 0, 3, 0])],
    ["invoice.pdf.exe", PDF],
    ["page.html", bytes("<html></html>")],
    ["logo.svg", bytes("<svg xmlns='http://www.w3.org/2000/svg'/>")],
    ["data.xml", bytes("<?xml version='1.0'?>")],
    ["macro.docm", docx()],
    ["disk.iso", bytes("CD001")],
    ["run.sh", bytes("#!/bin/sh\n")],
    ["noext", PDF],
    [".pdf", PDF],
  ])("refuses %s by extension", (name, b) => {
    expect(sniff(name, b)).toEqual({ ok: false, reason: "extension" });
  });

  it.each([
    ["invoice.pdf", bytes("MZ", [0x90, 0, 3, 0], "%PDF-")],
    ["photo.png", bytes([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])],
    ["notes.txt", bytes("#!/usr/bin/env python\nprint(1)")],
    ["notes.txt", bytes("  <!DOCTYPE html><script>alert(1)</script>")],
    ["notes.txt", bytes([0xef, 0xbb, 0xbf], "<svg onload=alert(1)>")],
    ["notes.txt", bytes("abc", [0], "def")],
    ["notes.txt", bytes([0xff, 0xfe, 0x00])],
    ["photo.png", JPEG],
    ["cv.docx", docx("xl/vbaProject.bin")],
    ["cv.docx", ZIP],
    ["legacy.zip", bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
  ])("refuses %s when the bytes don't match or are dangerous", (name, b) => {
    expect(sniff(name, b)).toEqual({ ok: false, reason: "content" });
  });

  it("refuses empty files", () => {
    expect(sniff("a.txt", new Uint8Array(0))).toEqual({ ok: false, reason: "empty" });
  });

  it("refuses an ISO image renamed to .zip-sized pdf", () => {
    const iso = new Uint8Array(0x8001 + 10);
    iso.set(bytes("%PDF-"), 0);
    iso.set(bytes("CD001"), 0x8001);
    expect(sniff("x.pdf", iso)).toEqual({ ok: false, reason: "content" });
  });
});

describe("helpers", () => {
  it("extensionOf and extensionAllowed", () => {
    expect(extensionOf("a/b/c.PDF")).toBe("pdf");
    expect(extensionOf(".bashrc")).toBe("");
    expect(extensionAllowed("x.png")).toBe(true);
    expect(extensionAllowed("x.__proto__")).toBe(false);
    expect(extensionAllowed("x.exe")).toBe(false);
  });
  it("indexOfBytes", () => {
    expect(indexOfBytes(bytes("aaab"), bytes("ab"))).toBe(2);
    expect(indexOfBytes(bytes("abc"), bytes("cd"))).toBe(-1);
  });
});
