import { useMemo, useState } from "react";
import type { ChallengeExclude, ChallengeSettings } from "../../types/challenges.ts";
import { Menu, type MenuItem } from "../ui/Menu.tsx";
import { CONDITION_REGISTRY } from "./conditions/conditionRegistry.tsx";
import { SECTION_LABELS } from "./conditions/types.ts";
import { ConditionRow } from "./conditions/ConditionRow.tsx";
import styles from "./ExcludeGroup.module.css";

interface ExcludeGroupProps {
  index: number;
  total: number;
  exclude: ChallengeExclude;
  state: ChallengeSettings;
  challengeIndex: number;
  onPatch: (patch: Partial<ChallengeExclude>) => void;
  onRemove: () => void;
}

export function ExcludeGroup({ index, total, exclude, state, challengeIndex, onPatch, onRemove }: ExcludeGroupProps) {
  // Conditions added from the menu or edited here stay on screen until removed with ×. The store
  // drops empty values (a new address list, a cleared number), so presence in the data alone would
  // hide a condition that was just added or is being retyped.
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const pin = (type: string) => setPinned((prev) => (prev.has(type) ? prev : new Set(prev).add(type)));
  const unpin = (type: string) =>
    setPinned((prev) => {
      if (!prev.has(type)) return prev;
      const next = new Set(prev);
      next.delete(type);
      return next;
    });

  const activeEntries = useMemo(
    () => CONDITION_REGISTRY.filter((entry) => pinned.has(entry.type) || entry.isPresent(exclude)),
    [exclude, pinned]
  );

  const menuItems: MenuItem[] = useMemo(
    () =>
      CONDITION_REGISTRY.filter((entry) => !pinned.has(entry.type) && !entry.isPresent(exclude)).map((entry) => ({
        id: entry.type,
        label: entry.label,
        section: SECTION_LABELS[entry.section],
        onSelect: () => {
          pin(entry.type);
          onPatch(entry.seed());
        }
      })),
    [exclude, onPatch, pinned]
  );

  // A counting preference keeps its input visible, but has no effect until
  // a numeric rate is set. A zero limit is still an explicit value.
  const isEmpty = !activeEntries.some((entry) =>
    entry.type === "rateLimit" ? typeof exclude.rateLimit === "number" : entry.isPresent(exclude)
  );

  return (
    <div className={styles.group} aria-label={`Bypass group ${index + 1}`}>
      <div className={styles.groupHeader}>
        <span className={styles.groupLabel}>
          Group {index + 1} of {total}
        </span>
        <button type="button" className="ghost sm" aria-label="Remove group" data-remove-group onClick={onRemove}>
          × remove group
        </button>
      </div>

      {isEmpty && (
        <p className={styles.emptyGroup}>Empty group — no saved conditions. Add a value or remove this group.</p>
      )}
      {activeEntries.length > 0 && (
        <div className={styles.conditions}>
          {activeEntries.map((entry, i) => (
            <ConditionRow
              key={entry.type}
              entry={entry}
              exclude={exclude}
              onPatch={(patch) => {
                pin(entry.type);
                onPatch(patch);
              }}
              onRemove={() => {
                unpin(entry.type);
                onPatch(entry.clear());
              }}
              state={state}
              challengeIndex={challengeIndex}
              connector={i === 0 ? "WHEN" : entry.type === "challenges" || entry.type === "community" ? "OR" : "AND"}
            />
          ))}
        </div>
      )}

      <div className={styles.addBar}>
        <Menu
          items={menuItems}
          menuLabel="Add condition"
          trigger={({ toggle, ariaProps }) => (
            <button
              type="button"
              className="subtle sm"
              onClick={toggle}
              disabled={menuItems.length === 0}
              {...ariaProps}
            >
              + Add condition ▾
            </button>
          )}
        />
      </div>
    </div>
  );
}
