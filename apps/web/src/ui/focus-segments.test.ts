import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusSegments } from "./focus-segments";

describe("web FocusSegments", () => {
  let renderer: ReactTestRenderer | undefined;

  afterEach(async () => {
    if (renderer) await act(async () => renderer!.unmount());
    renderer = undefined;
    vi.unstubAllGlobals();
  });

  it("renders unified neutral soft-inset classes for regular and compact toggles", () => {
    const regular = renderToStaticMarkup(
      createElement(FocusSegments, {
        label: "Unit system",
        value: "us",
        options: [{ value: "us", label: "Imperial" }, { value: "metric", label: "Metric" }],
        onChange: vi.fn(),
      }),
    );
    expect(regular).toContain('class="focus-segments"');
    expect(regular).toContain('role="tablist"');
    expect(regular).toContain('aria-selected="true"');

    const compact = renderToStaticMarkup(
      createElement(FocusSegments, {
        compact: true,
        label: "Chart range",
        value: "fourWeeks",
        options: [{ value: "week", label: "1W" }, { value: "fourWeeks", label: "1M" }],
        onChange: vi.fn(),
      }),
    );
    expect(compact).toContain('class="focus-segments is-compact"');
  });

  it("switches tabs on click and keyboard arrows without firing on active option", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const onChange = vi.fn();
    await act(async () => {
      renderer = create(
        createElement(FocusSegments, {
          label: "Graph view",
          value: "trajectory",
          options: [
            { value: "trajectory", label: "Trajectory", icon: "progress" },
            { value: "event", label: "Event", icon: "scoring" },
          ],
          onChange,
        }),
      );
    });

    const tabs = renderer!.root.findAllByProps({ role: "tab" });
    await act(async () => tabs[0]!.props.onClick());
    expect(onChange).not.toHaveBeenCalled();

    await act(async () => tabs[1]!.props.onClick());
    expect(onChange).toHaveBeenCalledWith("event");

    const tablist = renderer!.root.findByProps({ role: "tablist" });
    await act(async () =>
      tablist.props.onKeyDown({
        key: "ArrowRight",
        preventDefault: vi.fn(),
      }),
    );
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
