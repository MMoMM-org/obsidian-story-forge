/**
 * The mock keymap's scope stack is module state, like Obsidian's: a popover a test left open would
 * keep its scope pushed and take the next test's keys. Clear it after every test.
 */
import { afterEach } from "vitest";
import { Keymap } from "obsidian";

afterEach(() => {
	Keymap._global._reset();
});
