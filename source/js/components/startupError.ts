// No 'use popup' directive: also bundled in background through showSigningView
import {c} from '../tools/translate';
import {escapeHtml} from '../tools/escapeHtml';
import {getErrorAsString} from '../tools/getErrorMessage';

const errorAttribute = 'data-startup-error';

/**
 * - spinning: displayed and still spinning (start-up in progress)
 * - hidden: start-up UI displayed (sign-in view or logged view)
 * - error: replaced by a start-up error
 * - missing: no spinner element (or detached from the page)
 */
export type SpinnerState = 'spinning' | 'hidden' | 'error' | 'missing';

export const getSpinnerState = (
	spinner: HTMLElement | null | undefined,
): SpinnerState => {
	if (!spinner?.isConnected) {
		return 'missing';
	}

	if (spinner.style.display === 'none') {
		return 'hidden';
	}

	return spinner.hasAttribute(errorAttribute) ? 'error' : 'spinning';
};

/**
 * True while the start-up spinner is displayed and still spinning
 * (neither hidden nor replaced by a start-up error).
 */
export const isSpinning = (spinner: HTMLElement | null | undefined) =>
	getSpinnerState(spinner) === 'spinning';

/** Attributes to observe to detect when isSpinning() result changes */
export const spinnerStateAttributes = ['style', errorAttribute];

export const getStartupFailureMessage = (error: unknown) =>
	c('Error').t`Proton VPN failed to start.` + '\n' + getErrorAsString(error);

/**
 * Replace the start-up spinner with the given message and a retry button.
 *
 * @return true if displayed, false if the spinner is no longer spinning
 */
export const showStartupError = (
	spinner: HTMLElement | null | undefined,
	message: string,
	retry: () => void = () => window.location.reload(),
): boolean => {
	if (!spinner || !isSpinning(spinner)) {
		return false;
	}

	spinner.setAttribute(errorAttribute, '1');
	// nosemgrep:insecure-innerhtml
	spinner.innerHTML = `
		<div class="startup-error">
			<p>⚠️ ${escapeHtml(message).replace(/\n/g, '<br>')}</p>
			<button class="primary-button startup-retry-button"></button>
		</div>
	`;

	const retryButton = spinner.querySelector<HTMLButtonElement>(
		'.startup-retry-button',
	)!;
	retryButton.textContent = c('Action').t`Retry`;
	retryButton.addEventListener('click', retry);

	return true;
};
