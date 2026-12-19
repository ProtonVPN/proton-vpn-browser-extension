'use background';
import {isOauthAllowed} from '../account/partner/oauth';
import {getRuntime} from '../tools/getRuntime';
import {triggerPromise} from '../tools/triggerPromise';
import {initOnboarding} from './initOnboarding';
import {removeLegacyCachedLoads} from './serverStatusCache';

export const initPostInstallationHook = () => {
	const runtime = getRuntime();

	runtime?.onInstalled.addListener(async (details) => {
		if (details.reason === 'update') {
			triggerPromise(removeLegacyCachedLoads());
		}

		if (await isOauthAllowed()) {
			return;
		}

		switch (details.reason) {
			case 'install':
				await initOnboarding();
		}
	});
};
