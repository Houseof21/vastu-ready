import { describe, expect, it } from "vitest";
import { embedSlug, embedSnippet, frameAncestors, normalizeEmbedDomain, sanitizeEmbedDomains } from "@/domain/embed";

describe("embed framing", () => {
  it("normalizes and rejects domains", () => {
    expect(normalizeEmbedDomain("https://www.Example.com/")).toBe("www.example.com");
    expect(normalizeEmbedDomain("http://example.com")).toBeNull();
    expect(normalizeEmbedDomain("*.example.com")).toBeNull();
    expect(normalizeEmbedDomain("example.com:8080")).toBeNull();
    expect(normalizeEmbedDomain("example.com/path")).toBeNull();
    expect(sanitizeEmbedDomains(["a.com", "A.com", "bad", 5])).toEqual(["a.com"]);
  });
  it("only /embed/<slug> can be framed, and only by allowed sites", () => {
    expect(frameAncestors("/workspace/x", ["a.com"])).toBe("'none'");
    expect(frameAncestors("/embed/jane-agent", ["a.com", "evil"])).toBe("'self' https://a.com");
    expect(frameAncestors("/embed/../workspace", ["a.com"])).toBe("'none'");
    expect(embedSlug("/embed/jane-agent/")).toBe("jane-agent");
  });
  it("builds a snippet", () => {
    expect(embedSnippet("https://app.test/", "jane")).toContain('src="https://app.test/embed/jane"');
  });
});
