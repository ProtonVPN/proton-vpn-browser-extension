'use popup';
import {escapeHtml} from '../../tools/escapeHtml';
import {c} from '../../tools/translate';
import {describeButton} from '../connectionButton';
import type {SplitTunnelingDomainManager} from '../../vpn/SplitTunnelingDomainManager';

/**
 * Get the renderer for the list of domains, either their subdomains are included
 * (and the button to remove each of the list).
 */
export const getDomainListRenderer = (
	area: ParentNode,
	domainManager: SplitTunnelingDomainManager,
	onListChange: () => void,
) => {
	const renderDomainList = (addHandler = false) => {
		const html = domainManager
			.getDomainsForCurrentMode()
			.map((exclusion, index) => {
				const domain = escapeHtml(exclusion.originalDomain || exclusion.domain);
				/* translator: this is a tooltip/vocalization for the button to remove an exclusion from split tunneling, domain can be "youtube.com" or "www.anysite.net" */
				const title = c('Action').t`Remove ${domain}`;

				return `<div class="flex my1">
					<div class="flex-1 ov-hidden"><div class="ellipsis">${domain}</div>${
						exclusion.withSubDomains
							? `<div class="fade-text small-text">${
									/* translator: mention added after a domain such as "example.com" in the Split-tunneling exclusion list to explain that subdomains will also be excluded. */
									c('Label').t`And all its subdomains`
								}</div>`
							: ''
					}</div>
					<button data-st-delete-index="${index}" ${describeButton(title)} class="small-button delete-button">
						<svg fill="currentColor" viewBox="0 0 24 24">
							<use xlink:href="img/icons.svg#delete"></use>
						</svg>
					</button>
				</div>`;
			})
			.join('');

		area
			.querySelectorAll<HTMLDivElement>(
				'.split-tunneling-filters .domains-list',
			)
			.forEach((element) => {
				// nosemgrep:insecure-innerhtml
				element.innerHTML = html;

				if (!addHandler) {
					return;
				}

				element.addEventListener('click', (e) => {
					const button = (e.target as Element).closest(
						'[data-st-delete-index]',
					);
					if (button) {
						const indexToDelete = Number(
							button.getAttribute('data-st-delete-index'),
						);
						const currentModeDomains = domainManager.getDomainsForCurrentMode();
						const targetItem = currentModeDomains[indexToDelete];

						if (targetItem && domainManager.removeDomain(targetItem.domain)) {
							onListChange();
							renderDomainList();
						}
					}
				});
			});
	};

	return renderDomainList;
};
