'use popup';
import type {LoadedFeature} from '../../vpn/features/loadAllFeatures';
import type {SplitTunneling} from '../../vpn/features/SplitTunneling';

/**
 * Add locked style and warning message to the Split Tunneling page(s) if the feature
 * is not controllable.
 */
export const initializeSplitTunnelingFeatureLocking = (
	area: ParentNode,
	feature: LoadedFeature<SplitTunneling>,
) => {
	area
		.querySelectorAll<HTMLDivElement>('[data-page="split-tunneling"]')
		.forEach((page) => {
			page.classList[feature.feature.isControllable() ? 'remove' : 'add'](
				'locked-feature-page',
			);
			page
				.querySelectorAll<HTMLParagraphElement>(
					'.locked-feature-page-warning p',
				)
				.forEach((paragraph) => {
					paragraph.innerText = feature.feature.getControlMessage();
				});
		});
};
