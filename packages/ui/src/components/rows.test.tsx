import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Node, Row, RowMeta, Rows, RowText, RowTitle } from "./rows";

describe("Rows", () => {
  it("stays a list for assistive technology", () => {
    render(
      <Rows>
        <li>
          <Row as="article" node={<Node />} status="Résolu" footer={<span>Rails</span>}>
            Premier
          </Row>
        </li>
        <li>
          <Row>Second</Row>
        </li>
      </Rows>,
    );

    expect(screen.getByRole("list")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("article").textContent).toContain("Résolu");
    expect(screen.getByText("Rails")).toBeTruthy();
  });

  it("draws its panel unless it already sits in one", () => {
    const { rerender } = render(<Rows data-testid="rows" />);
    expect(screen.getByTestId("rows").classList.contains("surface-card")).toBe(true);

    rerender(<Rows bare data-testid="rows" />);
    expect(screen.getByTestId("rows").classList.contains("surface-card")).toBe(false);
  });
});

describe("Row", () => {
  it("reads the title and the text before the state", () => {
    const { container } = render(
      <Row
        node={<Node />}
        head={<RowMeta>Rails</RowMeta>}
        status="Résolu"
        footer={<RowMeta>Bob</RowMeta>}
      >
        <RowTitle as="h3">
          <a href="/requests/1">Mon formulaire</a>
        </RowTitle>
        <RowText>Une erreur 422</RowText>
      </Row>,
    );

    expect(container.textContent).toBe("RailsMon formulaireUne erreur 422RésoluBob");
    expect(screen.getByRole("heading", { level: 3, name: "Mon formulaire" })).toBeTruthy();
  });

  it("draws nothing for a part it does not receive", () => {
    const { container } = render(<Row>Seul</Row>);
    expect(container.firstElementChild?.childElementCount).toBe(1);
  });
});

describe("Node", () => {
  it("is decorative and takes the colour of a subject", () => {
    const { container } = render(<Node on color="#60a5fa" />);
    const node = container.firstElementChild as HTMLElement;

    expect(node.getAttribute("aria-hidden")).toBe("true");
    expect(node.style.getPropertyValue("--node")).toBe("#60a5fa");
    expect(node.classList.contains("node--on")).toBe(true);
  });

  it("typesets an excerpt and leaves other content alone", () => {
    render(
      <>
        <RowText data-testid="excerpt">{"J'ai lu « la doc » ?"}</RowText>
        <RowText data-testid="nodes">
          <b>J'ai lu</b>
        </RowText>
      </>,
    );
    expect(screen.getByTestId("excerpt").textContent).toBe("J’ai lu «\u00a0la doc\u00a0»\u00a0?");
    expect(screen.getByTestId("nodes").textContent).toBe("J'ai lu");
  });
});
