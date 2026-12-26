import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";
import { Panel, PanelNote } from "./panel";
import { Stat, StatStrip } from "./stat-strip";

describe("Panel", () => {
  it("keeps the state out of the title", () => {
    render(
      <Panel title="À valider" status="3 en attente">
        <PanelNote>Rien</PanelNote>
      </Panel>,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("À valider");
    expect(screen.getByText("3 en attente")).toBeTruthy();
  });

  it("goes one level down under the title of a section", () => {
    render(
      <Panel as="h3" title="Migration Rails">
        <PanelNote>Rien</PanelNote>
      </Panel>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Migration Rails" })).toBeTruthy();
  });
});

describe("StatStrip", () => {
  it("pairs each value with its label", () => {
    render(
      <StatStrip>
        <Stat value={12} label="Demandes" />
        <Stat value={3} label="À traiter" active data-testid="todo" />
      </StatStrip>,
    );

    expect(screen.getByText("Demandes").tagName).toBe("DT");
    expect(screen.getByText("12").tagName).toBe("DD");
    expect(screen.getByTestId("todo").getAttribute("data-active")).toBe("true");
  });
});

describe("EmptyState", () => {
  it("says what is missing and offers the action", () => {
    render(
      <EmptyState
        title="Aucune demande"
        description="Publiez la première."
        action={<button type="button">Publier</button>}
      />,
    );

    expect(screen.getByText("Aucune demande")).toBeTruthy();
    expect(screen.getByText("Publiez la première.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publier" })).toBeTruthy();
  });
});
