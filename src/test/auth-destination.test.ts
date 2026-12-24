import { beforeEach, describe, expect, it } from "vitest";
import { adminDestinationKey, clearSignInDestination, rememberSignInDestination, signInDestination } from "@/lib/auth-destination";

describe("Return to operations after sign-in", () => {
  beforeEach(() => sessionStorage.clear());
  it("keeps /admin through the sign-in redirect and page reload", () => {
    rememberSignInDestination("/admin", sessionStorage);
    rememberSignInDestination("/auth", sessionStorage);
    expect(signInDestination("/workspace", sessionStorage)).toBe("/admin");
    rememberSignInDestination("/auth", sessionStorage);
    expect(signInDestination("/workspace", sessionStorage)).toBe("/admin");
  });
  it("does not change ordinary workspace or invitation sign-in", () => {
    expect(signInDestination("/workspace", sessionStorage)).toBe("/workspace");
    rememberSignInDestination("/admin", sessionStorage);
    expect(signInDestination("/team", sessionStorage)).toBe("/team");
    rememberSignInDestination("/workspace", sessionStorage);
    expect(signInDestination("/workspace", sessionStorage)).toBe("/workspace");
  });
  it("rejects external or arbitrary destinations", () => {
    for (const value of ["https://example.org", "//example.org", "/admin?evil=1", "/unknown"]) {
      sessionStorage.setItem(adminDestinationKey, value);
      expect(signInDestination("/workspace", sessionStorage)).toBe("/workspace");
    }
  });
  it("clears the hint after arriving or signing in", () => {
    rememberSignInDestination("/admin", sessionStorage);
    clearSignInDestination(sessionStorage);
    expect(signInDestination("/workspace", sessionStorage)).toBe("/workspace");
  });
});