import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SHELL_TYPOGRAPHY } from "@fitness-battle/shared";
import { Section, SectionStack, TextAction, AppText, FeatureCard } from "./section";
it("labels semantic sections and preserves full titles and specific action names", () => {
  const html = renderToStaticMarkup(createElement(Section, { title: "Long personal achievement collection", action: createElement(TextAction, { href: "/you/achievements", label: "View all", accessibilityLabel: "View all achievements" }), children: createElement(AppText, { role: "label", children: "Morning run" }) }));
  expect(html).toMatch(/<section[^>]+aria-labelledby=/);
  expect(html).toMatch(/<h2 id=/);
  expect(html).toContain('aria-label="View all achievements"');
  expect(html).toContain('href="/you/achievements"');
  expect(html).toContain("Long personal achievement collection");
  expect(html).not.toContain("text-overflow");
});
it("ignores absent children when separating peer sections", () => {
  const html = renderToStaticMarkup(createElement(SectionStack, { children: [null, createElement("p", { key: "one" }, "One"), false, createElement("p", { key: "two" }, "Two")] }));
  expect(html.match(/class="ui-section-boundary"/g)).toHaveLength(1);
});

it("keeps the selected recipe when a caller supplies typography overrides", () => {
  const html = renderToStaticMarkup(createElement(AppText, { role: "label", style: { fontSize: 99, fontWeight: 500, letterSpacing: 3, textTransform: "uppercase", color: "red" } }, "GPS Tracked"));
  expect(html).toContain(`font-size:${SHELL_TYPOGRAPHY.label.size / 16}rem`);
  expect(html).toContain(`font-weight:${SHELL_TYPOGRAPHY.label.weight}`);
  expect(html).toContain(`letter-spacing:${SHELL_TYPOGRAPHY.label.tracking}em`);
  expect(html).toContain("text-transform:none");
  expect(html).toContain("color:red");
  expect(html).not.toContain("99px");
});

it("uses the same card structure and recipes for upcoming and navigable features", () => {
  const upcoming = renderToStaticMarkup(createElement(FeatureCard, { title: "Weekly field", description: "See this week's standings.", badge: "Open" }));
  const destination = renderToStaticMarkup(createElement(FeatureCard, { title: "Beyond this week", description: "All-time rankings.", href: "/pace" }));
  for (const html of [upcoming, destination]) {
    expect(html).toContain('class="ui-feature-card"');
    expect(html).toMatch(new RegExp(`<h2[^>]*font-size:${SHELL_TYPOGRAPHY.heading.size / 16}rem`));
    expect(html).toMatch(new RegExp(`<p[^>]*font-size:${SHELL_TYPOGRAPHY.body.size / 16}rem`));
  }
  expect(upcoming).toMatch(/^<section/);
  expect(destination).toMatch(/^<a/);
  expect(destination).toContain('href="/pace"');
});

 it("distinguishes a screen title from its subordinate sections without changing default sections", () => {
  const html = renderToStaticMarkup(createElement(Section, { title: "Your training", titleRole: "display", children: createElement(Section, { title: "Personal records", children: "Record" }) }));
  expect(html).toMatch(new RegExp(`<h1[^>]*font-size:${SHELL_TYPOGRAPHY.display.size / 16}rem[^>]*>Your training<\\/h1>`));
  expect(html).toMatch(new RegExp(`<h2[^>]*font-size:${SHELL_TYPOGRAPHY.heading.size / 16}rem[^>]*>Personal records<\\/h2>`));
 });
