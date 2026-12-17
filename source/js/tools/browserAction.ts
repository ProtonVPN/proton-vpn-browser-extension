'use background';
import {triggerPromise} from './triggerPromise';
import {c} from './translate';
import {getRuntime} from './getRuntime';
import {getBrowserSubType} from './getBrowserSubType';
import {delay} from './delay';

const iconRetryDelay = 1_000;

const imageDataCache: Record<string, Promise<ImageData>> = {};

let lastIconRequest = 0;

const loadImageData = async (url: string): Promise<ImageData> => {
	const response = await fetch(url);

	if (!response.ok) {
		throw new Error(`Failed to load icon '${url}': ${response.status}`);
	}

	const bitmap = await createImageBitmap(await response.blob());
	const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
		'2d',
	);

	if (!context) {
		throw new Error(`Failed to load icon '${url}': no 2D context`);
	}

	context.drawImage(bitmap, 0, 0);

	return context.getImageData(0, 0, bitmap.width, bitmap.height);
};

const getImageData = (url: string): Promise<ImageData> => {
	imageDataCache[url] ||= loadImageData(url).catch((error) => {
		delete imageDataCache[url];

		throw error;
	});

	return imageDataCache[url];
};

const canUseImageData = async (): Promise<boolean> =>
	typeof OffscreenCanvas === 'function' &&
	typeof createImageBitmap === 'function' &&
	// Vivaldi reads the icon path to display the state in its own UI
	(await getBrowserSubType().catch(() => '')) !== 'vivaldi';

const getIconDetails = async (
	url: string,
): Promise<{imageData: ImageData} | {path: string}> => {
	if (await canUseImageData()) {
		try {
			return {imageData: await getImageData(url)};
		} catch {
			/* fall back to path */
		}
	}

	return {path: url};
};

const applyIcon = async (
	action: typeof chrome.action,
	url: string,
	request: number,
	retries = 1,
): Promise<void> => {
	try {
		const details = await getIconDetails(url);

		if (request === lastIconRequest) {
			try {
				await action.setIcon(details);
			} catch (error) {
				if (!('imageData' in details)) {
					throw error;
				}

				await action.setIcon({path: url});
			}
		}
	} catch (error) {
		if (request !== lastIconRequest) {
			return;
		}

		if (retries <= 0) {
			throw error;
		}

		await delay(iconRetryDelay);

		if (request === lastIconRequest) {
			await applyIcon(action, url, request, retries - 1);
		}
	}
};

const setIcon = (icon: string, title?: string): void => {
	const runtime = getRuntime();

	if (!runtime) {
		return;
	}

	const action = chrome.action || chrome.browserAction;

	if (!action) {
		return;
	}

	triggerPromise(
		applyIcon(action, runtime.getURL('/img/' + icon), ++lastIconRequest),
	);

	if (typeof title === 'string') {
		triggerPromise(action.setTitle({title}));
	}
};

const states = {
	loggedOut: () => c('Label').t`Unprotected`,
	off: () => c('Label').t`Unprotected`,
	on: () => c('Label').t`Protected`,
	error: () => c('Error').t`Network error.`,
	warning: () => c('Error').t`Network error.`,
	connecting: () =>
		/* translator: Connection in progress to a VPN server (hover tooltip) */
		c('Label').t`Connecting`,
};

let blinkTimeout: NodeJS.Timeout | undefined = undefined;

export const setButton = (state: keyof typeof states, title?: string): void => {
	if (blinkTimeout) {
		clearTimeout(blinkTimeout);
	}

	const status = title || states[state]();
	const hoverText =
		// translator: This is the hover tooltip of the browser extension button, ${status} can be "Unprotected", "Protected - Paris #12", etc.
		c('Status').t`Proton VPN: ${status}`;

	setIcon(
		`state-${
			(
				{
					loggedOut: 'not-logged-in',
					off: 'unprotected-1',
					connecting: 'unprotected-2',
					on: 'protected',
				} as Record<keyof typeof states, string>
			)[state] || state
		}.png`,
		hoverText,
	);

	if (state === 'connecting') {
		blinkTimeout = setTimeout(() => {
			setIcon(`state-unprotected-1.png`, hoverText);

			blinkTimeout = setTimeout(() => {
				setButton(state, title);
			}, 700);
		}, 700);
	}
};
