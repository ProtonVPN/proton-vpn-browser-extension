'use popup';
import {SplitTunnelingMode} from '../../vpn/WebsiteFilter';

/**
 * Refresh the include/exclude dropdown.
 */
export const updateDropdownUI = (area: ParentNode) => {
	const selectedMode = area.querySelector('#selectedMode')!;
	const modeDropdownMenu =
		area.querySelector<HTMLDivElement>('#modeDropdownMenu')!;
	const includeModeTick =
		modeDropdownMenu?.querySelector<HTMLDivElement>('#include-mode-tick');
	const excludeModeTick =
		modeDropdownMenu?.querySelector<HTMLDivElement>('#exclude-mode-tick');

	selectedMode.addEventListener('click', (event) => {
		event.stopPropagation();
		modeDropdownMenu.classList.toggle('open');
		const isIncludeMode =
			selectedMode.getAttribute('data-value') === SplitTunnelingMode.Include;
		includeModeTick?.classList[isIncludeMode ? 'add' : 'remove']('show');
		excludeModeTick?.classList[isIncludeMode ? 'remove' : 'add']('show');
	});

	area.addEventListener('click', (event) => {
		const target = event.target as HTMLElement;

		if (!selectedMode.contains(target) && !modeDropdownMenu.contains(target)) {
			modeDropdownMenu.classList.remove('open');
		}
	});
};
