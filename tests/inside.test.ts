import { describe, expect, it } from "vitest";
import { isShow, showNote } from "../src/ui/inside";

describe("inside view notes", () => {
  it("knows its views", () => {
    expect(isShow("growth")).toBe(true);
    expect(isShow("potential")).toBe(true);
    expect(isShow("cells")).toBe(true);
    expect(isShow("world")).toBe(false);
  });

  it("explains each inside view and stays quiet for plain cells", () => {
    expect(showNote("cells", 0.15)).toBeNull();
    expect(showNote("potential", 0.15)?.text).toContain("μ (0.15)");
    expect(showNote("growth", 0.15)?.keys).toEqual({ up: "growing", down: "shrinking" });
  });
});
