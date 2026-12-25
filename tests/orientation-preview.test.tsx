/** R-009: opening the confirm tool must not confirm or save anything by itself. */
import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrientationStudio } from "@/components/orientation/orientation-studio";

describe("R-009 orientation preview never pre-confirms", () => {
  it("a street-side estimate seeds the arrow but not 'north confirmed' or the entrance", () => {
    const onConfirm = vi.fn();
    const html = renderToStaticMarkup(
      <OrientationStudio onConfirm={onConfirm} seed={{ outwardBearingDeg: 336, northScreenAngle: 0, northConfirmed: false, northType: "true", entranceKnown: false }} />,
    );
    // north box unchecked
    expect(html).toMatch(/<input type="checkbox"(?![^>]*checked)[^>]*>\s*North confirmed/);
    // confirm disabled, with the reason shown
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-confirm-orientation/);
    expect(html).toContain("data-confirm-blocked");
    expect(html).toContain("Drag the arrow from the door to the outside first");
    // rendering never calls back
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("no inferred door zone is preselected", () => {
    const html = renderToStaticMarkup(<OrientationStudio onConfirm={() => {}} seed={{ outwardBearingDeg: 336, zone: null }} />);
    expect(html).toMatch(/<dd[^>]*>Unknown<\/dd>/);
  });
});
