import { useEffect, useMemo, useRef, useState } from "react";
import { applyEdits, createScanner, findNodeAtLocation, modify, parseTree, type Edit } from "jsonc-parser";
import styles from "./JsonPreview.module.css";
import { parseJsonc, stringifyJson } from "../../lib/jsonc.ts";
import { normalizeLegacyPackagePath } from "../../lib/knownChallenges.ts";
import type { ChallengeSettings } from "../../types/challenges.ts";
import { CommunityChallengeSettingSchema } from "../../pkc-schema.ts";
import { useSettings } from "../../state/useSettingsStore.ts";

type ValidationResult = ReturnType<ReturnType<typeof CommunityChallengeSettingSchema.array>["safeParse"]>;
type ValidationIssues = NonNullable<ValidationResult["error"]>["issues"];

const ChallengeSettingsArraySchema = CommunityChallengeSettingSchema.array();

function removeLegacyPath(text: string, index: number): string {
  const scanner = createScanner(text, true);
  const edits: Edit[] = [];
  // Use jsonc-parser to find the property and its comma, then keep any comments and whitespace in that range.
  for (const { offset, length } of modify(text, [index, "path"], undefined, {})) {
    scanner.setPosition(offset);
    scanner.scan();
    while (scanner.getTokenLength() > 0 && scanner.getTokenOffset() < offset + length) {
      edits.push({ offset: scanner.getTokenOffset(), length: scanner.getTokenLength(), content: "" });
      scanner.scan();
    }
  }
  return applyEdits(text, edits);
}

function settingsTextForCopy(text: string): string {
  const { value, errors } = parseJsonc(text);
  if (errors.length) return text;
  const parsed = ChallengeSettingsArraySchema.safeParse(value);
  if (!parsed.success) return text;

  let output = text;
  for (const [index, setting] of parsed.data.entries()) {
    const normalized = normalizeLegacyPackagePath(setting);
    if (normalized === setting) continue;
    if (setting.name !== undefined) {
      output = applyEdits(output, modify(output, [index, "name"], normalized.name, {}));
      output = removeLegacyPath(output, index);
      continue;
    }
    const root = parseTree(output, undefined, { allowTrailingComma: true });
    const key = root && findNodeAtLocation(root, [index, "path"])?.parent?.children?.[0];
    if (key) output = applyEdits(output, [{ offset: key.offset, length: key.length, content: '"name"' }]);
  }
  return output;
}

interface JsonPreviewProps {
  settings: ChallengeSettings;
  validation: ValidationResult;
}

export function JsonPreview({ settings, validation }: JsonPreviewProps) {
  const { dispatch } = useSettings();
  const canonicalFromState = useMemo(() => stringifyJson(settings), [settings]);
  const [text, setText] = useState(canonicalFromState);
  const [parseError, setParseError] = useState<string | null>(null);
  // Schema issues of textarea text that parsed but was not applied to the store.
  // `validation` only describes the store, which still holds the last valid value.
  const [draftIssues, setDraftIssues] = useState<ValidationIssues | null>(null);
  const [copied, setCopied] = useState(false);

  // Canonical form of the last state we either rendered-from or dispatched-to.
  // When `canonicalFromState` differs from this, the change came from outside
  // this component — sync the textarea. When it matches, it's our own round-trip
  // and we must leave the textarea alone to preserve the user's formatting.
  const lastKnownCanonical = useRef(canonicalFromState);

  useEffect(() => {
    if (canonicalFromState !== lastKnownCanonical.current) {
      lastKnownCanonical.current = canonicalFromState;
      setText(canonicalFromState);
      setParseError(null);
      setDraftIssues(null);
    }
  }, [canonicalFromState]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    setText(next);
    const { value, errors } = parseJsonc(next);
    if (errors.length) {
      setParseError(`JSONC parse error: ${errors.join(", ")}`);
      setDraftIssues(null);
      return;
    }
    const parsed = ChallengeSettingsArraySchema.safeParse(value);
    if (!parsed.success) {
      // Show the typed text's issues (below); don't block typing.
      setParseError(null);
      setDraftIssues(parsed.error.issues);
      return;
    }
    setParseError(null);
    setDraftIssues(null);
    const normalized = parsed.data.map(normalizeLegacyPackagePath);
    const nextCanonical = stringifyJson(normalized);
    if (nextCanonical === lastKnownCanonical.current) return;
    lastKnownCanonical.current = nextCanonical;
    dispatch({ type: "REPLACE_ALL", settings: normalized });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(settingsTextForCopy(text));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  const issues = draftIssues ?? (validation.success ? null : validation.error.issues);

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h2 className={styles.title}>JSON output</h2>
        <button type="button" onClick={copy}>
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </header>
      {parseError ? <pre className={styles.parseError}>{parseError}</pre> : null}
      {!parseError && issues ? (
        <ul className={styles.errors}>
          {issues.map((issue, i) => (
            <li key={i}>
              <code>{issue.path.map(String).join(".") || "(root)"}</code>: {issue.message}
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        className={styles.editor}
        spellCheck={false}
        value={text}
        onChange={handleChange}
        aria-label="JSON settings"
      />
    </div>
  );
}
