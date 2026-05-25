import { formatBytes, formatRelativeTime, truncateText, getStatusColor } from "@/lib/utils";

describe("formatBytes", () => {
  it("formats bytes correctly", () => {
    expect(formatBytes(0)).toBe("0 Bytes");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1048576)).toBe("1 MB");
    expect(formatBytes(1073741824)).toBe("1 GB");
  });
});

describe("truncateText", () => {
  it("truncates text over max length", () => {
    expect(truncateText("Hello World", 5)).toBe("Hello...");
    expect(truncateText("Hi", 10)).toBe("Hi");
  });
});

describe("getStatusColor", () => {
  it("returns correct color classes", () => {
    expect(getStatusColor("indexed")).toContain("green");
    expect(getStatusColor("failed")).toContain("red");
    expect(getStatusColor("pending")).toContain("yellow");
    expect(getStatusColor("processing")).toContain("blue");
  });
});
