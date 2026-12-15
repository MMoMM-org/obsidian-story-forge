/**
 * chipRow.ts — reading and driving a chip row (spec 017's `chipEditor`) in tests.
 *
 * The same row is drawn by the Anvil's editor pane and the Workbench, so the
 * integration tests of both share these: what the chips read, the "+ link" box
 * and its suggestion popover, and which notes the popover offers.
 */

import { AbstractInputSuggest, type TFile } from "../__mocks__/obsidian";
import { CHIP_ADD_ATTR, CHIP_INPUT_ATTR } from "editor/chipEditor";

/** The text of every chip in `row`, in order. */
export function chipLabels(row: Element): string[] {
	return Array.from(row.querySelectorAll(".sf-ed-chip-label"), (label) => label.textContent ?? "");
}

/**
 * Select "+ link" on `row` and type `text` into the entry box; returns the box's
 * suggestion popover. Throws when the row has no box or the box no popover.
 */
export function openChipEntry<T = TFile>(row: Element, text = ""): AbstractInputSuggest<T> {
	row.querySelector(`[${CHIP_ADD_ATTR}]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	const input = row.querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);
	if (!input) throw new Error("no chip entry box");
	input.value = text;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	const suggest = AbstractInputSuggest._byInput.get(input);
	if (!suggest) throw new Error("no suggestion popover on the chip entry box");
	return suggest as AbstractInputSuggest<T>;
}

/** The paths of the notes the popover offers, sorted. */
export async function suggestedPaths<T>(suggest: AbstractInputSuggest<T>): Promise<string[]> {
	return ((await suggest._suggest()) as unknown as TFile[]).map((file) => file.path).sort();
}
