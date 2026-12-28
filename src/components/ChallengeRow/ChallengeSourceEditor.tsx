import { useState } from "react";
import { BUILTIN_CHALLENGES, EXTERNAL_CHALLENGES, findChallengeMetadata } from "../../lib/knownChallenges.ts";
import type { CommunityChallengeSetting } from "../../types/challenges.ts";
import { useSettings } from "../../state/useSettingsStore.ts";
import styles from "./ChallengeSourceEditor.module.css";

type Mode = "known" | "path";

interface Props {
  index: number;
  challenge: CommunityChallengeSetting;
}

export function ChallengeSourceEditor({ index, challenge }: Props) {
  const { dispatch } = useSettings();
  const selectedChallenge = findChallengeMetadata(challenge);
  const selectedPackage = selectedChallenge?.packageName;
  const isKnown = Boolean(selectedChallenge) || (!challenge.name && !challenge.path);
  const [mode, setMode] = useState<Mode>(isKnown ? "known" : "path");

  const update = (patch: Partial<CommunityChallengeSetting>) => {
    dispatch({ type: "UPDATE_CHALLENGE", index, patch });
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === "known") {
      if (selectedPackage && challenge.path) {
        update({ name: selectedPackage, path: undefined });
      } else if (!isKnown) {
        update({ path: undefined, name: BUILTIN_CHALLENGES[0]?.name ?? "text-math" });
      }
    } else if (!selectedPackage) {
      update({ name: undefined, path: challenge.path ?? "./my-challenge.js" });
    }
  };

  const onPickKnown = (value: string) => {
    if (value.startsWith("builtin:")) {
      update({ name: value.slice("builtin:".length), path: undefined });
    } else if (value.startsWith("ext:")) {
      update({ name: value.slice("ext:".length), path: undefined });
    }
  };

  const currentKnownValue = selectedPackage
    ? `ext:${selectedPackage}`
    : selectedChallenge ? `builtin:${selectedChallenge.name}` : "";

  return (
    <section className={styles.section}>
      <header className={styles.header}>
        <h3 className="sectionLabel">Source</h3>
      </header>

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "known"}
          className={mode === "known" ? styles.tabActive : styles.tab}
          onClick={() => switchMode("known")}
        >
          Known
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "path"}
          className={mode === "path" ? styles.tabActive : styles.tab}
          onClick={() => switchMode("path")}
        >
          Custom path
        </button>
      </div>

      <div className={styles.fields}>
        {mode === "known" ? (
          <div className={styles.field}>
            <label htmlFor={`known-${index}`}>Challenge</label>
            <select
              id={`known-${index}`}
              value={currentKnownValue}
              onChange={(e) => onPickKnown(e.target.value)}
            >
              <option value="" disabled>
                Pick a challenge…
              </option>
              <optgroup label="Built-in (pkc-js)">
                {BUILTIN_CHALLENGES.map((c) => (
                  <option key={c.name} value={`builtin:${c.name}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="External (install required)">
                {EXTERNAL_CHALLENGES.filter((c) => c.packageName).map((c) => (
                  <option key={c.packageName} value={`ext:${c.packageName}`}>
                    {c.name} — {c.packageName}
                  </option>
                ))}
              </optgroup>
            </select>
            {selectedPackage ? (
              <p className="hint">
                Install before use: <code>bitsocial challenge install {selectedPackage}</code>
              </p>
            ) : null}
          </div>
        ) : (
          <div className={styles.field}>
            <label htmlFor={`path-${index}`}>Challenge file path</label>
            <input
              id={`path-${index}`}
              value={challenge.path ?? selectedPackage ?? ""}
              onChange={(e) => {
                const path = e.target.value;
                update(selectedPackage && !challenge.path ? { name: undefined, path } : { path });
              }}
              placeholder="./my-challenge.js"
            />
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor={`desc-${index}`}>Description (shown to user)</label>
          <input
            id={`desc-${index}`}
            value={challenge.description ?? ""}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="Solve a captcha to post."
          />
        </div>

        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={challenge.pendingApproval ?? false}
            onChange={(e) => update({ pendingApproval: e.target.checked })}
          />
          Pending approval (mods must approve publication after solving)
        </label>
      </div>
    </section>
  );
}
