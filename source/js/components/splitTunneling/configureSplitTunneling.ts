'use popup';
import {SplitTunnelingMode} from '../../vpn/WebsiteFilter';
import {SplitTunnelingDomainManager} from '../../vpn/SplitTunnelingDomainManager';
import {getCurrentTab} from '../../tools/getCurrentTab';
import {getRegistrableDomain} from '../../tools/getRegistrableDomain';
import {parseFilterDomain} from '../../tools/parseFilterDomain';
import {triggerPromise} from '../../tools/triggerPromise';
import {c} from '../../tools/translate';
import {isBrave} from '../../tools/getBrowserSubType';
import {replaceWithUpgradeButton} from '../upgradeButton';
import {warn} from '../../log/log';
import {updateDropdownUI} from './updateDropdownUI';
import {initializeSplitTunnelingFeatureLocking} from './initializeSplitTunnelingFeatureLocking';
import {getDomainListRenderer} from './renderDomainList';
import {getEnabledRefresher} from './refreshEnabled';
import {getAddFormToggler} from './toggleAddForm';
import type {StoredWebsiteFilterList} from '../../vpn/WebsiteFilter';
import type {SplitTunneling} from '../../vpn/features/SplitTunneling';
import type {LoadedFeature} from '../../vpn/features/loadAllFeatures';

/**
 * Set up the Split-Tunneling page, the list of domain, dropdown to
 * select the mode (include/exclude), field to add domain.
 */
export const configureSplitTunneling = (
	feature: LoadedFeature<SplitTunneling>,
	list: StoredWebsiteFilterList | undefined,
	area: ParentNode,
	refresh?: (updatedList?: StoredWebsiteFilterList) => void,
	upgradeNeeded = false,
) => {
	if (typeof area?.querySelectorAll !== 'function') {
		warn('Passed area has no querySelectorAll function:', area);

		return;
	}

	initializeSplitTunnelingFeatureLocking(area, feature);

	list ??= feature.config;
	const domainManager = new SplitTunnelingDomainManager(list);

	const storeList = () => {
		if (!feature.feature.isControllable()) {
			return;
		}

		const rawList = domainManager.getRawList();
		triggerPromise(
			feature.feature.getCacheItem().setValue(rawList.value, {
				enabled: rawList.enabled,
				mode: rawList.mode,
			}),
		);
	};

	const applyListChange = () => {
		storeList();
		// The domain manager works on a copy, keep the loaded config in sync
		// as it is what's sent to the background when connecting to a server
		feature.config = domainManager.getRawList();
		refresh?.(feature.config);
	};

	// Store the list if we are getting old data.
	if (!('mode' in list) || !('enabled' in list) || !list.value) {
		storeList();
	}

	const renderDomainList = getDomainListRenderer(
		area,
		domainManager,
		applyListChange,
	);

	const toggleAddForm = getAddFormToggler(area, domainManager);

	const refreshEnabled = getEnabledRefresher(area, domainManager);

	const refreshMode = (addHandler = false) => {
		area
			.querySelectorAll<HTMLDivElement>('.split-tunneling-configuration')
			.forEach((configurationBlock) => {
				// Initialize dropdown
				const switchBar = configurationBlock.querySelector<HTMLDivElement>(
					'.split-tunneling-mode-switch',
				)!;
				const selectedMode =
					switchBar.querySelector<HTMLDivElement>('#selectedMode');
				const selectedModeText =
					switchBar.querySelector<HTMLSpanElement>('#selectedModeText');
				const modeDropdownMenu =
					switchBar.querySelector<HTMLDivElement>('#modeDropdownMenu');
				const modeOptions =
					modeDropdownMenu?.querySelectorAll<HTMLDivElement>(
						'.dropdown-option',
					);

				if (
					!selectedMode ||
					!selectedModeText ||
					!modeDropdownMenu ||
					!modeOptions
				) {
					console.warn('Dropdown elements missing in split tunneling config');
					return;
				}

				const currentMode = domainManager.getCurrentMode();
				const isIncludeMode = currentMode === SplitTunnelingMode.Include;
				const currentModeText = isIncludeMode
					? c('Info').t`Include mode`
					: c('Info').t`Exclude mode`;
				configurationBlock
					.querySelectorAll<HTMLDivElement>('.domains-list-warning')
					.forEach((block) => {
						block.style.display =
							isIncludeMode && isBrave(navigator) ? 'block' : 'none';
					});

				selectedModeText.textContent = currentModeText;
				selectedMode?.setAttribute('data-value', currentMode);

				// Handle mode selection
				modeOptions.forEach((option) => {
					const value = option.getAttribute('data-value');
					option.classList.toggle('selected', value === currentModeText);

					if (!addHandler) {
						return;
					}

					option.addEventListener('click', () => {
						const selectedValue = option.getAttribute(
							'data-value',
						) as keyof typeof SplitTunnelingMode;
						if (!selectedValue || !(selectedValue in SplitTunnelingMode)) {
							console.warn('Invalid mode selected');
							return;
						}

						const newMode = SplitTunnelingMode[selectedValue];
						const modeChanged = domainManager.switchMode(newMode);

						if (modeChanged) {
							modeDropdownMenu.classList.remove('open');

							applyListChange();

							// Refresh the UI to reflect the mode change
							refreshMode();
							toggleAddForm(false);
							renderDomainList();
						}
					});
				});
			});
	};

	refreshEnabled();
	refreshMode(true);

	if (upgradeNeeded) {
		area
			?.querySelectorAll<HTMLInputElement>('[data-go-to="split-tunneling"]')
			.forEach(replaceWithUpgradeButton);

		return;
	}

	toggleAddForm(false);
	renderDomainList(true);

	const input = area.querySelector<HTMLInputElement>(
		'.split-tunneling-filter',
	) as HTMLInputElement;

	const checkValidity = () => {
		const isValid = parseFilterDomain(input.value) !== undefined;
		// Only flag non-empty values to style them with :invalid
		input.setCustomValidity(isValid || input.value === '' ? '' : 'invalid');
		area
			.querySelectorAll<HTMLButtonElement>('[data-st-action="add"]')
			.forEach((button) => {
				button.disabled = !isValid;
			});
	};

	const seedWithCurrentDomain = () => {
		getCurrentTab().then((tab) => {
			const domain = tab?.url && new URL(tab.url).hostname;

			if (domain) {
				const registrableDomain = getRegistrableDomain(domain);

				if (!domainManager.hasDomainInCurrentMode(registrableDomain)) {
					input.value = registrableDomain;
				} else if (input.value === registrableDomain) {
					input.value = '';
				}

				checkValidity();
			}
		});
	};

	if (domainManager.getCurrentModeDomainsCount() === 0) {
		seedWithCurrentDomain();
	}

	const checkbox = area.querySelector<HTMLInputElement>(
		'.with-subdomains',
	) as HTMLInputElement;

	const addWebsite = () => {
		const parsedDomain = parseFilterDomain(input.value);

		if (!parsedDomain) {
			checkValidity();

			return;
		}

		domainManager.addDomain(
			parsedDomain.domain,
			checkbox.checked,
			parsedDomain.originalDomain,
		);
		applyListChange();

		input.value = '';
		input.setCustomValidity('');
		checkbox.checked = true;
		toggleAddForm(false);
		renderDomainList();
	};
	input.oninput = checkValidity;
	input.onchange = checkValidity;
	input.onkeyup = (e) => {
		if (e.key === 'Enter' || e.keyCode === 13) {
			addWebsite();
		}
	};

	area
		.querySelectorAll<HTMLButtonElement>('[data-st-action]')
		.forEach((previousButton) => {
			const action = previousButton.getAttribute('data-st-action');
			const button = previousButton.cloneNode(true) as HTMLButtonElement;
			(previousButton.parentNode as ParentNode).replaceChild(
				button,
				previousButton,
			);
			button.addEventListener('click', () => {
				switch (action) {
					case 'toggle':
						domainManager.setEnabled(!domainManager.isEnabled());
						refreshEnabled();
						applyListChange();
						break;

					case 'add-website':
						toggleAddForm(true);
						seedWithCurrentDomain();
						break;

					case 'add':
						addWebsite();
						break;

					case 'cancel':
						if (domainManager.getCurrentModeDomainsCount() === 0) {
							return;
						}

						input.value = '';
						checkbox.checked = true;
						toggleAddForm(false);
						break;
				}
			});
		});
	updateDropdownUI(area);
};
