'use popup';
import {start} from './components/popup/popup-starter';
import {attachPopupListener} from './components/popup/attachPopupListener';
import {watchStartupSpinner} from './components/popup/watchStartupSpinner';
import {triggerPromise} from './tools/triggerPromise';
import {handleError} from './tools/sentry';
import {showLoadingFallback} from './components/popup/showLoadingFallback';

((body) => {
	showLoadingFallback(body);
	const startupWatchdog = watchStartupSpinner(
		body.querySelector<HTMLElement>('#spinner'),
	);

	triggerPromise(
		start(body).catch((error: unknown) => {
			// startupSpinner tag: "spinning" means the error is now displayed,
			// "hidden" means the start-up UI was already displayed and is left
			// as is (no user report about it yet, measuring before deciding).
			handleError(error, undefined, {
				tags: {
					interactive: 'no',
					startupSpinner: startupWatchdog.fail(error),
				},
			});
		}),
	);
	attachPopupListener(body, window);
})(document.body);
