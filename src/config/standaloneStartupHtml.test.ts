import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { standaloneStartupCss, standaloneStartupHtml } from "./standaloneStartupHtml";

const fixture = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

const stylesheet = readFileSync(new URL("../index.css", import.meta.url), "utf8");

describe("standalone Android startup HTML", () => {
  it("uses local styling and does not wait for decorative font imports", () => {
    const css = standaloneStartupCss(stylesheet, "standalone");
    expect(css).toContain('@import "tailwindcss"');
    expect(css).not.toContain("fonts.googleapis.com");
    expect(standaloneStartupCss(stylesheet, "production")).toBe(stylesheet);
  });

  it("only starts local resources before rendering its login", () => {
    const html = standaloneStartupHtml(fixture, "standalone");
    expect(html).toContain('id="root"');
    expect(html).toContain('type="module" src="/src/main.tsx"');
    expect(html).not.toMatch(/<(?:script|link)\b[^>]*\b(?:src|href)=["'](?:https?:)?\/\//i);
  });

  it.each(["production", "development"])(
    "preserves %s browser and Telegram bridge HTML",
    (mode) => {
      expect(standaloneStartupHtml(fixture, mode)).toBe(fixture);
      expect(fixture).toContain('src="https://telegram.org/js/telegram-web-app.js"');
      expect(fixture).toContain('href="https://fonts.googleapis.com/');
    }
  );
});
