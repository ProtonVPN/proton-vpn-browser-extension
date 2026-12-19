'use popup';
import type {SplitTunnelingDomainManager} from '../../vpn/SplitTunnelingDomainManager';
import {c, translateToggleButtonTitle} from '../../tools/translate';

/**
 * Set up the main toggler (top of the page) for the Split Tunneling feature.
 */
export const getEnabledRefresher =
	(area: ParentNode, domainManager: SplitTunnelingDomainManager) => () => {
		const isEnabled = domainManager.isEnabled();
		const statusDiv = area.querySelector<HTMLDivElement>('.action-pretext')!;
		statusDiv.textContent = isEnabled ? c('Info').t`On` : c('Info').t`Off`;

		area
			.querySelectorAll<HTMLDivElement>('.split-tunneling-configuration')
			.forEach((configurationBlock) => {
				configurationBlock.style.display = isEnabled ? 'block' : 'none';
			});

		area
			.querySelectorAll<HTMLDivElement>('[data-st-action="toggle"]')
			.forEach((toggle) => {
				toggle.classList[isEnabled ? 'add' : 'remove']('activated');
				translateToggleButtonTitle(toggle, isEnabled);
			});
	};
