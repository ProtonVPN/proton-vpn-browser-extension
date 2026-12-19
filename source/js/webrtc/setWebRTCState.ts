import {WebRTCState} from './state';
import {getControlledValue} from '../tools/getControlledValue';
import ChromeSettingGetResult = chrome.types.ChromeSettingGetResult;

type ChromeIPHandlingPolicy = Exclude<
	WebRTCState,
	WebRTCState.CLEAR | WebRTCState.PROXY_ONLY
>;

export const setWebRTCState = (state: WebRTCState) =>
	new Promise<boolean>((resolve) => {
		if (!chrome.privacy) {
			resolve(false);

			return;
		}

		if (state === WebRTCState.CLEAR) {
			chrome.privacy.network.webRTCIPHandlingPolicy.clear({}, () => {
				resolve(true);
			});

			return;
		}

		// proxy_only is Firefox-only and missing from the Chrome typings
		chrome.privacy.network.webRTCIPHandlingPolicy.set(
			{value: state as ChromeIPHandlingPolicy},
			() => {
				chrome.privacy.network.webRTCIPHandlingPolicy.get(
					{},
					(setting?: ChromeSettingGetResult<unknown>) => {
						resolve(getControlledValue(setting) === state);
					},
				);
			},
		);
	});
