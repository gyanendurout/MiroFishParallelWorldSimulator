// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

afterEach(cleanup);

it("renders React components into happy-dom", () => {
  // Act
  render(<p>ready</p>);

  // Assert
  expect(screen.getByText("ready")).toBeTruthy();
});
