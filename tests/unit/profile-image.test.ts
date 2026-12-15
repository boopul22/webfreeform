import { describe, expect, it } from "vitest";
import { profileImage } from "../../src/server/app/account";

describe("profileImage", () => {
  it("keeps Google profile pictures", () => {
    expect(profileImage("https://lh3.googleusercontent.com/a/ACg8ocK=s96-c")).toBe("https://lh3.googleusercontent.com/a/ACg8ocK=s96-c");
  });
  it("drops anything the dashboard CSP would block, or that isn't a plain https URL", () => {
    expect(profileImage(null)).toBeNull();
    expect(profileImage("")).toBeNull();
    expect(profileImage("http://lh3.googleusercontent.com/a/x")).toBeNull();
    expect(profileImage("https://evil.example/googleusercontent.com/a.png")).toBeNull();
    expect(profileImage("https://googleusercontent.com.evil.example/a.png")).toBeNull();
    expect(profileImage('https://lh3.googleusercontent.com/a/x" onerror="x')).toBeNull();
  });
});
