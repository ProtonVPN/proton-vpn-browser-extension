'use popup';
import {accountURL} from '../../config';
import {handleError} from '../../tools/sentry';

export const attachPopupListener = (body: HTMLElement, target: Window) => {
	target.addEventListener(
		'message',
		(event: MessageEvent<string>) => {
			if (!event.origin.startsWith(accountURL)) {
				return;
			}

			if (event.data === 'endFork') {
				const accountFrame =
					body.querySelector<HTMLIFrameElement>('#account-frame');

				if (accountFrame) {
					accountFrame.style.display = 'none';
				}

				body.querySelectorAll<HTMLDivElement>('.main-area').forEach((area) => {
					area.style.display = 'block';
				});
			}
		},
		false,
	);

	// Report the error itself, not the event which has no message
	// (would be reported as the translated "Something went wrong" fallback)
	target.addEventListener('unhandledrejection', (event) => {
		handleError(event.reason);
	});
	target.addEventListener('error', (event) => {
		handleError(event.error ?? event.message);
	});
};
