'use popup';
import type {regionPage} from './regionPage';

const parentPages: Record<string, string> = {
	region: 'world',
	'split-tunneling': 'features',
	fingerprint: 'features',
};

/**
 * Set up popup page navigation: binds the region page back buttons and
 * registers the `goTo` implementation (via `configureGoTo`). That implementation
 * highlights the active nav button, which is the parent for a sub-page. It also
 * shows the requested page, configures its buttons and resets the scroll position.
 *
 * @param area - Root popup element containing pages and navigation buttons.
 * @param loggedView - Logged-in view container whose scroll is reset on navigation.
 * @param region - Region page controller (handles back stack and leave).
 * @param goTo - Navigation function used by the region back button fallback.
 * @param configureGoTo - Setter registering the actual `goTo` implementation.
 * @param configureButtons - Configures server/action buttons inside the shown page.
 */
export const configurePageNavigation = (
	area: HTMLElement,
	loggedView: HTMLElement | null,
	region: ReturnType<typeof regionPage>,
	goTo: (page: string) => void,
	configureGoTo: (goTo: (page: string) => void) => void,
	configureButtons: (subArea?: HTMLElement) => void,
) => {
	area
		.querySelectorAll('[data-page="region"] .page-title .back-button')
		.forEach((button) => {
			button.addEventListener('click', () => {
				if (!region.back()) {
					goTo('world');
				}
			});
		});

	configureGoTo((page: string): void => {
		if (page !== 'region') {
			region.leave();
		}

		const zone = (page && parentPages[page]) || page;

		area.querySelectorAll('[data-go-to]').forEach((b) => {
			b.classList[b.getAttribute('data-go-to') === zone ? 'add' : 'remove'](
				'active',
			);
			b.removeAttribute('aria-current');
		});

		if (page) {
			area
				.querySelectorAll<HTMLDivElement>('[data-page]')
				.forEach((pageBlock) => {
					const isActivePage = pageBlock.getAttribute('data-page') === page;
					pageBlock.classList[isActivePage ? 'add' : 'remove']('selected-page');

					if (isActivePage) {
						configureButtons(pageBlock);
					}
				});
		}

		area
			.querySelectorAll('.page-view, .page-view [data-page]')
			.forEach((pageBlock) => {
				pageBlock.scrollTop = 0;
			});

		if (loggedView) {
			loggedView.scrollTop = 0;
		}
	});
};
