'use popup';
import type {SplitTunnelingDomainManager} from '../../vpn/SplitTunnelingDomainManager';

/**
 * Get the toggle function for the [Add] button (to add a new domain in the list).
 */
export const getAddFormToggler =
	(area: ParentNode, domainManager: SplitTunnelingDomainManager) =>
	(open: boolean) => {
		area
			.querySelectorAll<HTMLDivElement>('.split-tunneling-filter-add')
			.forEach((element) => {
				element.style.display = open ? 'none' : 'block';
			});

		area
			.querySelectorAll<HTMLDivElement>('.split-tunneling-filter-form')
			.forEach((element) => {
				element.style.display = open ? 'block' : 'none';

				element
					.querySelectorAll<HTMLButtonElement>('[data-st-action="cancel"]')
					.forEach((cancelButton) => {
						cancelButton.disabled =
							domainManager.getCurrentModeDomainsCount() === 0;
					});
			});

		area
			.querySelectorAll<HTMLDivElement>('.split-tunneling-filters')
			.forEach((element) => {
				element.style.display = 'block';
			});
	};
