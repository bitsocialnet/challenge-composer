import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { App } from "../App.tsx";
import { SettingsProvider } from "../state/useSettingsStore.ts";
import { STORAGE_KEY } from "../state/persistence.ts";
import { encodeShareHash } from "../lib/share.ts";
import { parseJsonc } from "../lib/jsonc.ts";

function renderApp({ hydrate = false } = {}) {
  return render(
    <StrictMode>
      <SettingsProvider initialState={hydrate ? undefined : []}>
        <App />
      </SettingsProvider>
    </StrictMode>
  );
}

describe("editor", () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = "";
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
  });

  it("adds a challenge and shows it in the JSON preview", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /add challenge/i }));
    const previewEditor = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    expect(previewEditor.value).toMatch(/text-math/);
    expect(screen.getByText(/#1/)).toBeInTheDocument();
  });

  it("adds a challenge option via the suggested dropdown", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /add challenge/i }));
    const card = screen.getByText(/#1/).closest("article");
    if (!card) throw new Error("card not found");
    const suggestSelects = within(card).getAllByRole("combobox");
    const hintSelect = suggestSelects.find((s) => s.querySelector("option[value='difficulty']"));
    if (!hintSelect) throw new Error("hint select not found");
    await user.selectOptions(hintSelect, "difficulty");
    const previewEditor = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    expect(previewEditor.value).toMatch(/"difficulty":/);
  });

  it("adds then removes an exclude group", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /add challenge/i }));
    await user.click(screen.getByRole("button", { name: /add bypass group/i }));
    expect(screen.getByText(/group 1/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /remove group/i }));
    expect(screen.queryByText(/group 1/i)).not.toBeInTheDocument();
  });

  it("removes a challenge after confirmation", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /add challenge/i }));
    expect(screen.getByText(/#1/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^remove$/i }));
    expect(screen.queryByText(/#1/)).not.toBeInTheDocument();
  });

  it("editing the JSON preview updates the editor", async () => {
    renderApp();
    const previewEditor = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(previewEditor, { target: { value: '[{"name": "text-math"}]' } });
    expect(screen.getByText(/#1/)).toBeInTheDocument();
    const knownSelect = screen.getByLabelText(/^challenge$/i) as HTMLSelectElement;
    expect(knownSelect.value).toBe("builtin:text-math");
  });

  it.each(["name", "path"])("opens a known npm challenge from the %s field", async (field) => {
    const user = userEvent.setup();
    renderApp();
    const pkg = "@bitsocial/wordfilter-challenge";
    const preview = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(preview, { target: { value: JSON.stringify([{ [field]: pkg }]) } });

    const source = screen.getByLabelText(/^challenge$/i);
    expect(source).toHaveValue(`ext:${pkg}`);
    expect(screen.getByRole("option", { name: /wordfilters/i })).toBeInTheDocument();
    expect(JSON.parse(preview.value)).toEqual([{ [field]: pkg }]);

    await user.selectOptions(source, "builtin:text-math");
    await user.selectOptions(source, `ext:${pkg}`);
    expect(JSON.parse(preview.value)).toEqual([{ name: pkg }]);
    fireEvent.change(preview, { target: { value: JSON.stringify([{ [field]: pkg }]) } });
    expect(JSON.parse(preview.value)).toEqual([{ [field]: pkg }]);
  });

  it.each(["", '"name":"old-label", /* inline note */ '])("preserves JSONC when copying a legacy package with %s", async (label) => {
    const user = userEvent.setup();
    renderApp();
    const pkg = "@bitsocial/wordfilter-challenge";
    const input = `[\n  // spam filter\n  {${label}"path":"${pkg}"},\n]\n`;
    const preview = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(preview, { target: { value: input } });
    expect(preview).toHaveValue(input);

    await user.click(screen.getByRole("button", { name: "Copy", exact: true }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("// spam filter");
    expect(copied).toContain("},\n]");
    expect(parseJsonc(copied)).toEqual({ value: [{ name: pkg }], errors: [] });
    if (label) expect(copied).toContain("/* inline note */");
    else expect(copied).toBe(input.replace('"path"', '"name"'));
    expect(preview).toHaveValue(input);
  });

  it.each(["saved draft", "share link"])("migrates legacy package paths from a %s", (source) => {
    const wordfilter = "@bitsocial/wordfilter-challenge";
    const settings = [{ path: wordfilter, options: { "wordfilter/v1/rules": "[]" } }, { path: "./custom.js" }];
    if (source === "saved draft") localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    else window.location.hash = encodeShareHash(settings);

    renderApp({ hydrate: true });

    const preview = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    expect(JSON.parse(preview.value)).toEqual([
      { name: wordfilter, options: settings[0]!.options },
      { path: "./custom.js" }
    ]);
  });

  it("keeps the registered package when switching source tabs", async () => {
    const user = userEvent.setup();
    renderApp();
    const pkg = "@bitsocial/wordfilter-challenge";
    const preview = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(preview, { target: { value: JSON.stringify([{ name: pkg }]) } });

    await user.click(screen.getByRole("tab", { name: "Custom path" }));
    const filePath = screen.getByLabelText("Challenge file path");
    expect(filePath).toHaveValue(pkg);
    expect(JSON.parse(preview.value)).toEqual([{ name: pkg }]);

    await user.click(screen.getByRole("tab", { name: "Known" }));
    expect(screen.getByLabelText(/^challenge$/i)).toHaveValue(`ext:${pkg}`);
    expect(JSON.parse(preview.value)).toEqual([{ name: pkg }]);

    await user.click(screen.getByRole("tab", { name: "Custom path" }));
    fireEvent.change(screen.getByLabelText("Challenge file path"), { target: { value: "./custom.js" } });
    expect(JSON.parse(preview.value)).toEqual([{ path: "./custom.js" }]);
  });

  it.each(["my-filter", "@bitsocial/wordfilter-challenge"])("preserves the label %s on a custom file", (name) => {
    renderApp();
    const preview = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(preview, { target: { value: JSON.stringify([{ name, path: "./old.js" }]) } });

    fireEvent.change(screen.getByLabelText("Challenge file path"), { target: { value: "./new.js" } });
    expect(JSON.parse(preview.value)).toEqual([{ name, path: "./new.js" }]);
  });

  it("collapses and expands a challenge row", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /add challenge/i }));
    const article = screen.getByRole("article");
    const expandedToggle = within(article).getByRole("button", { expanded: true });
    expect(screen.getByLabelText(/^challenge$/i)).toBeInTheDocument();
    await user.click(expandedToggle);
    expect(screen.queryByLabelText(/^challenge$/i)).not.toBeInTheDocument();
    const collapsedToggle = within(article).getByRole("button", { expanded: false });
    await user.click(collapsedToggle);
    expect(screen.getByLabelText(/^challenge$/i)).toBeInTheDocument();
  });

  it("moves a challenge down with the Move down button", async () => {
    const user = userEvent.setup();
    renderApp();
    const previewEditor = screen.getByRole("textbox", { name: /json settings/i }) as HTMLTextAreaElement;
    fireEvent.change(previewEditor, { target: { value: '[{"name":"alpha"},{"name":"beta"}]' } });
    const moveUpButtons = screen.getAllByRole("button", { name: /move up/i });
    expect(moveUpButtons[0]).toBeDisabled();
    expect(moveUpButtons[1]).not.toBeDisabled();
    const moveDownButtons = screen.getAllByRole("button", { name: /move down/i });
    expect(moveDownButtons[0]).not.toBeDisabled();
    expect(moveDownButtons[1]).toBeDisabled();
    await user.click(moveDownButtons[0]!);
    const updated = previewEditor.value;
    expect(updated.indexOf("beta")).toBeLessThan(updated.indexOf("alpha"));
  });
});
