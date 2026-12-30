/**
 * viewLayoutsRow — the "View layouts" group of Settings › Story Forge (spec 021, F12; mockup S1).
 *
 * One drawn row with a two-step reset. The first state offers "Reset…"; activating it replaces
 * the row's own content with an inline confirm step (open point P10: not a modal). "Reset all"
 * calls `deps.resetViewLayouts()` once; Cancel calls nothing. Either way the row returns to its
 * first state, with focus back on Reset… (#150; after a reset only if focus has not moved away).
 * The reset is display-only: it clears data.json layouts and writes no note.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Directory Map, settings/viewLayoutsRow.ts
 */
import type { ButtonComponent, Setting } from "obsidian";

export interface ViewLayoutsDeps {
	/** main.ts resetViewLayouts: clears every saved layout, saves, refreshes the open Anvils. */
	resetViewLayouts: () => Promise<void>;
}

export const RESET_ROW = {
	name: "Reset all view layouts",
	desc: "Shows every column, lane and group again, in natural order, and expands every collapsed column and section. Group by and swimlane choices stay. Your notes are not changed.",
	button: "Reset…",
} as const;

export const CONFIRM_ROW = {
	name: "Reset all view layouts?",
	desc: "This clears the saved layout of every book, plotline and the vault, in all four views.",
	cancel: "Cancel",
	confirm: "Reset all",
} as const;

/** Draws the row in its first state; the confirm step is drawn into the same Setting. */
export function renderResetLayoutsRow(setting: Setting, deps: ViewLayoutsDeps): void {
	const buttons: ButtonComponent[] = [];
	const add = (text: string, onClick: () => void): ButtonComponent => {
		let added: ButtonComponent | null = null;
		setting.addButton((button) => { added = button.setButtonText(text).onClick(onClick); });
		if (added === null) throw new Error("Setting.addButton did not call back");
		buttons.push(added);
		return added;
	};
	const clear = (): void => {
		for (const button of buttons.splice(0)) button.buttonEl.remove();
	};

	const showFirst = (focus: boolean): void => {
		clear();
		setting.setName(RESET_ROW.name).setDesc(RESET_ROW.desc);
		const reset = add(RESET_ROW.button, showConfirm);
		if (focus) reset.buttonEl.focus();
	};
	const showConfirm = (): void => {
		clear();
		setting.setName(CONFIRM_ROW.name).setDesc(CONFIRM_ROW.desc);
		const cancel = add(CONFIRM_ROW.cancel, () => { showFirst(true); });
		add(CONFIRM_ROW.confirm, runReset).setCta();
		cancel.buttonEl.focus();
	};
	/** After the reset: focus goes back to Reset… (#150) unless the writer has moved it elsewhere. */
	const focusStillHere = (): boolean => {
		const active = setting.settingEl.ownerDocument.activeElement;
		return active === null || active === setting.settingEl.ownerDocument.body || setting.settingEl.contains(active);
	};
	const runReset = (): void => {
		for (const button of buttons) button.setDisabled(true);
		const done = (): void => { showFirst(focusStillHere()); };
		deps.resetViewLayouts().then(done, (err: unknown) => {
			console.debug("[StoryForge] settings: could not reset the view layouts", err);
			done();
		});
	};

	showFirst(false);
}
