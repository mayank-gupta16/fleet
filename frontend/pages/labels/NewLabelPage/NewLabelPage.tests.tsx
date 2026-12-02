import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import React from "react";

import { validateQuery } from "components/forms/validators/validate_query";
import mockServer from "test/mock-server";
import { baseUrl, createCustomRenderer } from "test/test-utils";

import NewLabelPage from "./NewLabelPage";

// Ace can't be typed into under jsdom; a textarea exposes the same
// value/onChange/error contract.
jest.mock("components/SQLEditor", () => ({
  __esModule: true,
  default: ({
    name,
    value,
    error,
    onChange,
    onBlur,
  }: {
    name?: string;
    value: string;
    error?: string;
    onChange?: (value: string) => void;
    onBlur?: () => void;
  }) => (
    <>
      {error && <span>{error}</span>}
      <textarea
        data-testid={`sql-editor-${name}`}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={() => onBlur?.()}
      />
    </>
  ),
}));

const routerProps = {
  location: { pathname: "/labels/new/dynamic", query: {} },
  params: {},
  route: {},
  router: { push: jest.fn(), replace: jest.fn() },
  routeParams: {},
  routes: [],
} as any; // eslint-disable-line @typescript-eslint/no-explicit-any

const syntaxErrorFor = (sql: string) => validateQuery(sql).error as string;

const renderPage = (customHostVitals: { id: number; name: string }[] = []) => {
  mockServer.use(
    http.get(baseUrl("/custom_host_vitals"), () =>
      HttpResponse.json({
        custom_host_vitals: customHostVitals,
        count: customHostVitals.length,
      })
    ),
    http.get(baseUrl("/scim/details"), () =>
      HttpResponse.json({ last_request: null })
    )
  );
  const render = createCustomRenderer({ withBackendMock: true });
  return render(<NewLabelPage {...routerProps} />);
};

describe("NewLabelPage dynamic label query", () => {
  it("shows a syntax error for an invalid query on blur without disabling Save", async () => {
    const { user } = renderPage();

    const editor = screen.getByTestId("sql-editor-query");
    await user.clear(editor);
    await user.type(editor, "SELEC * FRM users");

    // Validation runs on blur, not on keystroke.
    expect(
      screen.queryByText(syntaxErrorFor("SELEC * FRM users"))
    ).not.toBeInTheDocument();

    await user.tab();

    expect(
      await screen.findByText(syntaxErrorFor("SELEC * FRM users"))
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("clears the syntax error once the query is fixed", async () => {
    const { user } = renderPage();

    const editor = screen.getByTestId("sql-editor-query");
    await user.clear(editor);
    await user.type(editor, "SELEC 1");
    await user.tab();
    await screen.findByText(syntaxErrorFor("SELEC 1"));

    await user.click(editor);
    await user.clear(editor);
    await user.type(editor, "SELECT 1");
    await user.tab();
    await waitFor(() => {
      expect(
        screen.queryByText(syntaxErrorFor("SELEC 1"))
      ).not.toBeInTheDocument();
    });
  });

  it("still shows the required-query error, not a syntax error, when cleared", async () => {
    const { user } = renderPage();

    const editor = screen.getByTestId("sql-editor-query");
    await user.clear(editor);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Enter a query")).toBeInTheDocument();
  });
});

describe("NewLabelPage host vitals label criteria", () => {
  it("shows the criteria error when saving with an empty value", async () => {
    const { user } = renderPage([{ id: 1, name: "Asset tag" }]);

    const hostVitalsRadio = await screen.findByRole("radio", {
      name: "Host vitals",
    });
    await waitFor(() => expect(hostVitalsRadio).toBeEnabled());
    await user.click(hostVitalsRadio);

    await user.type(screen.getByLabelText("Name"), "Tagged hosts");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Select a criterion")).toBeInTheDocument();
    expect(screen.queryByText("Label criteria")).not.toBeInTheDocument();
  });
});
